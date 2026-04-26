function getReturnUrl() {
  const p = new URLSearchParams(location.search).get('return');
  if (p && !p.includes('://') && p.endsWith('.html')) return p;
  return 'profile.html';
}

async function routeAfterAuth() {
  const prof = await wristcandyApi.fetchMyProfile();
  const ret = getReturnUrl();
  if (prof?.role === 'admin') {
    // Provide a smooth experience: if admin came to see their profile, let them.
    // If they just logged in without a specific return URL, default to admin dashboard.
    const isProfileReturn = ret.includes('profile.html');
    location.href = (ret.includes('admin') || isProfileReturn) ? ret : 'admin.html';
    return;
  }
  location.href = ret === 'admin.html' ? 'profile.html' : ret;
}

document.addEventListener('DOMContentLoaded', async () => {
  const ok = await mountStandardShell('');
  const reg = document.querySelector('a[href="register.html"]');
  if (reg) reg.href = 'register.html' + location.search;
  initLoader();
  if (!ok) return;


  const { data } = await wristcandyApi.client.auth.getSession();
  if (data.session) {
    await routeAfterAuth();
  }
});

async function submitLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim().toLowerCase();
  const pass = document.getElementById('loginPass').value;
  const err = document.getElementById('loginError');
  err.textContent = '';

  if (!wristcandyApi.isRemote()) {
    err.textContent = 'Supabase is not configured.';
    return;
  }

  const { error } = await wristcandyApi.client.auth.signInWithPassword({ email, password: pass });
  if (error) {
    err.textContent = error.message || 'Sign in failed';
    return;
  }
  await Wishlist.refresh();
  routeAfterAuth();
}
