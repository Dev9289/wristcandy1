document.addEventListener('DOMContentLoaded', async () => {
  try {
    const ok = await mountStandardShell('home');
    initLoader();
    if (!ok) return;

    const [products, categories, hJson] = await Promise.all([
      wristcandyApi.fetchProducts(),
      wristcandyApi.fetchCategories(),
      wristcandyApi.fetchHomepageJson()
    ]);

    // Top Header (Static wristcandy text + Discover Button over a background image)
    const heroMount = document.getElementById('homeHeroMount');
    if (heroMount) {
      const bgUrl = hJson?.hero?.imageUrl || 'pics/1.png';
      heroMount.style.minHeight = '65vh';
      heroMount.style.display = 'flex';
      heroMount.style.alignItems = 'flex-start';
      heroMount.style.background = `url("${bgUrl}") center/cover no-repeat, var(--bg-deep)`;
      heroMount.style.position = 'relative';
      
      heroMount.innerHTML = `
        <style>
          @keyframes spinSide {
            from { transform: perspective(1000px) rotateY(0deg); }
            to { transform: perspective(1000px) rotateY(360deg); }
          }
        </style>
        <div style="position:absolute; inset:0; background:linear-gradient(to bottom, rgba(17,17,17,0.3) 0%, rgba(17,17,17,0.8) 100%); z-index:1;"></div>
        <div style="display:flex; flex-direction:column; justify-content:flex-start; align-items:center; padding-top: 18vh; width:100%; position:relative; z-index:10; max-width: 1000px; margin: 0 auto;">
          <div class="loader-logo" style="margin:0 0 24px 0; opacity:1; font-size:64px; font-family:var(--font-serif); letter-spacing:0.4em; color:var(--white); text-shadow: 0 4px 20px rgba(0,0,0,0.8); animation: spinSide 10s linear infinite; transform-style: preserve-3d;">wristcandy</div>
          <a href="shop.html" class="btn btn-outline" style="border:1px solid rgba(255,255,255,0.7); color:var(--white); padding:16px 48px; border-radius:999px; font-size:12px; text-transform:uppercase; letter-spacing:0.2em; white-space:nowrap; backdrop-filter: blur(6px); background:rgba(0,0,0,0.25);">Discover The Collection</a>
        </div>
      `;
    }



    // Categories
    const catHeader = document.getElementById('categorySectionHeader');
    if (catHeader) {
      catHeader.parentElement.style.maxWidth = '1000px';
      catHeader.parentElement.style.margin = '0 auto';
      catHeader.style.marginBottom = '24px';
      catHeader.style.paddingTop = '60px';
      catHeader.innerHTML = `<h2 class="section-title" style="font-family:var(--font-serif); font-size:20px; font-weight:300; letter-spacing:0.15em; color:var(--white);">COLLECTIONS</h2>`;
    }

    const catMount = document.getElementById('categoryGridMount');
    if (catMount) {
      catMount.style.maxWidth = '1000px';
      catMount.style.margin = '0 auto';
      catMount.innerHTML = categories.map((c, i) => `
        <a href="shop.html?category=${c.id}" class="cat-item reveal">
          <img src="${c.image_url || ''}" alt="">
          <div class="cat-overlay" style="padding: 24px;">
            <div class="cat-label" style="font-size: 20px;">${escapeHtml(c.name)}</div>
            <div class="cat-link" style="font-size: 8.5px;">Shop now</div>
          </div>
        </a>
      `).join('');
    }

    // Featured / Suggested Products
    const featHeader = document.getElementById('featuredSectionHeader');
    if (featHeader) {
      featHeader.parentElement.style.maxWidth = '1000px';
      featHeader.parentElement.style.margin = '0 auto';
      featHeader.style.marginBottom = '24px';
      featHeader.innerHTML = `<h2 class="section-title" style="font-family:var(--font-serif); font-size:20px; font-weight:300; letter-spacing:0.15em; color:var(--white);">SUGGESTED PIECES</h2>`;
    }

    const featGrid = document.getElementById('featuredGrid');
    if (featGrid) {
      featGrid.style.maxWidth = '1000px';
      featGrid.style.margin = '0 auto';
      featGrid.innerHTML = products.slice(0, 8).map(p => `
        <a href="product.html?id=${p.id}" class="product-card reveal">
          <div class="product-img">
            <img src="${p.image || ''}" alt="">
          </div>
          <div class="product-info" style="padding: 12px 0;">
            <div class="product-name" style="font-size:13px;">${escapeHtml(p.name)}</div>
            <div class="product-price" style="font-size:12px;">${formatPrice(p.price)}</div>
          </div>
        </a>
      `).join('');
    }

    // Shop Button 
    const featCta = document.getElementById('featuredCtaWrap');
    if (featCta) {
      featCta.innerHTML = `<a href="shop.html" class="btn btn-outline" style="border:1px solid var(--gold); color:var(--gold); padding:14px 44px; border-radius:999px;">VIEW ALL PIECES</a>`;
    }
    
    // Extra sections (empty for now or populated natively)
    const newsMount = document.getElementById('newsletterSectionMount');
    if (newsMount) {
      newsMount.innerHTML = `
        <h2 class="section-title" style="font-family:var(--font-serif); font-size:40px; font-weight:300;">JOIN THE LIST</h2>
        <p>Sign up to receive exclusive access to our newest pieces.</p>
        <form class="newsletter-form" onsubmit="event.preventDefault(); showToast('Subscribed successfully.');">
          <input type="email" class="newsletter-input" placeholder="Your email address" required>
          <button type="submit" class="btn">SUBSCRIBE</button>
        </form>
      `;
    }

    // Initialize scroll animations
    if (typeof initScrollReveal === 'function') initScrollReveal();

  } catch (err) {
    console.error('wristcandy index:', err);
  }
});
