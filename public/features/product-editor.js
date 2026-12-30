'use strict';

/* ---------- tambah produk baru (owner): validasi inline + error summary ---------- */
const ERR_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6v3.5M8 11.5v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const PRODUK_FIELDS = ['npNama', 'npKat', 'npSatuan', 'npStok', 'npHarga', 'npModal'];
let tierSeq = 0;
let savingProduk = false;
let editingProdukId = null;
let editingUnitId = null;
let stokFormOpener = null;

function setFieldError(id, msg) {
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
    delete inp.dataset.serverErr;
    field?.classList.remove('has-error');
    err.hidden = true; err.textContent = '';
  }
}

function clearFormErrors() {
  PRODUK_FIELDS.forEach(id => setFieldError(id, null));
  $$('#npTiers .tierrow').forEach(row => {
    row.classList.remove('has-error');
    row.querySelectorAll('input').forEach(inp => inp.removeAttribute('aria-invalid'));
    const err = row.querySelector('.ferr');
    if (err) { err.hidden = true; err.textContent = ''; }
  });
  const sum = $('#addProdErr');
  sum.hidden = true; sum.innerHTML = '';
}

function bacaAngka(id) {
  const raw = $('#' + id).value.trim();
  return raw === '' ? null : Number(raw);
}

function validasiProduk() {
  const errors = [];
  const add = (id, msg) => errors.push({ id, msg });
  if (!$('#npNama').value.trim()) add('npNama', 'Nama produk wajib diisi.');
  if (!$('#npKat').value) add('npKat', 'Kategori wajib dipilih.');
  if (!$('#npSatuan').value) add('npSatuan', 'Satuan wajib dipilih.');
  const stok = bacaAngka('npStok');
  if (stok !== null && (!Number.isInteger(stok) || stok < 0)) add('npStok', 'Stok harus bilangan bulat ≥ 0.');
  const harga = bacaAngka('npHarga');
  if (harga !== null && (!Number.isInteger(harga) || harga < 0)) add('npHarga', 'Harga jual dasar harus bilangan bulat ≥ 0.');
  const modal = bacaAngka('npModal');
  if (modal !== null && (!Number.isInteger(modal) || modal < 0)) add('npModal', 'Harga modal harus bilangan bulat ≥ 0.');
  const seen = new Set();
  $$('#npTiers > .tierrow').forEach((row, i) => {
    const qRaw = row.querySelector('.tq').value.trim();
    const hRaw = row.querySelector('.th').value.trim();
    if (qRaw === '' && hRaw === '') return; // baris kosong diabaikan
    const rowErrs = [];
    const q = Number(qRaw), hAmt = Number(hRaw);
    const qOk = qRaw !== '' && Number.isInteger(q) && q >= 1;
    const hOk = hRaw !== '' && Number.isInteger(hAmt) && hAmt > 0;
    if (!qOk) rowErrs.push('qty minimal harus bilangan bulat ≥ 1');
    if (!hOk) rowErrs.push('harga harus bilangan bulat > 0');
    if (qOk) {
      if (seen.has(q)) rowErrs.push('qty minimal ' + q + ' duplikat');
      seen.add(q);
    }
    if (rowErrs.length) errors.push({ row, msg: 'Tier ' + (i + 1) + ': ' + rowErrs.join('; ') + '.' });
  });
  return errors;
}

function tampilkanErrorProduk(errors) {
  clearFormErrors();
  errors.forEach(e => {
    if (e.id) {
      setFieldError(e.id, e.msg);
      if (e.server) { const inp = document.getElementById(e.id); if (inp) inp.dataset.serverErr = '1'; }
      return;
    }
    if (e.row) {
      const det = e.row.closest('details');
      if (det) det.open = true; // buka bagian tier agar error terlihat
      e.row.classList.add('has-error');
      e.row.querySelectorAll('input').forEach(inp => inp.setAttribute('aria-invalid', 'true'));
      const err = e.row.querySelector('.ferr');
      err.innerHTML = ERR_ICON + '<span>' + esc(e.msg) + '</span>';
      err.hidden = false;
    }
  });
  if (!errors.length) return;
  const linked = errors.filter(e => e.id);
  const sum = $('#addProdErr');
  sum.innerHTML = '<h4>Periksa isian berikut</h4><ul>' +
    errors.map(e => e.id
      ? '<li><button type="button" class="errlink" data-goto="' + e.id + '">' + esc(e.msg) + '</button></li>'
      : '<li>' + esc(e.msg) + '</li>').join('') + '</ul>';
  sum.hidden = false;
  if (linked.length) sum.focus(); else $('#btnSaveProd').focus();
}

