// ============================================================
// wristcandy — SHARED JS (layout shell, cart, helpers)
// Catalog, CMS, auth profile, orders, coupons, wishlist → Supabase (wristcandyApi).
// Cart → localStorage only (key wristcandy_cart); not stored in Supabase.
// ============================================================

const CART_STORAGE_KEY = 'wristcandy_cart';

function readCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeCartToStorage() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(__cartItems));
  } catch (_) {}
}

let __cartItems = readCartFromStorage();

let __cartPersistTimer = null;
function scheduleCartPersist() {
  clearTimeout(__cartPersistTimer);
  __cartPersistTimer = setTimeout(() => writeCartToStorage(), 200);
}

const Cart = {
  get() {
    return __cartItems.map((i) => ({ ...i }));
  },
  reloadFromStorage() {
    __cartItems = readCartFromStorage();
    this.updateBadge();
  },
  add(product, size, qty = 1) {
    const max = stockForProductSize(product, size);
    if (!Number.isFinite(max) || max < 1) {
      showToast('Out of stock');
      return false;
    }
    const key = `${product.id}-${size}`;
    const idx = __cartItems.findIndex((i) => i.key === key);
    const cur = idx > -1 ? __cartItems[idx].qty : 0;
    if (cur + qty > max) {
      showToast(`Only ${max} available`);
      return false;
    }
    if (idx > -1) __cartItems[idx].qty += qty;
    else {
      __cartItems.push({
        key,
        productId: product.id,
        name: product.name,
        price: product.price,
        image: product.image || (product.images && product.images[0]) || '',
        size,
        qty,
        maxStock: max,
      });
    }
    if (idx > -1) __cartItems[idx].maxStock = max;
    this.updateBadge();
    scheduleCartPersist();
    showToast('Added to cart');
    return true;
  },
  remove(key) {
    __cartItems = __cartItems.filter((i) => i.key !== key);
    this.updateBadge();
    scheduleCartPersist();
  },
  updateQty(key, qty) {
    const item = __cartItems.find((i) => i.key === key);
    if (item) {
      const cap = Number.isFinite(item.maxStock) ? item.maxStock : Infinity;
      if (qty > cap) {
        showToast(`Only ${cap} available`);
        qty = cap;
      }
      item.qty = qty;
      if (qty <= 0) {
        this.remove(key);
        return;
      }
    }
    this.updateBadge();
    scheduleCartPersist();
  },
  syncStockFromCatalog(products) {
    const map = Object.fromEntries((products || []).map((p) => [String(p.id), p]));
    let changed = false;
    const kept = [];
    for (const item of __cartItems) {
      const p = map[String(item.productId)];
      const max = p ? stockForProductSize(p, item.size) : NaN;
      if (!p || !Number.isFinite(max) || max < 1) {
        changed = true;
        continue;
      }
      if (item.qty > max) {
        item.qty = max;
        changed = true;
      }
      item.maxStock = max;
      item.price = Number(p.price);
      kept.push(item);
    }
    if (kept.length !== __cartItems.length) changed = true;
    __cartItems = kept;
    if (changed) {
      this.updateBadge();
      writeCartToStorage();
    }
    return changed;
  },
  total() {
    return __cartItems.reduce((s, i) => s + i.price * i.qty, 0);
  },
  count() {
    return __cartItems.reduce((s, i) => s + i.qty, 0);
  },
  updateBadge() {
    document.querySelectorAll('.cart-badge').forEach((b) => {
      b.textContent = this.count() || '';
      b.style.display = this.count() ? 'flex' : 'none';
    });
  },
  clear() {
    __cartItems = [];
    this.updateBadge();
    writeCartToStorage();
  },
};

const Wishlist = {
  _ids: null,
  async refresh() {
    if (!wristcandyApi.isRemote()) {
      this._ids = new Set();
      return;
    }
    const list = await wristcandyApi.fetchWishlistProductIds();
    this._ids = new Set((list || []).map(String));
  },
  has(id) {
    return this._ids && this._ids.has(String(id));
  },
  async toggle(productId) {
    if (!wristcandyApi.isRemote()) {
      showToast('Sign in to use the wishlist');
      return;
    }
    const sid = String(productId);
    if (this._ids == null) await this.refresh();
    if (this._ids.has(sid)) {
      const r = await wristcandyApi.wishlistRemove(productId);
      if (r.ok) {
        this._ids.delete(sid);
        showToast('Removed from wishlist');
      }
    } else {
      const r = await wristcandyApi.wishlistAdd(productId);
      if (r.error === 'auth') {
        showToast('Sign in to use the wishlist');
        return;
      }
      if (r.ok) {
        this._ids.add(sid);
        showToast('Added to wishlist');
      }
    }
  },
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2800);
}

