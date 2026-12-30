'use strict';

/* ============================================================
   HASH ROUTING
   ============================================================ */
const LOADERS = {
  ringkasan: loadRingkasan,
  kasir: loadKasir,
  stok: loadStok,
  laporan: loadLaporan,
  laporanProduk: loadLaporanProduk,
  // FASE 19 — dua route, satu seksi Kas: filter tipe di loader
  pemasukan: () => loadKas('income'),
  pengeluaran: () => loadKas('expense'),
  rekening: loadRekening,
  retur: loadRetur,
  returPembelian: loadReturPembelian,
  pendanaan: loadPendanaan,
  po: loadPo,
  piutang: loadPiutang,
  pelunasan: loadPelunasan,
  transaksi: loadTransaksi,
  pengaturan: loadPengaturan,
  outreach: loadOutreach,
  prospek: loadProspects,
  instagram: loadIg,
};
const KAS_ALIAS = { pemasukan: 'kas', pengeluaran: 'kas' };
const OWNER_ROUTES = new Set(['laporan', 'laporanProduk', 'pemasukan', 'pengeluaran', 'rekening', 'retur', 'returPembelian', 'pendanaan', 'po', 'piutang', 'pelunasan', 'transaksi', 'pengaturan']);

function route() {
  const name = (location.hash || '').replace(/^#\/?/, '') || 'ringkasan';
  if (!LOADERS[name] || (OWNER_ROUTES.has(name) && !isOwner())) {
    if (location.hash !== '#/ringkasan') { location.hash = '#/ringkasan'; return; }
  }
  const sec = KAS_ALIAS[name] || name;
  $$('.seksi').forEach(s => s.classList.toggle('on', s.id === 'seksi-' + sec));
  let activeLink = null;
  $$('[data-nav]').forEach(a => {
    const on = a.dataset.nav === name;
    a.classList.toggle('active', on);
    if (on) { a.setAttribute('aria-current', 'page'); activeLink = a; }
    else a.removeAttribute('aria-current');
  });
  if (activeLink) {
    const grp = activeLink.closest('details');
    if (grp) grp.open = true;
  }
  $('#app').classList.remove('menuOpen');
  if(innerWidth<=860)$('#app').classList.remove('collapsed');
  $('#dashDetail').close();
  $('#checkout').close();
  storeRoute(name);
  const fn = LOADERS[name];
  if (fn) fn().catch(e => toast('gagal muat data: ' + (e.message || e)));
}