function setSelectValue(sel, value) {
  sel.querySelectorAll('option[data-dynamic]').forEach(o => o.remove());
  if (value && ![...sel.options].some(o => o.value === value)) {
    const o = new Option(value, value);
    o.dataset.dynamic = '1';
    sel.add(o);
  }
  sel.value = value;
}

function setProdukFormMode(p) {
  editingProdukId = p ? p.id : null;
  $('#addProdTitle').textContent = p ? 'Edit produk — ' + p.nama : 'Tambah produk baru';
  $('#btnSaveProd').textContent = p ? 'Simpan perubahan' : 'Simpan produk';
}

function resetUnitForm() {
  editingUnitId = null;
  const nama = $('#unitNama'); if (nama) nama.value = '';
  const faktor = $('#unitFaktor'); if (faktor) faktor.value = '1';
  const harga = $('#unitHarga'); if (harga) harga.value = '';
  const btn = $('#btnAddUnit'); if (btn) btn.textContent = '+ tambah satuan';
  const cancel = $('#btnCancelUnit'); if (cancel) cancel.hidden = true;
  const err = $('#unitErr'); if (err) { err.hidden = true; err.textContent = ''; }
}

function renderEditUnits(p) {
  const box = $('#npUnitsBox');
  const list = $('#npUnits');
  if (!box || !list) return;
  box.hidden = !p;
  if (!p) { list.innerHTML = ''; return; }
  const units = p.units || [];
  list.innerHTML = units.length
    ? units.map(u => {
      const price = unitPriceOf(p, u);
      return '<div class="unitrow" data-unit-id="' + u.id + '">' +
        '<span>' + esc(u.nama) + ' = ' + u.faktor + ' ' + esc(p.satuan || '') + '</span> ' +
        '<small>' + (price != null ? money(price) : 'harga belum ada') + (u.harga != null ? ' (override)' : ' (dasar × faktor)') + '</small> ' +
        '<button class="sm ghost" type="button" data-edit-unit="' + u.id + '" aria-label="Edit satuan ' + esc(u.nama) + '">Edit</button>' +
        '<button class="sm ghost" type="button" data-del-unit="' + u.id + '" aria-label="Hapus satuan ' + esc(u.nama) + '">Hapus</button></div>';
    }).join('')
    : '<p class="hint">Belum ada satuan tambahan.</p>';
  list.querySelectorAll('[data-edit-unit]').forEach(btn => {
    btn.onclick = () => {
      const u = units.find(x => String(x.id) === String(btn.dataset.editUnit));
      if (!u) return;
      editingUnitId = u.id;
      $('#unitNama').value = u.nama;
      $('#unitFaktor').value = u.faktor;
      $('#unitHarga').value = u.harga != null ? u.harga : '';
      $('#btnAddUnit').textContent = 'Simpan perubahan';
      $('#btnCancelUnit').hidden = false;
      const err = $('#unitErr'); if (err) { err.hidden = true; err.textContent = ''; }
      $('#unitNama').focus();
    };
  });
  list.querySelectorAll('[data-del-unit]').forEach(btn => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const r = await j('/api/units/' + btn.dataset.delUnit, {}, 'DELETE');
        if (r.ok) {
          p.units = (p.units || []).filter(x => String(x.id) !== String(btn.dataset.delUnit));
          if (String(editingUnitId) === String(btn.dataset.delUnit)) resetUnitForm();
          renderEditUnits(p);
          toast('satuan dihapus', 'ok');
        } else toast('gagal: ' + (r.data?.error || 'hapus satuan gagal'), 'err');
      } catch (e) {
        toast('gagal: ' + (e.message || e), 'err');
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    };
  });
}

