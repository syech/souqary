'use strict';

/* ============================================================
   AUTH & SHELL
   ============================================================ */
let loggingIn = false;
async function login() {
  if (loggingIn) return;
  const btn = $('#loginBtn'), msg = $('#loginMsg');
  const username = $('#u').value.trim(), password = $('#p').value;
  if (!username || !password) {
    msg.textContent = 'GAGAL: username dan password wajib diisi';
    (!username ? $('#u') : $('#p')).focus();
    return;
  }
  loggingIn = true;
  btn.disabled = true; btn.textContent = 'Memeriksa…'; msg.textContent = '';
  try {
    const r = await j('/api/login', { username, password }, 'POST');
    if (r.ok) { await enterApp(r.data.staff); }
    else msg.textContent = 'GAGAL: ' + (r.data?.error || 'login ditolak');
  } finally {
    loggingIn = false; btn.disabled = false; btn.textContent = 'Masuk';
  }
}

async function logout() {
  await j('/api/logout', {}, 'POST');
  location.reload();
}

async function enterApp(st) {
  staff = st;
  refreshPrinterConfig().catch(() => {}); // opsional: gagal tidak menghalangi masuk
  products = []; // cache katalog per-user: jangan bawa sisa katalog user sebelumnya (owner→kasir)
  $('#login').classList.remove('on');
  $('#app').classList.add('on');
  $('#skipLink').hidden = false;
  $('#sideUser').innerHTML =
    '<span class="name">' + esc(st.username) + '</span>' +
    '<span class="role">' + esc(st.role) + '</span>' +
    '<div><button class="ghost sm" type="button" id="btnLogout">Keluar</button></div>';
  $('#btnLogout').onclick = logout;
  vHeader();
  if(window.souqary)j('/api/store-profile').then(({data})=>{
   window.desktopShop=data?.nama||'Souqary'
   if(/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(data?.logo||'')){
    window.desktopLogo=data.logo
    document.querySelector('.brand img').src=data.logo
   }
  }).catch(()=>{})
  // Sidebar toggle: collapse/expand
  $('#sidebarToggle').onclick = () => {
    const app = $('#app');
    const collapsed = app.classList.toggle('collapsed');
    if (collapsed) $$('.sidebar .nav details').forEach(d => { d.open = false; });
    const btn = $('#sidebarToggle');
    const label = collapsed ? 'Buka menu' : 'Sembunyikan menu';
    btn.setAttribute('aria-label', label);
    btn.title = label + ' utama';
    btn.setAttribute('aria-expanded', String(!collapsed));
  };
  $$('.sidebar .nav summary').forEach(s => s.addEventListener('click', e => {
    if (!$('#app').classList.contains('collapsed')) return;
    e.preventDefault();
    $('#sidebarToggle').click();
    const grp = s.closest('details');
    if (grp) grp.open = true;
  }));
  applyGates();
  window.removeEventListener('hashchange', route);
  window.addEventListener('hashchange', route);
  route();
}

/* gating role: kasir tidak melihat tab/aksi owner-only */
function applyGates() {
  const own = isOwner();
  $$('[data-gate="owner"]').forEach(el => {
    el.hidden = !own;
    el.style.display = own ? '' : 'none';
  });
  $$('.nav details').forEach(d => {
    const links = [...d.querySelectorAll('a[data-nav]')];
    d.hidden = links.length > 0 && links.every(a => a.hidden);
  });
}
