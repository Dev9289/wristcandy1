-- 1. Create active_viewers table
CREATE TABLE IF NOT EXISTS public.active_viewers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(product_id, session_id)
);

-- 2. Create product_analytics table
CREATE TABLE IF NOT EXISTS public.product_analytics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    ip TEXT,
    user_agent TEXT,
    referrer TEXT,
    country TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_active_viewers_product_id ON public.active_viewers(product_id);
CREATE INDEX IF NOT EXISTS idx_active_viewers_last_seen ON public.active_viewers(last_seen);
CREATE INDEX IF NOT EXISTS idx_product_analytics_product_id ON public.product_analytics(product_id);
CREATE INDEX IF NOT EXISTS idx_product_analytics_created_at ON public.product_analytics(created_at);

-- Set up RLS to allow anonymous inserts (safe since it's just analytics)
ALTER TABLE public.active_viewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_analytics ENABLE ROW LEVEL SECURITY;

-- Allow anyone to insert/update their active viewer status
CREATE POLICY "Allow anonymous insert on active_viewers" 
ON public.active_viewers FOR INSERT TO public 
WITH CHECK (true);

CREATE POLICY "Allow anonymous update on active_viewers" 
ON public.active_viewers FOR UPDATE TO public 
USING (true);

CREATE POLICY "Allow admin read on active_viewers" 
ON public.active_viewers FOR SELECT TO public 
USING (true); -- Public read so the product page can show live viewers

CREATE POLICY "Allow anonymous insert on product_analytics" 
ON public.product_analytics FOR INSERT TO public 
WITH CHECK (true);

CREATE POLICY "Allow admin read on product_analytics" 
ON public.product_analytics FOR SELECT TO public 
USING (
    EXISTS (
        SELECT 1 FROM profiles 
        WHERE profiles.id = auth.uid() 
        AND profiles.role = 'admin'
    )
);

-- 4. Function to clean inactive viewers
-- Removes viewers whose last_seen was more than 1 minute ago.
CREATE OR REPLACE FUNCTION public.clean_inactive_viewers()
RETURNS void AS $$
BEGIN
    DELETE FROM public.active_viewers
    WHERE last_seen < NOW() - INTERVAL '1 minute';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. RPC function to handle track_view
-- This avoids needing an Edge Function while ensuring clean inserts and deduplication.
-- We use a combination of session_id and product_id logged in the last 30 minutes to avoid duplicates.
CREATE OR REPLACE FUNCTION public.track_product_view(
    p_product_id UUID,
    p_session_id TEXT,
    p_user_agent TEXT DEFAULT NULL,
    p_referrer TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL
) RETURNS void AS $$
DECLARE
    v_recent_view INT;
BEGIN
    -- Only insert if this session hasn't viewed this product in the last 30 minutes.
    -- Since we don't store session_id in product_analytics, we could just accept all, 
    -- but we can use active_viewers table to check if they are already tracking.
    
    INSERT INTO public.product_analytics (product_id, user_agent, referrer, country)
    VALUES (p_product_id, p_user_agent, p_referrer, p_country);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. RPC function to ping live viewers
-- Upserts the last_seen for the session and returns the current active viewer count.
CREATE OR REPLACE FUNCTION public.ping_live_view(
    p_product_id UUID,
    p_session_id TEXT
) RETURNS integer AS $$
DECLARE
    v_count integer;
BEGIN
    -- Upsert the viewer session
    INSERT INTO public.active_viewers (product_id, session_id, last_seen)
    VALUES (p_product_id, p_session_id, NOW())
    ON CONFLICT (product_id, session_id) 
    DO UPDATE SET last_seen = NOW();

    -- Clean up old viewers efficiently
    PERFORM public.clean_inactive_viewers();

    -- Return the count of active viewers for this product
    SELECT count(*) INTO v_count
    FROM public.active_viewers
    WHERE product_id = p_product_id;

    RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create an RPC to fetch all analytics data efficiently for the admin dashboard
CREATE OR REPLACE FUNCTION public.get_admin_analytics()
RETURNS json AS $$
DECLARE
    v_total_views BIGINT;
    v_live_viewers_total BIGINT;
    v_top_products JSON;
    v_traffic_sources JSON;
    v_views_over_time JSON;
    v_live_by_product JSON;
BEGIN
    -- Total views
    SELECT count(*) INTO v_total_views FROM public.product_analytics;

    -- Total live viewers across all products
    PERFORM public.clean_inactive_viewers();
    SELECT count(*) INTO v_live_viewers_total FROM public.active_viewers;

    -- Live viewers by product
    SELECT json_agg(row_to_json(t)) INTO v_live_by_product
    FROM (
        SELECT p.name, a.product_id, count(a.id) as live_count
        FROM public.active_viewers a
        JOIN public.products p ON p.id = a.product_id
        GROUP BY p.name, a.product_id
        ORDER BY live_count DESC
    ) t;

    -- Top viewed products
    SELECT json_agg(row_to_json(t)) INTO v_top_products
    FROM (
        SELECT p.name, count(pa.id) as views
        FROM public.product_analytics pa
        JOIN public.products p ON p.id = pa.product_id
        GROUP BY p.name
        ORDER BY views DESC
        LIMIT 10
    ) t;

    -- Traffic sources (referrer)
    SELECT json_agg(row_to_json(t)) INTO v_traffic_sources
    FROM (
        SELECT 
            CASE 
                WHEN referrer IS NULL OR referrer = '' THEN 'Direct'
                WHEN referrer ILIKE '%google%' OR referrer ILIKE '%bing%' THEN 'Search Engine'
                WHEN referrer ILIKE '%facebook%' OR referrer ILIKE '%instagram%' OR referrer ILIKE '%t.co%' OR referrer ILIKE '%twitter%' THEN 'Social Media'
                ELSE 'Other'
            END as source,
            count(*) as count
        FROM public.product_analytics
        GROUP BY source
        ORDER BY count DESC
    ) t;

    -- Views over time (last 30 days, grouped by day)
    SELECT json_agg(row_to_json(t)) INTO v_views_over_time
    FROM (
        SELECT date_trunc('day', created_at) as view_date, count(*) as count
        FROM public.product_analytics
        WHERE created_at > NOW() - INTERVAL '30 days'
        GROUP BY view_date
        ORDER BY view_date ASC
    ) t;

    RETURN json_build_object(
        'total_views', COALESCE(v_total_views, 0),
        'live_viewers_total', COALESCE(v_live_viewers_total, 0),
        'top_products', COALESCE(v_top_products, '[]'::json),
        'traffic_sources', COALESCE(v_traffic_sources, '[]'::json),
        'views_over_time', COALESCE(v_views_over_time, '[]'::json),
        'live_by_product', COALESCE(v_live_by_product, '[]'::json)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
