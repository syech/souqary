'use strict';

/* ============================================================
   STOK — katalog lengkap + tambah produk + aktif/nonaktif (owner)
   ============================================================ */
/* stok: angka saja; merah bila habis/rendah (ambang dari server). */
function stokCell(p) {
  const cls = p.stok <= 0 ? ' stok-out' : (p.rendah ? ' stok-low' : '');
  const title = p.stok <= 0 ? ' title="stok habis"' : (p.rendah ? ' title="stok rendah"' : '');
  return '<td class="num stokcell' + cls + '"' + title + '>' + p.stok + '</td>';
}
function produkCell(p) {
  const nama = esc(p.nama);
  const teks = p.nama + (p.satuan ? ' (' + p.satuan + ')' : '');
  return '<td class="col-produk"><div class="prodcell" title="' + esc(teks) + '">' + nama +
    (p.satuan ? ' <small>(' + esc(p.satuan) + ')</small>' : '') + '</div>'+arrivalLabel(p)+expiryBadge(p)+'</td>';
}
const PRODUK_TH = '<th class="label col-produk" scope="col">Produk' +
  '<span class="colresizer" data-resize-produk role="separator" tabindex="0" aria-orientation="vertical" aria-label="Atur lebar kolom produk" title="Geser untuk mengatur lebar kolom"></span></th>';
function stokRowOwner(p) {
  const aktif = p.aktif !== false;
  const modal = p.hargaModal;
  const nilai = modal != null ? modal * p.stok : null;
  const nama = esc(p.nama);
  return '<tr' + (aktif ? '' : ' class="nonaktif"') + '>' +
    produkCell(p) +
    '<td><small>' + esc(p.kategoriDasar || '—') + '</small></td>' +
    stokCell(p) +
    '<td class="num">' + money(priceOf(p, 1)) + '</td>' +
    '<td class="num">' + (modal != null ? money(modal) : '<span class="muted">—</span>') + '</td>' +
    '<td class="num">' + (nilai != null ? money(nilai) : '<span class="muted">—</span>') + '</td>' +
    '<td class="statuscell"><button class="switch" type="button" role="switch" aria-checked="' + (aktif ? 'true' : 'false') + '" data-toggle="' + p.id + '" aria-label="Status aktif ' + nama + '">' +
      '<span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>' +
      '<span class="switch-text" aria-hidden="true">' + (aktif ? 'AKTIF' : 'NONAKTIF') + '</span></button></td>' +
    '<td class="actioncell"><button class="sm ghost editbtn" type="button" data-edit="' + p.id + '" aria-label="Edit produk ' + nama + '" title="Edit produk">' +
      '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.3 2.1a1.5 1.5 0 0 1 2.1 2.1L5.6 12 3 13l1-2.6 7.3-8.3Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' +
      '<span>Edit</span></button></td></tr>';
}

const STOK_COL_KEY = 'bawazier.stok.prodcol';
function initStokResizer(el) {
  const table = el.querySelector('.stoktable');
  const handle = el.querySelector('[data-resize-produk]');
  if (!table || !handle) return;
  const clamp = w => Math.max(120, Math.min(560, Math.round(w)));
  const apply = w => { table.style.setProperty('--prodcol', clamp(w) + 'px'); return clamp(w); };
  let saved = 280;
  try { const v = Number(localStorage.getItem(STOK_COL_KEY)); if (v > 0) saved = v; } catch (e) { /* storage diblokir */ }
  let current = apply(saved);
  handle.onpointerdown = e => {
    e.preventDefault();
    const startX = e.clientX, startW = current;
    try { handle.setPointerCapture?.(e.pointerId); } catch (err) { /* pointer sintetis / capture tidak tersedia */ }
    const move = ev => { current = apply(startW + ev.clientX - startX); };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      try { localStorage.setItem(STOK_COL_KEY, String(current)); } catch (err) { /* storage diblokir */ }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  handle.onkeydown = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    current = apply(current + (e.key === 'ArrowRight' ? 16 : -16));
    try { localStorage.setItem(STOK_COL_KEY, String(current)); } catch (err) { /* storage diblokir */ }
  };
}

/* pembungkus tabel: paginasi pada layar sempit + region yang bisa difokus keyboard */
function tblWrap(label, html) {
  return '<div class="tablewrap" tabindex="0" role="region" aria-label="' + esc(label) + '">' + html + '</div>';
}