function formatPrice(p) {
  return `EGP ${Number(p).toLocaleString()}`;
}

function formatDate(d) {
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function slugifyProductName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function parseProductJsonMap(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) return { ...val };
  if (typeof val === 'string' && val.trim()) {
    try {
      const o = JSON.parse(val);
      return o && typeof o === 'object' && !Array.isArray(o) ? { ...o } : {};
    } catch {
      return {};
    }
  }
  return {};
}

function productPublicHref(p) {
  if (!p) return 'shop.html';
  const s = p.slug != null ? String(p.slug).trim() : '';
  if (s) return `product.html?slug=${encodeURIComponent(s)}`;
  return `product.html?id=${encodeURIComponent(p.id)}`;
}

function stockForProductSize(p, size) {
  if (!p) return 0;
  const ss = p.sizeStocks;
  const k = String(size);
  if (ss && typeof ss === 'object' && !Array.isArray(ss) && Object.prototype.hasOwnProperty.call(ss, k)) {
    const n = Number(ss[k]);
    if (Number.isFinite(n)) return Math.max(0, Math.floor(n));
  }
  const fallback = Number(p.stock);
  return Number.isFinite(fallback) ? Math.max(0, Math.floor(fallback)) : 0;
}

function productHasBuyableStock(p) {
  if (!p) return false;
  const sizes = Array.isArray(p.sizes) ? p.sizes : [];
  if (!sizes.length) return stockForProductSize(p, '') >= 1;
  return sizes.some((s) => stockForProductSize(p, s) >= 1);
}

function firstBuyableSize(p) {
  const sizes = Array.isArray(p.sizes) ? p.sizes : [];
  if (!sizes.length) return '';
  const ok = sizes.find((s) => stockForProductSize(p, s) >= 1);
  return ok != null ? ok : '';
}

/** Shipping EGP for governorate + optional area (same rules as checkout). */
function computeShippingEgpForLocation(zonesCfg, govId, areaId) {
  const cfg = zonesCfg || { zones: [], defaultShippingEgp: 150 };
  const def = Number(cfg.defaultShippingEgp) >= 0 ? Number(cfg.defaultShippingEgp) : 150;
  if (!govId) return def;
  const z = (cfg.zones || []).find((x) => String(x.id) === String(govId));
  if (!z) return def;
  let ship = Number(z.shippingEgp) >= 0 ? Number(z.shippingEgp) : def;
  if (areaId && Array.isArray(z.areas)) {
    const a = z.areas.find((x) => String(x.id) === String(areaId));
    if (a && Number(a.shippingEgp) >= 0) ship = Number(a.shippingEgp);
  }
  return ship;
}

