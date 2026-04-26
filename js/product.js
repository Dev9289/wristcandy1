let __pdProduct = null;
let __pdIndex = 0;
let __pdTouchStartX = 0;
let __pdSelectedSize = '';
let __pdZonesCfg = null;
let __pdShipFree = 2000;

function pdLoadSlideImage(idx) {
  const img = document.querySelector(`.pd-gallery-slide[data-i="${idx}"] img[data-src]`);
  if (!img) return;
  const src = img.getAttribute('data-src');
  if (!src) return;
  img.setAttribute('src', src);
  img.removeAttribute('data-src');
}

function pdFillAreas() {
  const gsel = document.getElementById('pdGov');
  const asel = document.getElementById('pdArea');
  if (!gsel || !asel) return;
  const z = (__pdZonesCfg.zones || []).find((x) => String(x.id) === String(gsel.value));
  const areas = z && Array.isArray(z.areas) ? z.areas : [];
  asel.innerHTML = areas
    .map((a) => `<option value="${escapeHtml(String(a.id))}">${escapeHtml(a.name || a.id)}</option>`)
    .join('');
}

function pdSyncShipDisplay() {
  const priceEl = document.getElementById('pdShipPrice');
  const noteEl = document.getElementById('pdShipNote');
  if (!priceEl || !__pdProduct) return;
  const gsel = document.getElementById('pdGov');
  const asel = document.getElementById('pdArea');
  const govId = gsel && gsel.value ? gsel.value : '';
  const areaId = asel && asel.value ? asel.value : '';
  const baseShip = computeShippingEgpForLocation(__pdZonesCfg || { zones: [], defaultShippingEgp: 150 }, govId, areaId);
  const sub = Number(__pdProduct.price) || 0;
  const ship = sub >= __pdShipFree ? 0 : baseShip;
  priceEl.textContent = ship === 0 ? 'Free' : formatPrice(ship);
  if (noteEl) {
    if (sub >= __pdShipFree && baseShip > 0) {
      noteEl.textContent = `Zone rate ${formatPrice(baseShip)} — waived: single-item price over ${formatPrice(__pdShipFree)} (full cart rules apply at checkout).`;
    } else if (sub >= __pdShipFree) {
      noteEl.textContent = 'Eligible for free-shipping threshold (checkout uses full cart total).';
    } else {
      noteEl.textContent = `Free shipping on orders over ${formatPrice(__pdShipFree)} (cart total). Zone rate shown above.`;
    }
  }
}

