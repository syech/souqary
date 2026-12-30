'use strict';

/* ============================================================
   KASIR — produk aktif + cari, simpan pelanggan, order & struk
   ============================================================ */
async function ensureProducts() {
  if (!products.length) {
    const r = await j('/api/products');
    if (!r.ok) throw new Error('gagal muat produk');
    products = r.data;
  }
}

let savingOrder = false;
let savingCustomer = false;

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function normalizeNoWaClient(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  return /^08\d{7,13}$/.test(d) ? d : '';
}

function setKasirFieldError(id, msg) {
  const inp = document.getElementById(id);
  const err = document.getElementById(id + 'Err');
  if (!inp || !err) return;
  const field = inp.closest('.field');
  if (msg) {
    inp.setAttribute('aria-invalid', 'true');
    field?.classList.add('has-error');
    err.innerHTML = ERR_ICON + '<span>' + esc(msg) + '</span>';
    err.hidden = false;
  } else {
    inp.removeAttribute('aria-invalid');
    field?.classList.remove('has-error');
    err.hidden = true; err.textContent = '';
  }
}

function clearKasirErrors() {
  setKasirFieldError('custNama', null);
  setKasirFieldError('custNo', null);
}

function bacaPelanggan(wajib) {
  const nama = $('#custNama').value.trim().replace(/\s+/g, ' ');
  const kontak = $('#custNo').value.trim();
  if (!wajib && !nama && !kontak) return { customer: null, errors: [] };
  const errors = [];
  if (!nama) errors.push({ id: 'custNama', msg: 'Nama pelanggan wajib diisi.' });
  else if (nama.length > 80) errors.push({ id: 'custNama', msg: 'Nama pelanggan maksimal 80 karakter.' });
  let noWa = '';
  if (!kontak) errors.push({ id: 'custNo', msg: 'Kontak (nomor WA) pelanggan wajib diisi.' });
  else {
    noWa = normalizeNoWaClient(kontak);
    if (!noWa) errors.push({ id: 'custNo', msg: 'Nomor WA tidak valid — gunakan format 08xxxxxxxxxx.' });
  }
  return { customer: errors.length ? null : { nama, noWa }, errors };
}

function tampilkanKasirErrors(errors) {
  clearKasirErrors();
  errors.forEach(e => setKasirFieldError(e.id, e.msg));
  const first = errors.length ? document.getElementById(errors[0].id) : null;
  if (first) first.focus();
}

async function simpanPelanggan() {
  if (savingCustomer) return;
  const res = bacaPelanggan(true);
  if (res.errors.length) { tampilkanKasirErrors(res.errors); return; }
  clearKasirErrors();
  const btn = $('#btnSaveCust');
  savingCustomer = true;
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    const r = await j('/api/customers', res.customer, 'POST');
    if (r.ok) {
      $('#custNama').value = r.data.nama;
      $('#custNo').value = r.data.noWa;
      toast('pelanggan "' + r.data.nama + '" ' + (r.data.baru ? 'tersimpan' : 'diperbarui') + ' (#' + r.data.id + ') — siap dipakai di struk & outreach', 'ok');
    } else {
      const msg = r.data?.error || 'simpan pelanggan ditolak';
      if (/nama pelanggan/i.test(msg)) setKasirFieldError('custNama', msg);
      else if (/kontak|nomor wa|noWa/i.test(msg)) setKasirFieldError('custNo', msg);
      toast('gagal: ' + msg, 'err');
    }
  } catch (e) {
    toast('gagal: ' + (e.message || e), 'err');
  } finally {
    savingCustomer = false;
    btn.disabled = false; btn.textContent = 'Simpan pelanggan';
  }
}

/* ---- daftar produk aktif + pencarian (klik kartu = tambah ke order) ---- */
function cocokProduk(p, q) {
  return ((p.nama || '') + ' ' + (p.kategoriDasar || '') + ' ' + (p.satuan || '')).toLowerCase().includes(q);
}