function linkActive(l, activePage) {
  const href = l.href || '';
  const base = href.split('?')[0].replace(/^\.\//, '');
  if (activePage === 'home' && (base === 'index.html' || href === 'index.html')) return true;
  if (activePage === 'shop' && base === 'shop.html') return true;
  if (activePage === 'contact' && base === 'contact.html') return true;
  return false;
}

/* ─── SVG ICONS ──────────────────────────────────────────── */
const ICONS = {
  home: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  shop: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  contact: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  account: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  cart: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  admin: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`,
  menu: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="3" y1="6"  x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  close: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
};

/* ─── SIDEBAR RENDER ─────────────────────────────────────── */
function buildSidebarLink(href, icon, label, isActive, isAdmin = false) {
  const activeClass = isActive ? ' active' : '';
  const goldStyle = isAdmin ? ' style="color:var(--gold-light)"' : '';
  return `
  <li>
    <a href="${escapeHtml(href)}" class="${activeClass}"${goldStyle}>
      <span class="nav-icon-wrap">${icon}</span>
      <span class="sidebar-label">${escapeHtml(label)}</span>
    </a>
  </li>`;
}

function renderSidebar(activePage, links, brandWordmark, isAdmin) {
  const items = (links || []).filter((l) => l.zone === 'primary_nav');
  const word = escapeHtml(brandWordmark || 'wristcandy');

  // Build primary nav items
  const primaryLis = items.map((l) => {
    const active = linkActive(l, activePage);
    const href = l.href || '#';
    const label = l.label || '';
    // Determine icon from label/href
    let icon = ICONS.home;
    const lhref = href.toLowerCase();
    const llabel = label.toLowerCase();
    if (lhref.includes('shop') || llabel.includes('shop')) icon = ICONS.shop;
    else if (lhref.includes('contact') || llabel.includes('contact')) icon = ICONS.contact;
    else if (lhref.includes('profile') || lhref.includes('account') || llabel.includes('account') || llabel.includes('profile')) icon = ICONS.account;
    return buildSidebarLink(href, icon, label, active);
  }).join('');

  // Home link if not in navRows
  const homeLi = buildSidebarLink('index.html', ICONS.home, 'Home', activePage === 'home');
  const shopLi = buildSidebarLink('shop.html', ICONS.shop, 'Shop', activePage === 'shop');
  const contactLi = buildSidebarLink('contact.html', ICONS.contact, 'Contact', activePage === 'contact');
  const adminLi = isAdmin ? buildSidebarLink('admin.html', ICONS.admin, 'Admin', false, true) : '';

  // Use items from CMS if available, else fallback
  const navContent = items.length > 0 ? primaryLis + adminLi : (homeLi + shopLi + contactLi + adminLi);

  return `
  <button class="sidebar-hamburger" id="sidebarHamburger" aria-label="Open menu" onclick="toggleSidebar()">
    ${ICONS.menu}
  </button>
  <nav class="sidebar" id="wristcandySidebar" role="navigation" aria-label="Main navigation">
    <a href="index.html" class="sidebar-logo-link">
      <span class="sidebar-logo">${word}</span>
    </a>
    <div class="sidebar-divider"></div>
    <ul class="sidebar-nav">
      ${navContent}
    </ul>
    <div class="sidebar-bottom sidebar-nav">
      <!-- Cart and account moved to top nav -->
    </div>
  </nav>
  <div class="sidebar-backdrop" id="sidebarBackdrop" onclick="closeSidebar()"></div>`;
}

function renderTopNav(activePage) {
  const isCart = activePage === 'cart';
  const isAccount = activePage === 'account';
  return `
  <div class="top-nav">
    <a href="profile.html" class="top-nav-icon ${isAccount ? 'active' : ''}" aria-label="Account">
      ${ICONS.account}
    </a>
    <a href="cart.html" class="top-nav-icon ${isCart ? 'active' : ''}" aria-label="Cart" style="position:relative">
      ${ICONS.cart}
      <span class="cart-badge" style="display:none"></span>
    </a>
  </div>`;
}

function renderBackendMissingBanner() {
  return `<div style="padding:20px;letter-spacing:.06em;font-size:13px;color:var(--gray-500);text-align:center">
    Supabase is not configured. Set <code style="color:var(--gold)">wristcandy_SUPABASE_URL</code> and <code style="color:var(--gold)">wristcandy_SUPABASE_ANON_KEY</code> in <strong>js/config.js</strong>, apply SQL in <strong>supabase/</strong>, then reload.
  </div>`;
}

/* ─── SIDEBAR INTERACTIONS ───────────────────────────────── */
function initSidebar() {
  // Close on ESC
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSidebar();
  });
}

function toggleSidebar() {
  const sb = document.getElementById('wristcandySidebar');
  const bd = document.getElementById('sidebarBackdrop');
  const hb = document.getElementById('sidebarHamburger');
  if (!sb) return;
  const isOpen = sb.classList.contains('mobile-open');
  if (isOpen) {
    closeSidebar();
  } else {
    sb.classList.add('mobile-open');
    if (bd) bd.classList.add('visible');
    if (hb) hb.innerHTML = ICONS.close;
    document.body.style.overflow = 'hidden';
  }
}

function closeSidebar() {
  const sb = document.getElementById('wristcandySidebar');
  const bd = document.getElementById('sidebarBackdrop');
  const hb = document.getElementById('sidebarHamburger');
  if (sb) sb.classList.remove('mobile-open');
  if (bd) bd.classList.remove('visible');
  if (hb) hb.innerHTML = ICONS.menu;
  document.body.style.overflow = '';
}

/* ─── FOOTER ─────────────────────────────────────────────── */
function zoneTitle(zone, hp) {
  const cols = hp?.footer?.columns;
  if (cols && Array.isArray(cols)) {
    const c = cols.find((x) => x.zone === zone);
    if (c && c.title) return c.title;
  }
  if (zone === 'footer_shop') return 'Shop';
  if (zone === 'footer_account') return 'Account';
  if (zone === 'footer_info') return 'Information';
  if (zone === 'footer_social') return 'Social';
  return zone.replace(/^footer_/, '').replace(/_/g, ' ');
}

function renderFooter(navRows, hp) {
  const tagline = escapeHtml(hp?.footer?.tagline || '');
  const copy = escapeHtml(hp?.footer?.copyright || '© 2026 wristcandy. All rights reserved.');
  const brand = escapeHtml(hp?.brand?.wordmark || 'wristcandy');
  const zones = ['footer_shop', 'footer_account', 'footer_info', 'footer_social'];
  const colsHtml = zones
    .map((zone) => {
      const links = (navRows || []).filter((l) => l.zone === zone);
      if (!links.length) return '';
      const title = escapeHtml(zoneTitle(zone, hp));
      const lis = links
        .map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a></li>`)
        .join('');
      return `<div class="footer-col"><h4>${title}</h4><ul>${lis}</ul></div>`;
    })
    .join('');
  return `
  <footer>
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="index.html" class="footer-logo" style="font-family:var(--font-serif); font-size:19px; letter-spacing:0.35em; color:var(--white); text-decoration:none;">${brand}</a>
        <p>${tagline}</p>
      </div>
      ${colsHtml}
    </div>
    <div class="footer-bottom" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <p>${copy}</p>
      <p style="font-size:10px; letter-spacing:0.15em; color:var(--gold); text-transform:uppercase;">Made By <a href="https://devlaw.vercel.app/" target="_blank" style="color:inherit; text-decoration:underline; text-underline-offset:2px;">Devlaw</a></p>
    </div>
  </footer>`;
}

