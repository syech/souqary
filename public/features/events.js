'use strict';

/* ============================================================
   BINDING + INIT
   ============================================================ */
$('#loginForm').addEventListener('submit', e => { e.preventDefault(); login(); });
$('#skipLink').onclick = () => { const m = $('#main'); m.focus(); m.scrollIntoView({ block: 'start' }); };
// Product grid: klik kartu produk langsung tambah ke order (tidak pake dropdown)
// Delegasi event karena kartu di-render secara dinamis
document.addEventListener('click', e => {
  const card = e.target.closest('.product-card');
  if (!card) return;
  const pid = card.dataset.addProduct;
  if (!pid) return;
  tambahProdukKeOrder(pid);
});
$('#go').onclick = async () => {
  await saveOrder();
  if(!savingOrder && $('#checkout').open) $('#checkout').close();
};
$('#btnSaveCust').onclick = simpanPelanggan;
$('#kasirSearch').addEventListener('input', () => { kasirPage = 1; renderKasirProducts(); });
['kasirKat', 'kasirSort'].forEach(id => {
  $('#' + id)?.addEventListener('change', () => { kasirPage = 1; renderKasirProducts(); });
});
$('#kasirProductList').addEventListener('click', e => {
  if (!e.target.closest('[data-reset-kasir-search]')) return;
  $('#kasirSearch').value = '';
  $('#cashStock').value=$('#cashExpiry').value=$('#kasirKat').value='';
  $('#kasirSort').value='nama';
  kasirPage = 1;
  renderKasirProducts();
  $('#kasirSearch')?.focus();
});
$('#kasirPager')?.addEventListener('click', e => {
  const b = e.target.closest('[data-kpage]');
  if (!b) return;
  kasirPage = Number(b.dataset.kpage);
  renderKasirProducts();
});
$('#ongkir').addEventListener('input', updateKasirTotals);
$('#diskon')?.addEventListener('input', updateKasirTotals);
$('#uangDibayar')?.addEventListener('input', e => {
  const el = e.target;
  const formatted = formatUang(el.value);
  if (el.value !== formatted) el.value = formatted;
  updateKasirTotals();
});
// metode bayar: uang diterima & nominal cepat hanya relevan untuk tunai
$('#metodeBayar').addEventListener('change', () => {
  const tunai = $('#metodeBayar').value === 'tunai';
  const pay = $('#kasirpay'), qp = $('#quickpay');
  if (pay) pay.hidden = !tunai;
  if (qp) qp.hidden = !tunai;
  if (!tunai) { const u = $('#uangDibayar'); if (u) u.value = ''; }
  updateKasirTotals();
});
// nominal cepat = uang diterima (kembalian dihitung otomatis)
$('#quickpay')?.addEventListener('click', e => {
  const b = e.target.closest('[data-uang]');
  if (!b) return;
  const el = $('#uangDibayar');
  el.value = formatUang(b.dataset.uang);
  updateKasirTotals();
  if(!$('#go').disabled)$('#go').focus()
});
// "Order baru" buka lagi grid produk setelah submit
$('#btnNewOrder').addEventListener('click', () => {
  $('#kasirProductList')?.closest('fieldset')?.classList.remove('closed');
  $('#btnNewOrder').hidden = true;
  $('#kasirSearch')?.focus();
});
['custNama', 'custNo'].forEach(id => {
  const inp = $('#' + id);
  inp.addEventListener('input', () => {
    if (inp.getAttribute('aria-invalid') === 'true') setKasirFieldError(id, null);
  });
});
$('#refresh').onclick = () => { products = []; stokPage = 1; loadStok(); };
$('#btnAddProd').onclick = bukaProdukForm;
$('#btnCancelProd').onclick = batalProdukForm;
$('#btnAddTier').onclick = () => addTierRow();
$('#btnAddUnit')?.addEventListener('click', async () => {
  if (editingProdukId == null) return;
  const p = products.find(x => x.id === editingProdukId);
  if (!p) return;
  const errEl = $('#unitErr');
  const showErr = msg => { errEl.textContent = msg; errEl.hidden = false; };
  const nama = $('#unitNama').value.trim();
  const faktor = Number($('#unitFaktor').value);
  const hRaw = $('#unitHarga').value.trim();
  const harga = hRaw === '' ? null : Number(hRaw);
  if (!nama) return showErr('Nama satuan wajib diisi.');
  if (!Number.isInteger(faktor) || faktor < 1) return showErr('Faktor harus bilangan bulat > 0.');
  if (harga != null && (!Number.isInteger(harga) || harga < 0)) return showErr('Harga harus bilangan bulat ≥ 0.');
  if (nama.toLowerCase() === String(p.satuan || '').trim().toLowerCase()) return showErr('Satuan tambahan tidak boleh sama dengan satuan dasar.');
  const btn = $('#btnAddUnit');
  const editId = editingUnitId;
  btn.disabled = true;
  try {
    const r = editId != null
      ? await j('/api/units/' + editId, { nama, faktor, harga }, 'PATCH')
      : await j('/api/products/' + editingProdukId + '/units', { nama, faktor, harga }, 'POST');
    if (r.ok) {
      errEl.hidden = true; errEl.textContent = '';
      p.units = editId != null
        ? (p.units || []).map(x => String(x.id) === String(editId) ? r.data : x)
        : [...(p.units || []), r.data];
      resetUnitForm();
      renderEditUnits(p);
      toast('satuan "' + r.data.nama + '" ' + (editId != null ? 'diperbarui' : 'ditambahkan'), 'ok');
    } else showErr(r.data?.error || (editId != null ? 'gagal perbarui satuan' : 'gagal tambah satuan'));
  } catch (e) {
    showErr(e.message || String(e));
  } finally {
    if (btn.isConnected) btn.disabled = false;
  }
});
$('#btnCancelUnit')?.addEventListener('click', resetUnitForm);
$('#addProd').addEventListener('submit', e => { e.preventDefault(); saveProduk(); });
/* FASE 18 — form beli stok: POST atomik (stok +N, ledger expense, audit) lalu refresh tabel. */
$('#beliForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = +$('#beliProduk').value;
  const qty = Math.floor(+$('#beliQty').value);
  if (!id || !Number.isInteger(qty) || qty < 1) return toast('pilih produk & jumlah > 0', 'err');
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    const r = await j('/api/products/' + id + '/pembelian', { qty,exp:$('#beliExp').value },  'POST');
    if (r.ok) {
      products=[];
      $('#beliExp').value='';
      toast('Pembelian ' + r.data.nama + ' +' + qty + ' (stok kini ' + r.data.stok + ') — tercatat di kas & audit', 'ok');
      await loadStok();
    } else toast('gagal: ' + (r.data?.error || 'pembelian ditolak'), 'err');
  } catch (err) {
    toast('gagal: ' + (err.message || err), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
});
$('#addProd').addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault();
    batalProdukForm();
  }
});