function syncKasirProductStates() {
  const qtyById = new Map();
  $$('#items .orderrow').forEach(row => {
    const p = products.find(x => x.id == row.dataset.pid);
    const qty = Number(row.querySelector('.q')?.value);
    if (!p || !Number.isInteger(qty) || qty < 1) return;
    const unit = unitOf(p, row.querySelector('.u')?.value);
    const key = String(row.dataset.pid);
    qtyById.set(key, (qtyById.get(key) || 0) + qty * (unit ? unit.faktor : 1));
  });
  $$('#kasirProductList .product-card').forEach(card => {
    const qty = qtyById.get(String(card.dataset.addProduct)) || 0;
    card.classList.toggle('in-cart', qty > 0);
    const badge = card.querySelector('.pc-in');
    if (badge) {
      badge.textContent = qty > 0 ? qty + '× di order' : '';
      badge.hidden = qty === 0;
    }
  });
}

function renderKasirProducts() {
  const list = $('#kasirProductList');
  if (!list) return;
  const hint = $('#kasirPickHint');
  const pager = $('#kasirPager');
  if (pager) pager.innerHTML = '';
  const q = ($('#kasirSearch')?.value || '').trim().toLowerCase();
  const kat = $('#kasirKat')?.value || '';
  const sort = $('#kasirSort')?.value || 'nama';
  const active = products.filter(p => p.aktif !== false).map(p=>({...p,stok:p.sellable??p.stok}));
  const filtered = sortProducts(active.filter(p =>
    filterStock(p,$('#cashStock').value) && matchExpiry(p,$('#cashExpiry').value) && (!kat || p.kategoriDasar === kat) && (!q || cocokProduk(p, q))
  ), sort);
  if (!active.length) {
    list.innerHTML = '<div class="empty product-empty">Belum ada produk aktif — owner perlu menambah atau mengaktifkan produk di tab Stok.</div>';
    hint.textContent = 'Belum ada produk aktif yang bisa dijual.';
    return;
  }
  if (!filtered.length) {
    list.innerHTML = '<div class="empty product-empty"><span>Tidak ada produk aktif yang cocok dengan filter ini.</span>' +
      '<button class="sm ghost" type="button" data-reset-kasir-search>Reset filter</button></div>';
    hint.textContent = '0 dari ' + active.length + ' produk aktif cocok dengan filter.';
    return;
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / KASIR_PAGE_SIZE));
  if (kasirPage > totalPages) kasirPage = totalPages;
  if (kasirPage < 1) kasirPage = 1;
  const pageItems = filtered.slice((kasirPage - 1) * KASIR_PAGE_SIZE, kasirPage * KASIR_PAGE_SIZE);
  list.innerHTML = pageItems.map(p => {
    const habis = p.stok <= 0;
    const nama = esc(p.nama);
    const satuan = p.satuan || '';
    const harga1 = money(priceOf(p, 1));
    const aria = habis
      ? nama + ', stok habis'
      : 'Tambah ' + nama + (satuan ? ' (' + satuan + ')' : '') + ', ' + harga1 + ' per ' + (satuan || 'satuan') + ', stok ' + p.stok;
    return '<button type="button" class="product-card" data-add-product="' + p.id + '"' +
        (habis ? ' disabled' : '') + ' title="' + esc(aria) + '" aria-label="' + esc(aria) + '">' + productArt(p) +
        '<span class="pc-top"><span class="pc-cat">' + esc(p.kategoriDasar || 'lainnya') + '</span>' +
          '<span class="pc-in" hidden></span></span>' +
        '<span class="pc-name">' + nama + '</span>' +
        '<span class="pc-bottom"><span class="pc-price">' + harga1 +
          (satuan ? '<small> / ' + esc(satuan) + '</small>' : '') + '</span>' +
          '<span class="pc-stock' + (habis ? ' habis' : '') + '">' + (habis ? 'Stok habis' : 'Stok ' + p.stok) + '</span></span>' +
        '<span class="pc-cta" aria-hidden="true">' + (habis ? 'Tidak tersedia' : '+ Tambah') + '</span>' +
      '</button>';
  }).join('');
  if (pager) pager.innerHTML = pagerHtml(kasirPage, totalPages, 'kpage');
  const sellable = filtered.filter(p => p.stok > 0).length;
  hint.textContent = active.length + ' produk aktif · ' + filtered.length + ' cocok' +
    (q ? ' untuk “' + q + '”' : '') + (sellable ? ' — klik produk untuk menambah ke order.' : ' — semua stok habis.');
  syncKasirProductStates();
}

async function muatKatalogKasir() {
  const r = await j('/api/products');
  if (!r.ok) throw new Error(r.data?.error || 'gagal muat produk');
  products = r.data;
  renderKasirProducts();
}