/* ─── STARS BACKGROUND (Optimized) ───────────────────────── */
function initStars() {
  const canvas = document.createElement('canvas');
  canvas.id = 'starsCanvas';
  Object.assign(canvas.style, {
    position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
    zIndex: 0, pointerEvents: 'none', background: 'transparent'
  });
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  
  let w, h;
  let stars = [];
  const numStars = window.innerWidth < 768 ? 60 : 150;

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  for(let i=0; i<numStars; i++) {
    stars.push({
      x: Math.random() * w,
      y: Math.random() * h,
      s: Math.random() * 2 + 1, // slightly larger for glow
      a: Math.random(),
      v: Math.random() * 0.02 + 0.005
    });
  }

  function render() {
    ctx.clearRect(0,0,w,h);
    // Add glow effect
    ctx.shadowBlur = 8;
    ctx.shadowColor = '#d4ae5c'; 
    ctx.fillStyle = '#ffffff';

    for(let i=0; i<numStars; i++) {
      let st = stars[i];
      st.a += st.v;
      if (st.a > 1 || st.a < 0.1) st.v = -st.v;
      ctx.globalAlpha = st.a;
      ctx.beginPath();
      ctx.arc(Math.floor(st.x), Math.floor(st.y), st.s, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(render);
  }
  render();
}

// Fire stars natively without waiting for data bounds
document.addEventListener('DOMContentLoaded', () => {
    if (typeof initStars === 'function') initStars();
});

/* ─── CURSOR GLOW ─────────────────────────────────────────── */
function initCursorGlow() {
  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  if (isMobile) return;

  const glow = document.createElement('div');
  glow.id = 'cursor-glow';
  document.body.appendChild(glow);

  let mouseX = -500, mouseY = -500;
  let currentX = -500, currentY = -500;
  let rafId = null;

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!rafId) rafId = requestAnimationFrame(animateGlow);
  });

  function animateGlow() {
    rafId = null;
    const dx = mouseX - currentX;
    const dy = mouseY - currentY;
    currentX += dx * 0.12;
    currentY += dy * 0.12;
    glow.style.transform = `translate(calc(${currentX}px - 50%), calc(${currentY}px - 50%))`;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      rafId = requestAnimationFrame(animateGlow);
    }
  }

  document.addEventListener('mouseleave', () => { glow.style.opacity = '0'; });
  document.addEventListener('mouseenter', () => { glow.style.opacity = '1'; });
}