/* stok: cari (debounce kecil), filter status, reset filter, retry, tautan error summary */
let stokTimer = null;
$('#stokSearch').addEventListener('input', () => {
  stokPage = 1;
  clearTimeout(stokTimer);
  stokTimer = setTimeout(loadStok, 120);
});
$('#stokFilter').addEventListener('change', () => { stokPage = 1; loadStok(); });
$('#stokKat')?.addEventListener('change', () => { stokPage = 1; loadStok(); });
$('#stokSort')?.addEventListener('change', () => { stokPage = 1; loadStok(); });
$('#stok').addEventListener('click', e => {
  if (e.target.closest('[data-reset-filter]')) {
    $('#stokSearch').value = '';
    $('#expiryFilter').value=$('#availability').value='';
    const f = $('#stokFilter'); if (f) f.value = 'all';
    const k = $('#stokKat'); if (k) k.value = '';
    const s = $('#stokSort'); if (s) s.value = 'nama';
    stokPage = 1;
    loadStok();
    $('#stokSearch').focus();
  }
  if (e.target.closest('[data-retry-stok]')) { products = []; loadStok(); }
  const pageBtn = e.target.closest('[data-spage]');
  if (pageBtn) {
    stokPage = Number(pageBtn.dataset.spage);
    loadStok();
  }
});
$('#addProdErr').addEventListener('click', e => {
  const b = e.target.closest('[data-goto]');
  if (!b) return;
  const inp = document.getElementById(b.dataset.goto);
  if (inp) inp.focus();
});