function resetProdukForm() {
  batchFields(null);
  setProdukFormMode(null);
  $('#npNama').value = '';
  $('#npNama').removeAttribute('aria-invalid');
  setSelectValue($('#npKat'), 'kurma');
  setSelectValue($('#npSatuan'), 'pack');
  $('#npStok').value = '0';
  $('#npHarga').value = '';
  $('#npModal').value = '';
  $('#npKemasan').value = '';
  $('#npTiers').innerHTML = '';
  $$('#addProd .tierbox').forEach(det => { det.open = false; });
  renderEditUnits(null);
  resetUnitForm();
  const prev = $('#npMargin');
  prev.hidden = true; prev.textContent = '';
  clearFormErrors();
  updateMarginPreview();
}

function isiProdukForm(p) {
  batchFields(p);
  setSelectValue($('#npKat'), p.kategoriDasar || 'kurma');
  setSelectValue($('#npSatuan'), p.satuan || 'pack');
  $('#npNama').value = p.nama || '';
  $('#npStok').value = p.stok ?? 0;
  $('#npHarga').value = p.hargaDasar != null ? p.hargaDasar : '';
  $('#npModal').value = p.hargaModal != null ? p.hargaModal : '';
  $('#npKemasan').value = p.kemasanPorsi || '';
  $('#npTiers').innerHTML = '';
  const tiers = [...(p.tiers || [])].sort((a, b) => a.qtyMinimum - b.qtyMinimum);
  tiers.forEach(t => addTierRow(t, { focus: false }));
  const det = $('#npTiers').closest('details'); if (det) det.open = tiers.length > 0;
  renderEditUnits(p);
  const unitBox = $('#npUnitsBox'); if (unitBox) unitBox.open = false;
  resetUnitForm();
  updateMarginPreview();
}

function bukaProdukForm() {
  resetProdukForm();
  stokFormOpener = $('#btnAddProd');
  $('#addProd').hidden = false;
  $('#btnAddProd').setAttribute('aria-expanded', 'true');
  $('#npNama').focus();
}

function bukaEditProduk(id, opener) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  resetProdukForm();
  stokFormOpener = opener || null;
  setProdukFormMode(p);
  isiProdukForm(p);
  $('#addProd').hidden = false;
  $('#btnAddProd').setAttribute('aria-expanded', 'true');
  const form = $('#addProd');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  form.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  $('#npNama').focus({ preventScroll: true });
}

function tutupProdukForm(kembalikanFokus, opener) {
  const target = opener || stokFormOpener;
  $('#addProd').hidden = true;
  $('#btnAddProd').setAttribute('aria-expanded', 'false');
  clearFormErrors();
  stokFormOpener = null;
  if (kembalikanFokus) {
    if (target && target.isConnected && target.offsetParent !== null) target.focus();
    else if (!$('#btnAddProd').hidden) $('#btnAddProd').focus();
    else $('#stokFilter')?.focus();
  }
}

function batalProdukForm() {
  const opener = stokFormOpener;
  resetProdukForm();
  tutupProdukForm(true, opener);
}

function updateMarginPreview() {
  const el = $('#npMargin');
  const harga = bacaAngka('npHarga'), modal = bacaAngka('npModal');
  if (harga === null || modal === null || !Number.isInteger(harga) || !Number.isInteger(modal) || harga < 0 || modal < 0) {
    el.hidden = true; el.textContent = '';
    return;
  }
  const margin = harga - modal;
  if (margin < 0) {
    el.innerHTML = 'Harga jual di bawah modal — rugi <b>' + money(Math.abs(margin)) + '</b> per satuan.';
  } else {
    const pct = modal > 0 ? ' (' + Math.round(margin / modal * 100) + '% dari modal)' : '';
    el.innerHTML = 'Potensi margin per satuan: <b>' + money(margin) + '</b>' + pct;
  }
  el.hidden = false;
}