async function loadKasir() {
  const list = $('#kasirProductList');
  if (list && !products.length) {
    list.innerHTML = '<div class="empty product-empty">Memuat produk aktif…</div>';
    const hint = $('#kasirPickHint');
    if (hint) hint.textContent = 'Memuat katalog produk aktif…';
  }
  try {
    await muatKatalogKasir();
  } catch (e) {
    products = [];
    renderKasirProducts();
    if (list) {
      list.innerHTML = '<div class="empty product-empty"><span>Gagal memuat produk: ' + esc(e.message || e) + '</span>' +
        '<button class="sm ghost" type="button" data-retry-kasir>Coba lagi</button></div>';
    }
    const hint = $('#kasirPickHint');
    if (hint) hint.textContent = 'Katalog produk gagal dimuat.';
  }
  $$('#items .orderrow').forEach(updateRow);
  updateItemsUI();
}

/* ---- item order ---- */
function updateKasirTotals() {
  const el = $('#kasirTotal');
  if (!el) return;
  const rows = $$('#items .orderrow');
  let subtotal = 0, valid = 0;
  rows.forEach(row => {
    const p = products.find(x => x.id == row.dataset.pid);
    const qty = Number(row.querySelector('.q').value);
    if (!p || !Number.isInteger(qty) || qty < 1) return;
    const unit = unitOf(p, row.querySelector('.u')?.value);
    const price = unit ? unitPriceOf(p, unit) : priceOf(p, qty);
    if (price != null) { subtotal += price * qty; valid++; }
  });
  const okMoney = v => { const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : 0; };
  const ongkir = okMoney($('#ongkir')?.value);
  const diskon = okMoney($('#diskon')?.value);
  const metode = $('#metodeBayar')?.value || 'tunai';
  const total = subtotal + ongkir - diskon;
  const uang = parseUang($('#uangDibayar')?.value);
  let html = 'Subtotal ' + money(subtotal);
  if (diskon > 0) html += ' · Diskon ' + money(diskon);
  html += ' · Ongkir ' + money(ongkir) +
    '<span class="grand">Total <b>' + money(total) + '</b></span>';
  if ($('#payType').value==='dp' && uang>0 && uang<total) {
    html += '<span class="kembalian">Sisa tagihan '+money(total-uang)+'</span>';
  } else if ($('#payType').value==='lunas' && metode === 'tunai' && uang != null) {
    const kembali = uang - total;
    html += '<span class="kembalian' + (kembali < 0 ? ' kurang' : '') + '">' +
      (kembali < 0 ? 'Kurang ' : 'Kembalian ') + money(Math.abs(kembali)) + '</span>';
  }
  el.innerHTML = html;
  updatePayment(total,valid);
  const go = $('#go');
  if (go && !savingOrder) go.disabled = !valid || !!paymentIssue();
}

function updateItemsUI() {
  const rows = $$('#items .orderrow');
  const empty = $('#itemsEmpty');
  if (empty) empty.hidden = rows.length > 0;
  updateKasirTotals();
  syncKasirProductStates();
}

function updateRow(row) {
  const p = products.find(x => x.id == row.dataset.pid);
  const input = row.querySelector('.q');
  const pr = row.querySelector('.pr');
  const each = row.querySelector('.eachPrice');
  each.textContent = '—';
  const fail = (short, full) => {
    pr.textContent = short;
    pr.title = full;
    pr.classList.add('warn');
    row.setAttribute('aria-invalid', 'true');
    updateKasirTotals(); syncKasirProductStates();
  };
  if (!p) return fail('—', 'produk tidak tersedia');
  const raw = input.value.trim();
  const qty = Number(raw);
  if (raw === '' || !Number.isInteger(qty) || qty < 1) {
    return fail('Qty ≥ 1', 'Qty harus bilangan bulat ≥ 1');
  }
  const selected = unitOf(p, row.querySelector('.u')?.value);
  const price = selected ? unitPriceOf(p, selected) : priceOf(p, qty);
  const label = selected ? selected.nama : (p.satuan || 'sat');
  if (price == null) return fail('Harga belum ada', 'Harga satuan ' + label + ' belum diatur');
  const baseQty = qty * (selected ? selected.faktor : 1);
  const stokKurang = baseQty > (p.sellable??p.stok);
  each.textContent = money(price);
  pr.textContent = money(price * qty);
  pr.title = money(price) + ' / ' + label +
    (selected ? ' (' + baseQty + ' ' + (p.satuan || 'sat') + ')' : '') +
    (stokKurang ? ' · stok kurang (' + p.stok + ' ' + (p.satuan || 'sat') + ')' : '');
  pr.classList.toggle('warn', stokKurang);
  if (stokKurang) row.setAttribute('aria-invalid', 'true'); else row.removeAttribute('aria-invalid');
  updateKasirTotals(); syncKasirProductStates();
}