/* validasi on-blur (field terisi) + bersihkan error saat mengetik ulang */
['npNama', 'npStok', 'npHarga', 'npModal'].forEach(id => {
  const inp = $('#' + id);
  inp.addEventListener('input', () => {
    if (inp.getAttribute('aria-invalid') === 'true') setFieldError(id, null);
    if (id === 'npHarga' || id === 'npModal') updateMarginPreview();
  });
  inp.addEventListener('blur', () => {
    if (inp.dataset.serverErr) return; // error dari server bertahan sampai isian diubah
    const raw = inp.value.trim();
    if (raw === '') { if (id !== 'npNama') setFieldError(id, null); return; }
    if (id === 'npNama') return;
    const v = Number(raw);
    const label = id === 'npStok' ? 'Stok' : id === 'npHarga' ? 'Harga jual dasar' : 'Harga modal';
    if (!Number.isInteger(v) || v < 0) setFieldError(id, label + ' harus bilangan bulat ≥ 0.');
    else setFieldError(id, null);
  });
});
$('#npTiers').addEventListener('input', e => {
  const row = e.target.closest('.tierrow');
  if (!row || !row.classList.contains('has-error')) return;
  row.classList.remove('has-error');
  row.querySelectorAll('input').forEach(i => i.removeAttribute('aria-invalid'));
  const err = row.querySelector('.ferr');
  if (err) { err.hidden = true; err.textContent = ''; }
});
$('#rper').onchange=()=>{$('#rn').closest('.field').hidden=$('#rper').value!=='day'};
$('#gorep').onclick = () => { laporanPage = 1; loadLaporan(); };
$('#rep').addEventListener('click', e => {
  const b = e.target.closest('[data-lpage]');
  if (!b) return;
  laporanPage = Number(b.dataset.lpage);
  loadLaporan();
});
$('#goprod').onclick = loadLaporanProduk;
/* FASE 19 — Kas: reload & ganti rentang (tipe mengikuti route aktif) */
$('#gokas').onclick = () => loadKas(kasTipe);
$('#kasPer').addEventListener('change', () => loadKas(kasTipe));
/* FASE 19 — Transfer Rekening: buka rekening + transfer atomik */
$('#rekeningForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nama = $('#rekeningNama').value.trim();
  const saldoMula = $('#rekeningMula').value === '' ? 0 : Number($('#rekeningMula').value);
  if (nama.length < 2) return toast('nama 2–50 karakter', 'err');
  const r = await j('/api/rekening', { nama, saldoMula }, 'POST');
  if (r.status === 201) { toast('rekening "' + nama + '" dibuka (saldo mula ' + money(saldoMula) + ')', 'ok'); loadRekening(); }
  else toast(r.data?.error || 'gagal buka rekening', 'err');
});
$('#rekeningTransfer').addEventListener('submit', async e => {
  e.preventDefault();
  const dari = +$('#rekeningDari').value, ke = +$('#rekeningKe').value;
  const jumlah = Number($('#rekeningJumlah').value);
  const catatan = $('#rekeningCatatan').value.trim() || undefined;
  if (!dari || !ke || !Number.isInteger(jumlah) || jumlah < 1) return toast('isi asal, tujuan & jumlah > 0', 'err');
  const r = await j('/api/rekening/transfer', { dari, ke, jumlah, catatan }, 'POST');
  if (r.status === 201) { toast('transfer ' + money(jumlah) + ' ' + (r.data?.dari || '') + ' → ' + (r.data?.ke || '') + ' tercatat', 'ok'); loadRekening(); }
  else toast(r.data?.error || 'gagal transfer', 'err');
});
/* FASE 19 — Purchase Order */
$('#poForm').addEventListener('submit', async e => {
  e.preventDefault();
  const supplier = $('#poSupplier').value.trim();
  const prodId = +$('#poProduk').value;
  const qty = Number($('#poQty').value);
  const harga = $('#poHarga').value === '' ? undefined : Number($('#poHarga').value);
  if (supplier.length < 2 || !prodId || !Number.isInteger(qty) || qty < 1) return toast('supplier, produk & qty > 0 wajib diisi', 'err');
  const prod = products.find(p => p.id === prodId);
  const r = await j('/api/po', { supplier, items: [{ productId: prodId, nama: prod ? prod.nama : '', qty, harga: harga ?? null }] }, 'POST');
  if (r.status === 201) { toast('PO #' + r.data.id + ' (' + esc(supplier) + ') dibuat — ' + qty + ' × ' + esc(prod?.nama || '?'), 'ok'); loadPo(); }
  else toast(r.data?.error || 'gagal buat PO', 'err');
});
/* FASE 19 — Piutang & Pelunasan */
$('#piutangForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nama = $('#piutangNama').value.trim();
  const total = Number($('#piutangTotal').value);
  const orderId = $('#piutangOrderId').value ? +$('#piutangOrderId').value : undefined;
  const catatan = $('#piutangCatatan').value.trim() || undefined;
  if (nama.length < 2 || !Number.isInteger(total) || total < 1) return toast('nama debitur & jumlah > 0 wajib diisi', 'err');
  const r = await j('/api/piutang', { nama, total, orderId, catatan }, 'POST');
  if (r.status === 201) { toast('piutang #' + r.data.id + ' (' + esc(nama) + ' ' + money(total) + ') tercatat', 'ok'); loadPiutang(); }
  else toast(r.data?.error || 'gagal catat piutang', 'err');
});
$('#pelunasanForm').addEventListener('submit', async e => {
  e.preventDefault();
  const piutangId = +$('#pelunasanPiutang').value;
  const jumlah = Number($('#pelunasanJumlah').value);
  const catatan = $('#pelunasanCatatan').value.trim() || undefined;
  if (!piutangId || !Number.isInteger(jumlah) || jumlah < 1) return toast('pilih piutang & jumlah > 0', 'err');
  const submit=$('#pelunasanForm button[type=submit]');
  if(submit.disabled)return;
  submit.disabled=true;
  try{
  const r = await j('/api/piutang/' + piutangId + '/pelunasan', { jumlah, catatan, rekeningId:+$('#payAccount').value }, 'POST');
  if (r.status === 201) { toast('pelunasan ' + money(jumlah) + ' tercatat (sisa ' + money(r.data.sisa) + (r.data.lunas ? ' — LUNAS' : '') + ')', 'ok'); $('#pelunasanForm').reset();await loadPelunasan(); loadPiutang(); }
  else toast(r.data?.error || 'gagal catat pelunasan', 'err');
  }finally{submit.disabled=false}
});
/* FASE 19 — Retur Pembelian + Pendanaan */
$('#returPembelianForm').addEventListener('submit', async e => {
  e.preventDefault();
  const produk = +$('#returPembelianProduk').value;
  const qty = Number($('#returPembelianQty').value);
  const catatan = $('#returPembelianCatatan').value.trim() || undefined;
  if (!produk || !Number.isInteger(qty) || qty < 1) return toast('pilih produk & qty > 0', 'err');
  const r = await j('/api/products/' + produk + '/retur-pembelian', { qty, catatan }, 'POST');
  if (r.status === 201) { toast('retur pembelian ' + r.data.nama + ' qty' + qty + ' tercatat (stok balik + ledger)', 'ok'); loadReturPembelian(); }
  else toast(r.data?.error || 'gagal retur pembelian', 'err');
});
$('#pendanaanForm').addEventListener('submit', async e => {
  e.preventDefault();
  const jumlah = Number($('#pendanaanJumlah').value);
  const rekeningId = $('#pendanaanRekening').value ? +$('#pendanaanRekening').value : undefined;
  const catatan = $('#pendanaanCatatan').value.trim() || undefined;
  if (!Number.isInteger(jumlah) || jumlah < 1) return toast('jumlah harus bilangan bulat > 0', 'err');
  const r = await j('/api/pendanaan', { jumlah, rekeningId, catatan }, 'POST');
  if (r.status === 201) { toast('pendanaan ' + money(jumlah) + ' → ' + (r.data?.rekening || 'Kas') + ' tercatat', 'ok'); loadPendanaan(); }
  else toast(r.data?.error || 'gagal catat pendanaan', 'err');
});
$('#goout').onclick = loadOutreach;
$('#outbatch').onclick = async () => {
  const r = await j('/api/outreach/batch-run', {}, 'POST');
  if (r.ok) toast('batch: ' + r.data.kandidat + ' kandidat, ' + r.data.dibuat + ' draft dibuat (' + r.data.pakaiTemplate + ' pakai template) — cek antrean', 'ok');
  else toast('gagal: ' + (r.data?.error || 'batch outreach'));
  loadOutreach();
};
$('#impbtn').onclick = async () => {
  const r = await j('/api/prospects/import', { rows: $('#prospimp').value }, 'POST');
  if (r.ok) {
    toast('import: ' + r.data.dibuat + ' baru, ' + r.data.diperbarui + ' diperbarui' + (r.data.skipped?.length ? '; ' + r.data.skipped.length + ' baris dilewati (nomor tak valid)' : ''), 'ok');
    $('#prospimp').value = '';
    $('#prospimp').dispatchEvent(new Event('refreshText'));
    loadProspects();
  } else toast('gagal: ' + (r.data?.error || 'import ditolak'));
};
$('#prospbatch').onclick = async () => {
  const r = await j('/api/prospects/batch-run', { maxDraft: 5 }, 'POST');
  if (r.ok) toast('draft prospek: ' + r.data.dibuat + ' dibuat (' + r.data.pakaiTemplate + ' pakai template) — cek antrean Outreach', 'ok');
  else toast('gagal: ' + (r.data?.error || 'batch prospek'));
};
$('#goig').onclick = loadIg;
$('#igbatch').onclick = async () => {
  const r = await j('/api/ig/content/batch-run', { maxDraft: 5 }, 'POST');
  if (r.ok) toast('konten: ' + r.data.dibuat + ' draft dibuat (' + r.data.pakaiTemplate + ' pakai template) — review sebelum approve', 'ok');
  else toast('gagal: ' + (r.data?.error || 'batch konten'));
  loadIg();
};
$('#igpoll').onclick = async () => {
  const r = await j('/api/ig/inbox/poll', {}, 'POST');
  if (r.ok) toast('inbox: ' + r.data.baru + ' pesan baru didraft (' + r.data.pakaiTemplate + ' pakai template)' + (r.data.live ? ' [LIVE]' : ' [dry-run]') + ' — review sebelum approve', 'ok');
  else toast('gagal: ' + (r.data?.error || 'poll inbox'));
  loadIg();
};