function addTierRow(tier, opts) {
  opts = opts || {};
  tierSeq++;
  const qId = 'tierQ' + tierSeq, hId = 'tierH' + tierSeq;
  const el = document.createElement('div');
  el.className = 'tierrow';
  el.innerHTML = '<div class="field"><label class="label" for="' + qId + '">Qty minimal</label>' +
      '<input id="' + qId + '" type="number" min="1" step="1" inputmode="numeric" class="tq" placeholder="mis. 5" style="width:120px"></div>' +
    '<div class="field"><label class="label" for="' + hId + '">Harga per satuan (Rp)</label>' +
      '<input id="' + hId + '" type="number" min="0" step="1" inputmode="numeric" class="th" placeholder="Rp" style="width:150px"></div>' +
    '<button class="sm ghost" type="button" data-del aria-label="Hapus tier">Hapus</button>' +
    '<p class="ferr" hidden></p>';
  if (tier) {
    el.querySelector('.tq').value = tier.qtyMinimum;
    el.querySelector('.th').value = tier.harga;
  }
  el.querySelector('[data-del]').onclick = () => el.remove();
  $('#npTiers').appendChild(el);
  if (opts.focus !== false) $('#' + qId).focus();
}

async function saveProduk() {
  if (savingProduk) return;
  const errors = validasiProduk();
  if (errors.length) { tampilkanErrorProduk(errors); return; }
  clearFormErrors();
  const wasEdit = editingProdukId != null;
  const editId = editingProdukId;
  const tiers = $$('#npTiers > .tierrow')
    .filter(r => r.querySelector('.tq').value.trim() !== '' || r.querySelector('.th').value.trim() !== '')
    .map(r => ({
      qtyMinimum: +r.querySelector('.tq').value,
      harga: +r.querySelector('.th').value,
    }));
  const kemasan = $('#npKemasan').value.trim();
  const body = {
    batchId:$('#npBatch').value,exp:$('#npExp').value,newExp:$('#newExp').value,
    nama: $('#npNama').value.trim(),
    kategoriDasar: $('#npKat').value,
    satuan: $('#npSatuan').value,
    stok: $('#npStok').value === '' ? 0 : +$('#npStok').value,
    hargaDasar: $('#npHarga').value === '' ? null : +$('#npHarga').value,
    hargaModal: $('#npModal').value === '' ? null : +$('#npModal').value,
    kemasanPorsi: kemasan || null,
    tiers,
  };
  const btn = $('#btnSaveProd');
  savingProduk = true;
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    const r = wasEdit
      ? await j('/api/products/' + editId, body, 'PUT')
      : await j('/api/products', body, 'POST');
    if (r.ok) {
      toast(wasEdit
        ? 'produk "' + r.data.nama + '" diperbarui'
        : 'produk "' + r.data.nama + '" ditambahkan (#id ' + r.data.id + ', ' + r.data.stok + ' ' + r.data.satuan + ')', 'ok');
      resetProdukForm();
      tutupProdukForm(false);
      products = [];
      await loadStok();
      if (wasEdit) {
        const editBtn = document.querySelector('#stok [data-edit="' + r.data.id + '"]');
        if (editBtn) editBtn.focus();
        else $('#stokFilter')?.focus();
      } else {
        $('#btnAddProd')?.focus();
      }
    } else {
      const serverMsg = r.data?.error || (wasEdit ? 'edit produk ditolak' : 'tambah produk ditolak');
      const errs = [];
      if (/sudah ada/i.test(serverMsg)) errs.push({ id: 'npNama', server: true, msg: 'Nama produk sudah terdaftar — gunakan nama lain.' });
      if (/kategoriDasar/i.test(serverMsg)) errs.push({ id: 'npKat', server: true, msg: 'Kategori tidak valid.' });
      if (/hargaDasar/i.test(serverMsg)) errs.push({ id: 'npHarga', server: true, msg: 'Harga jual dasar tidak valid.' });
      if (/hargaModal/i.test(serverMsg)) errs.push({ id: 'npModal', server: true, msg: 'Harga modal tidak valid.' });
      if (/stok/i.test(serverMsg)) errs.push({ id: 'npStok', server: true, msg: 'Stok tidak valid.' });
      if (/tier/i.test(serverMsg)) errs.push({ msg: 'Tier tidak valid: ' + serverMsg });
      if (!errs.length) errs.push({ msg: 'Server menolak: ' + serverMsg });
      tampilkanErrorProduk(errs);
      toast('gagal: ' + serverMsg, 'err');
    }
  } catch (e) {
    toast('gagal: ' + (e.message || e), 'err');
  } finally {
    savingProduk = false;
    btn.disabled = false;
    btn.textContent = editingProdukId != null ? 'Simpan perubahan' : 'Simpan produk';
  }
}