function pdRenderSizeSpecs(size) {
  const el = document.getElementById('pdSizeSpecs');
  if (!el || !__pdProduct) return;
  const sizes = Array.isArray(__pdProduct.sizes) ? __pdProduct.sizes : [];
  const rows = sizes
    .map((sz) => {
      const specs = (__pdProduct.sizeSpecs && __pdProduct.sizeSpecs[sz]) || {};
      const kgRaw = specs.weight_kg != null ? specs.weight_kg : specs.length_cm;
      const kg = kgRaw != null ? String(kgRaw).trim() : '';
      return `<tr>
        <th>${escapeHtml(sz)}${sz === size ? ' (selected)' : ''}</th>
        <td>${kg ? `${escapeHtml(kg)} kg` : '—'}</td>
      </tr>`;
    })
    .join('');
  if (!rows) {
    el.innerHTML = '';
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  el.innerHTML = `
    <div class="pd-specs-title">Size details</div>
    <table class="pd-specs-table">
      <tr><th>Size</th><th>Weight</th></tr>
      ${rows}
    </table>`;
}

function pdSyncBuyRow(selectedSize) {
  if (!__pdProduct) return;
  const st = stockForProductSize(__pdProduct, selectedSize);
  const out = !Number.isFinite(st) || st < 1;
  const av = document.getElementById('pdAvail');
  const addBtn = document.getElementById('pdAddCart');
  const pu = window.__pdUiCopy || {};
  if (av) {
    av.className = 'pd-availability ' + (out ? 'pd-availability-out' : 'pd-availability-in');
    av.textContent = out ? 'Currently unavailable in this size' : 'Available';
  }
  if (addBtn) {
    addBtn.disabled = out;
    addBtn.textContent = out ? 'Out of stock' : pu.addToCartLabel || 'Add to cart';
  }
  pdRenderSizeSpecs(selectedSize);
}

document.addEventListener('DOMContentLoaded', async () => {
  initLoader();
  const ok = await mountStandardShell('shop');
  if (!ok) return;

  const params = new URLSearchParams(location.search);
  const slugQ = params.get('slug');
  const idQ = params.get('id');
  if (!slugQ && !idQ) {
    location.href = 'shop.html';
    return;
  }

  const [productOne, hp, zonesCfg, shipFree] = await Promise.all([
    wristcandyApi.fetchProductBySlugOrId({ slug: slugQ, id: idQ }),
    wristcandyApi.fetchHomepageJson(),
    wristcandyApi.fetchShippingZonesConfig(),
    wristcandyApi.fetchShippingFreeThresholdEgp(),
  ]);
  __pdZonesCfg = zonesCfg || { zones: [], defaultShippingEgp: 150 };
  __pdShipFree = shipFree;
  const brandBadge = escapeHtml(hp?.brand?.productBadge || '');
  const pu = hp.product || {};
  window.__pdUiCopy = pu;

  __pdProduct = productOne;

  if (!__pdProduct) {
    document.getElementById('productRoot').innerHTML =
      '<p style="padding:120px 24px;text-align:center;font-family:var(--font-serif);font-size:28px;color:var(--gray-500)">Product not found</p>';
    return;
  }

  if (__pdProduct.slug && idQ && !slugQ) {
    try {
      const next = new URLSearchParams();
      next.set('slug', String(__pdProduct.slug).trim());
      history.replaceState({}, '', 'product.html?' + next.toString());
    } catch (_) {}
  }

  const sizes = Array.isArray(__pdProduct.sizes) ? __pdProduct.sizes : [];
  __pdSelectedSize = firstBuyableSize(__pdProduct);
  if (!__pdSelectedSize && sizes.length) __pdSelectedSize = sizes[0];

  const imgs = __pdProduct.images && __pdProduct.images.length ? __pdProduct.images : [__pdProduct.image].filter(Boolean);

  const metaBadge = __pdProduct.badge
    ? `<div class="pd-meta">${escapeHtml(__pdProduct.badge)}</div>`
    : brandBadge
      ? `<div class="pd-meta">${brandBadge}</div>`
      : '<div class="pd-meta"></div>';

  const zones = __pdZonesCfg.zones || [];

  document.getElementById('productRoot').innerHTML = `
    <div class="product-detail-single-col">
      <!-- 1. Meta & Title -->
      <div class="pd-header" style="text-align:center;">
        ${metaBadge}
        <h1 style="font-size:32px; font-family:var(--font-serif); margin-bottom:8px; line-height:1.2;">${escapeHtml(__pdProduct.name)}</h1>
      </div>

      <!-- 2. Main Image (Slider) -->
      <div class="pd-gallery-slider" id="pdGallerySlider" style="position:relative; overflow:hidden; touch-action:pan-y; border-radius:4px;">
         <div class="pd-slider-track" id="pdSliderTrack" style="display:flex; transition:transform 0.3s ease;">
            ${imgs.map(src => `
              <div style="width:100%; flex-shrink:0;">
                <div class="pd-main-img-wrap" style="margin-bottom:0; height:100%;">
                  <img src="${escapeHtml(src)}" loading="lazy" style="width:100%; height:100%; object-fit:cover;" />
                </div>
              </div>
            `).join('')}
         </div>
         ${imgs.length > 1 ? `
          <button class="slider-arrow prev" onclick="pdSlide(-1)" style="position:absolute; left:16px; top:50%; transform:translateY(-50%); background:rgba(0,0,0,0.4); backdrop-filter:blur(4px); border:1px solid rgba(255,255,255,0.2); color:var(--white); width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer;">❮</button>
          <button class="slider-arrow next" onclick="pdSlide(1)" style="position:absolute; right:16px; top:50%; transform:translateY(-50%); background:rgba(0,0,0,0.4); backdrop-filter:blur(4px); border:1px solid rgba(255,255,255,0.2); color:var(--white); width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer;">❯</button>
         ` : ''}
      </div>

      <!-- 3. Small Thumbnails -->
      ${imgs.length > 1 ? `
      <div class="pd-thumb-grid list-thumbs" style="justify-content:center;">
        ${imgs.map((src, i) => `
          <div class="pd-thumb ${i === 0 ? 'active' : ''}" onclick='pdGoToSlide(${i})'>
            <img src="${escapeHtml(src)}" loading="lazy" />
          </div>
        `).join('')}
      </div>` : ''}

      <!-- 4. Description and Price -->
      <div class="pd-info-block" style="text-align:center; padding: 0 16px;">
        <p class="pd-desc" style="font-size:15px; color:var(--gray-700); margin-bottom:16px; line-height:1.6;">${escapeHtml(__pdProduct.description || '')}</p>
        <div class="pd-price" style="font-size:24px; font-family:var(--font-serif); margin-bottom:24px; color:var(--gold-light);">${
          __pdProduct.comparePrice
            ? `<span class="pd-price-old" style="text-decoration:line-through; color:var(--gray-500); margin-right:12px; font-size:18px;">${formatPrice(__pdProduct.comparePrice)}</span>`
            : ''
        }<span class="pd-price-new">${formatPrice(__pdProduct.price)}</span></div>
      </div>

      <!-- 5. Sizes -->
      <div class="pd-sizes-block" style="text-align:center;">
        <div class="pd-label" style="margin-bottom:12px; font-size:12px; letter-spacing:0.15em; text-transform:uppercase; color:var(--gray-500);">${escapeHtml(pu.selectSizeLabel || '')}</div>
        <div class="pd-sizes" id="pdSizes" style="justify-content:center; margin-bottom:8px;"></div>
        <p class="pd-availability pd-availability-in" id="pdAvail" style="margin-bottom:24px; font-size:12px;">Available</p>
      </div>

      <!-- 6. Buttons Side by Side -->
      <div class="pd-actions-row" style="display:flex; gap:12px;">
        <button type="button" class="btn btn-primary" id="pdAddCart" style="flex:1;">${escapeHtml(pu.addToCartLabel || '')}</button>
        <button type="button" class="btn btn-outline" id="pdWishlist" style="flex:1; border-color:var(--gray-300);">${escapeHtml(pu.wishlistLabel || '')}</button>
      </div>
      
      <div class="pd-size-specs" id="pdSizeSpecs" style="display:none; margin-top:16px;"></div>
      <a href="shop.html" class="pd-back" style="display:block; text-align:center; margin-top:24px; margin-bottom:16px; text-decoration:none; text-transform:uppercase; font-size:11px; letter-spacing:0.15em; color:var(--gray-500);">${escapeHtml(pu.backToShopLabel || '')}</a>
    </div>
  `;

  const sizesEl = document.getElementById('pdSizes');
  sizes.forEach((s) => {
    const st = stockForProductSize(__pdProduct, s);
    const dead = !Number.isFinite(st) || st < 1;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pd-size' + (s === __pdSelectedSize ? ' selected' : '') + (dead ? ' pd-size-na' : '');
    b.textContent = dead ? `${s} (0)` : s;
    b.disabled = dead;
    if (!dead) {
      b.onclick = () => {
        __pdSelectedSize = s;
        sizesEl.querySelectorAll('.pd-size').forEach((x) => x.classList.toggle('selected', x === b));
        pdSyncBuyRow(__pdSelectedSize);
      };
    }
    sizesEl.appendChild(b);
  });

  pdSyncBuyRow(__pdSelectedSize);

  document.getElementById('pdAddCart').onclick = () => {
    if (!__pdSelectedSize) {
      showToast('Please select a size');
      return;
    }
    if (stockForProductSize(__pdProduct, __pdSelectedSize) < 1) return;
    Cart.add(__pdProduct, __pdSelectedSize);
  };

  await Wishlist.refresh();
  const wlBtn = document.getElementById('pdWishlist');
  const wlOn = () => Wishlist.has(__pdProduct.id);
  const syncWlLabel = () => {
    wlBtn.textContent = wlOn() ? pu.savedLabel || 'Saved' : pu.wishlistLabel || 'Wishlist';
  };
  syncWlLabel();
  wlBtn.onclick = async () => {
    await Wishlist.toggle(__pdProduct.id);
    syncWlLabel();
  };

  const slider = document.getElementById('pdGallerySlider');
  if (slider) {
    let tsX = 0;
    slider.addEventListener('touchstart', e => tsX = e.changedTouches[0].screenX, {passive: true});
    slider.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].screenX - tsX;
      if (dx < -40) window.pdSlide(1);
      if (dx > 40) window.pdSlide(-1);
    }, {passive: true});
  }

  // --- Analytics & Live Tracking ---
  let sessionId = localStorage.getItem('wristcandy_session_id');
  if (!sessionId) {
    sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    localStorage.setItem('wristcandy_session_id', sessionId);
  }

  // Track page view once per load
  wristcandyApi.trackProductView(__pdProduct.id, sessionId);

  // Ping live viewers initially and every 10s
  const updateLiveViewers = async () => {
    const count = await wristcandyApi.pingLiveView(__pdProduct.id, sessionId);
    const lvWrap = document.getElementById('pdLiveViewers');
    const lvCount = document.getElementById('pdLiveViewersCount');
    if (lvWrap && lvCount) {
      if (count > 0) {
        lvCount.textContent = count;
        lvWrap.style.display = 'flex';
      } else {
        lvWrap.style.display = 'none';
      }
    }
  };
  updateLiveViewers();
  setInterval(updateLiveViewers, 10000);
});

window.__pdCurrentSlide = 0;
window.pdGoToSlide = function(i) {
  const track = document.getElementById('pdSliderTrack');
  const thumbs = document.querySelectorAll('.list-thumbs .pd-thumb');
  if (!track) return;
  window.__pdCurrentSlide = i;
  track.style.transform = `translateX(-${i * 100}%)`;
  thumbs.forEach((t, idx) => t.classList.toggle('active', idx === i));
};

window.pdSlide = function(dir) {
  const total = document.querySelectorAll('#pdSliderTrack > div').length || 1;
  if (total <= 1) return;
  let next = window.__pdCurrentSlide + dir;
  if (next < 0) next = total - 1;
  if (next >= total) next = 0;
  pdGoToSlide(next);
};