async function loadStok() {
  const el = $('#stok');
  const own = isOwner();
  if (!products.length) el.innerHTML = '<div class="empty" role="status">Memuat katalog…</div>';
  el.setAttribute('aria-busy', 'true');
  try {
    await ensureProducts();
  } catch (e) {
    el.innerHTML = '<div class="empty" role="alert">Gagal memuat katalog: ' + esc(e.message || e) +
      '<br><button class="sm ghost" type="button" data-retry-stok>Muat ulang</button></div>';
    el.setAttribute('aria-busy', 'false');
    return;
  }
  const q = ($('#stokSearch')?.value || '').trim().toLowerCase();
  const st = own ? ($('#stokFilter')?.value || 'all') : 'all';
  const kat = $('#stokKat')?.value || '';
  const sort = $('#stokSort')?.value || 'nama';
  const aktifN = products.filter(p => p.aktif !== false).length;
  $('#stokCount').textContent = own
    ? products.length + ' produk · ' + aktifN + ' aktif · ' + (products.length - aktifN) + ' nonaktif'
    : products.length + ' produk';
  const filtered = sortProducts(products.filter(p => {
    if (!matchExpiry(p) || !filterStock(p,$('#availability').value)) return false;
    if (own && st === 'aktif' && p.aktif === false) return false;
    if (own && st === 'nonaktif' && p.aktif !== false) return false;
    if (kat && p.kategoriDasar !== kat) return false;
    if (q && !((p.nama || '') + ' ' + (p.kategoriDasar || '')).toLowerCase().includes(q)) return false;
    return true;
  }), sort);
  const cols = own ? 8 : 3;
  let h = '<table class="stoktable"><caption class="sr-only">Daftar produk dan stok</caption><thead><tr>' +
    PRODUK_TH +
    (own ? '<th class="label" scope="col">Kategori</th>' : '') +
    '<th class="label num" scope="col">Stok</th><th class="label num" scope="col">Harga (1)</th>' +
    (own ? '<th class="label num" scope="col">Modal</th><th class="label num" scope="col">Nilai Stok</th><th class="label" scope="col">Status</th><th class="label" scope="col">Aksi</th>' : '') +
    '</tr></thead><tbody>';
  if (!products.length) {
    h += '<tr><td colspan="' + cols + '"><div class="empty">' +
      (own ? 'Belum ada produk. Klik “+ Tambah produk” untuk menambah produk pertama.' : 'Belum ada produk di katalog.') +
      '</div></td></tr>';
  } else if (!filtered.length) {
    h += '<tr><td colspan="' + cols + '"><div class="empty">Tidak ada produk yang cocok dengan filter ini.<br>' +
      '<button class="sm ghost" type="button" data-reset-filter>Reset filter</button></div></td></tr>';
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / STOK_PAGE_SIZE));
  if (stokPage > totalPages) stokPage = totalPages;
  if (stokPage < 1) stokPage = 1;
  const pageItems = filtered.slice((stokPage - 1) * STOK_PAGE_SIZE, stokPage * STOK_PAGE_SIZE);
  pageItems.forEach(p => {
    if (own) { h += stokRowOwner(p); return; }
    h += '<tr>' + produkCell(p) + stokCell(p) +
      '<td class="num">' + money(priceOf(p, 1)) + '</td></tr>';
  });
  h += '</tbody></table>';
  let extra = '';
  if (own) {
    const aktifSemua = products.filter(p => p.aktif !== false);
    const bernilai = aktifSemua.filter(p => p.hargaModal != null);
    const nilaiModal = bernilai.reduce((a, p) => a + p.hargaModal * p.stok, 0);
    const nilaiJual = aktifSemua.reduce((a, p) => a + priceOf(p, 1) * p.stok, 0);
    const tanpaModal = products.filter(p => p.hargaModal == null).length;
    const margin = nilaiJual - nilaiModal;
    extra = '<div class="stoktotal">' +
      '<span>Nilai stok aktif (modal): <b>' + money(nilaiModal) + '</b></span>' +
      '<span>Estimasi nilai jual: <b>' + money(nilaiJual) + '</b></span>' +
      (tanpaModal === 0 && nilaiJual > 0
        ? '<span>Potensi margin: <b>' + money(margin) + ' (' + Math.round(margin / nilaiJual * 100) + '% dari nilai jual)</b></span>'
        : '') +
      (tanpaModal
        ? '<span>' + tanpaModal + ' produk belum punya harga modal — nilai/margin belum lengkap</span>'
        : '') +
      '</div>';
  }
  el.innerHTML = tblWrap('Tabel stok produk - geser ke samping bila perlu', h) +
    (filtered.length ? pagerHtml(stokPage, totalPages, 'spage') : '') + extra;
  el.setAttribute('aria-busy', 'false');
  if (gridProducts && pageItems.length) renderStockGrid(el,pageItems,own);
  else initStokResizer(el);
  if (own) {
    el.querySelectorAll('button[data-toggle]').forEach(sw => {
      sw.onclick = async () => {
        const p = products.find(x => x.id == sw.dataset.toggle);
        if (!p) return;
        const target = !(p.aktif !== false);
        sw.disabled = true;
        sw.setAttribute('aria-busy', 'true');
        try {
          const r = await j('/api/products/' + p.id + '/toggle', { aktif: target }, 'POST');
          if (r.ok) {
            toast(p.nama + (r.data.aktif ? ' diaktifkan — tampil lagi di kasir & WA' : ' dinonaktifkan — disembunyikan dari kasir & WA'), 'ok');
            const idx = products.findIndex(x => x.id === p.id);
            if (idx >= 0) products[idx] = {...products[idx],...r.data};
            await loadStok();
            const next = el.querySelector('button[data-toggle="' + p.id + '"]');
            if (next) next.focus();
            else $('#stokFilter')?.focus();
          } else toast('gagal: ' + (r.data?.error || 'ubah status ditolak'), 'err');
        } catch (e) {
          toast('gagal: ' + (e.message || e), 'err');
        } finally {
          if (sw.isConnected) { sw.disabled = false; sw.removeAttribute('aria-busy'); }
        }
      };
    });
    el.querySelectorAll('button[data-edit]').forEach(b => {
      b.onclick = () => bukaEditProduk(+b.dataset.edit, b);
    });
    // FASE 18 — form beli stok (toolbar seksi Stok): pilih produk + qty → POST /pembelian atomik
    const sel = $('#beliProduk');
    if (sel && own) {
      const cur = sel.value;
      sel.innerHTML = products.map(p => '<option value="' + p.id + '">' + esc(p.nama) + (p.stok <= 0 ? ' (habis)' : p.rendah ? ' (rendah)' : '') + '</option>').join('');
      if (cur) sel.value = cur;
    }
  }
}