function tambahProdukKeOrder(pid) {
  const p = products.find(x => x.id == pid);
  if (!p || p.aktif === false) { toast('produk tidak aktif atau tidak ditemukan', 'err'); return; }
  if ((p.sellable??p.stok) <= 0) { toast('stok ' + p.nama + ' habis', 'err'); return; }
  const announce = msg => { const a = $('#kasirAnnounce'); if (a) a.textContent = msg; };
  const existing = $('#items .orderrow[data-pid="' + p.id + '"]');
  if (existing) {
    const q = existing.querySelector('.q');
    const current = Number(q.value);
    const base = Number.isInteger(current) && current > 0 ? current : 0;
    const unit = unitOf(p, existing.querySelector('.u')?.value);
    const factor = unit ? unit.faktor : 1;
    const nextQty = base + 1;
    if (nextQty * factor > (p.sellable??p.stok)) {
      toast('stok ' + p.nama + ' tinggal ' + (p.sellable??p.stok) + ' ' + (p.satuan || 'sat'), 'err');
      q.focus(); q.select?.(); return;
    }
    q.value = nextQty;
    existing.removeAttribute('aria-invalid');
    updateRow(existing);
    announce(p.nama + ' ditambah, jumlah ' + nextQty + ' ' + (unit ? unit.nama : (p.satuan || 'sat')) + '.');
    return;
  }
  const units = p.units || [];
  const meta = p.nama + ' · ' + [p.kategoriDasar, p.satuan, 'stok ' + p.stok].filter(Boolean).join(' · ');
  const el = document.createElement('div');
  el.className = 'orderrow';
  el.dataset.pid = p.id;
  el.innerHTML = '<span class="orow-name" title="' + esc(meta) + '">' + esc(p.nama) + '</span>' +
    '<input class="q" type="number" min="1" step="1" inputmode="numeric" value="1" aria-label="Qty ' + esc(p.nama) + '" title="Qty">' +
    '<span class="itemRate"><span class="eachPrice"></span> / ' + (units.length
      ? '<select class="u" aria-label="Satuan ' + esc(p.nama) + '" title="Satuan">' +
          '<option value="" title="' + esc(p.satuan || 'sat') + '">' + esc(p.satuan || 'sat') + '</option>' +
          units.map(u => '<option value="' + u.id + '" title="' + esc(u.nama) + ' = ' + u.faktor + ' ' + esc(p.satuan || 'sat') + '">' + esc(u.nama) + '</option>').join('') +
        '</select>'
      : esc(p.satuan || 'sat')) + '</span>' +
    '<span class="pr" aria-live="off"></span>' +
    '<button class="sm ghost orow-del" type="button" data-remove aria-label="Hapus ' + esc(p.nama) + ' dari order" title="Hapus">×</button>';
  const qEl = el.querySelector('.q');
  for (const delta of [-1,1]) {
    const button=document.createElement('button');
    button.type='button'; button.className='ghost sm qtyStep';
    button.textContent=delta===1?'+':'−';
    button.setAttribute('aria-label',(delta===1?'Tambah ':'Kurangi ')+p.nama);
    button.onclick=()=>{qEl.value=Math.max(1,Number(qEl.value)+delta);updateRow(el)};
    qEl.insertAdjacentElement(delta===1?'afterend':'beforebegin',button);
  }
  qEl.addEventListener('input', () => { el.removeAttribute('aria-invalid'); updateRow(el); });
  el.querySelector('.u')?.addEventListener('change', () => { el.removeAttribute('aria-invalid'); updateRow(el); });
  el.querySelector('[data-remove]').addEventListener('click', () => {
    const next = el.nextElementSibling?.querySelector('[data-remove]') || el.previousElementSibling?.querySelector('[data-remove]');
    el.remove();
    updateItemsUI();
    if (next?.isConnected) next.focus(); else $('#kasirSearch')?.focus();
  });
  $('#items').appendChild(el);
  updateRow(el);
  updateItemsUI();
  announce(p.nama + ' ditambahkan ke order, jumlah 1.');
}