/* ─── SCROLL REVEAL ───────────────────────────────────────── */
function initScrollReveal() {
  const isMobile = window.matchMedia('(max-width: 640px)').matches;
  if (isMobile) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

  // Observe elements with .reveal class
  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
  return observer;
}

/* ─── PAGE LOADER ─────────────────────────────────────────── */
function initLoader() {
  const loader = document.getElementById('pageLoader');
  if (!loader) return;
  const delay = 1200; // Let the glow stay a little longer for effect
  setTimeout(() => loader.classList.add('hidden'), delay);
}

/* ─── MARQUEE ─────────────────────────────────────────────── */
async function injectMarquee() {
  let segments = [];
  await wristcandyApi.init();
  if (wristcandyApi.isRemote()) {
    const rows = await wristcandyApi.fetchAnnouncements();
    if (rows && rows.length) {
      segments = rows.map((r) => ({ text: r.message, href: r.link_url || null }));
    }
    if (!segments.length) {
      const t = await wristcandyApi.getSiteSetting('marquee_text');
      if (t && String(t).trim()) {
        String(t)
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((text) => segments.push({ text, href: null }));
      }
    }
  }
  if (!segments.length) return;

  const bar = document.createElement('div');
  bar.className = 'marquee-bar';
  bar.setAttribute('aria-label', 'Announcements');
  const inner = document.createElement('div');
  inner.className = 'marquee-bar-inner';
  const parts = segments.map((seg) => {
    const safe = escapeHtml(seg.text);
    if (seg.href) {
      const h = escapeHtml(seg.href);
      return `<a href="${h}" class="marquee-link">${safe}</a>`;
    }
    return `<span>${safe}</span>`;
  });
  const chunk = parts.join('<span> · </span>') + '<span> · </span>';
  inner.innerHTML = (chunk + chunk + chunk + chunk).repeat(2);
  bar.appendChild(inner);
  document.body.insertBefore(bar, document.body.firstChild);
  document.body.classList.add('has-marquee');
}

/* ─── SHELL MOUNT ─────────────────────────────────────────── */
async function mountStandardShell(activePage) {
  await wristcandyApi.init();
  const navEl = document.getElementById('navbar-container');
  const footEl = document.getElementById('footer-container');
  const isMobile = window.matchMedia('(max-width: 768px)').matches;

  if (!wristcandyApi.isRemote()) {
    return false;
  }

  const [navRows, hp, session] = await Promise.all([
    wristcandyApi.fetchNavigationLinks(),
    wristcandyApi.fetchHomepageJson(),
    wristcandyApi.getSessionUser(),
  ]);

  const isAdmin = !isMobile && session ? await wristcandyApi.isAdminUid(session.id) : false;
  const brand = hp?.brand?.wordmark || 'wristcandy';

  if (navEl) navEl.innerHTML = renderSidebar(activePage, navRows, brand, isAdmin) + renderTopNav(activePage);

  if (footEl) footEl.innerHTML = renderFooter(navRows, hp);

  initSidebar();
  Cart.reloadFromStorage();

  if (session) {
    await Wishlist.refresh().catch(() => {});
  } else {
    Wishlist._ids = new Set();
  }

  Cart.updateBadge();
  return true;
}

/* ─── LEGACY COMPAT (initNavbar -> no-op for scrolled class) ─ */
function initNavbar() {
  // Sidebar doesn't need scroll-based class — kept for compatibility
  Cart.updateBadge();
}

/* ─── DOMContentLoaded ────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  Cart.updateBadge();
  initCursorGlow();
  // Scroll reveal observer — runs after content mounts
  requestAnimationFrame(() => {
    setTimeout(() => initScrollReveal(), 400);
  });
});
