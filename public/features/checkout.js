'use strict';

async function saveOrder() {
  if (savingOrder) return;
  clearKasirErrors();
  const custRes = bacaPelanggan($('#promoConsent').checked || $('#payType').value!=='lunas');
  if (custRes.errors.length) { tampilkanKasirErrors(custRes.errors); return; }
  const rows = $$('#items .orderrow');
  if (!rows.length) { toast('tambahkan minimal 1 item', 'err'); $('#kasirSearch')?.focus(); return; }
  const items = [];
  for (const row of rows) {
    const p = products.find(x => x.id == row.dataset.pid);
    const qEl = row.querySelector('.q');
    const qty = Number(qEl.value);
    row.removeAttribute('aria-invalid');
    if (!p || p.aktif === false) {
      row.setAttribute('aria-invalid', 'true');
      toast('produk tidak aktif atau tidak ditemukan — hapus baris lalu pilih ulang', 'err');
      qEl.focus();
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      row.setAttribute('aria-invalid', 'true');
      toast('qty ' + p.nama + ' harus bilangan bulat ≥ 1', 'err');
      qEl.focus(); qEl.select?.();
      return;
    }
    const unit = unitOf(p, row.querySelector('.u')?.value);
    const baseQty = qty * (unit ? unit.faktor : 1);
    if (baseQty > (p.sellable??p.stok)) {
      checkoutBox.close();
      row.setAttribute('aria-invalid', 'true');
      toast('stok ' + p.nama + ' tinggal ' + (p.sellable??p.stok) + ' ' + (p.satuan || 'sat') +
        (unit ? ' (diminta ' + baseQty + ' ' + (p.satuan || 'sat') + ')' : ''), 'err');
      qEl.focus(); qEl.select?.();
      return;
    }
    items.push({ productId: p.id, qty, ...(unit ? { unitId: unit.id } : {}) });
  }
  const diskonRaw = $('#diskon').value.trim();
  const diskon = diskonRaw === '' ? 0 : Number(diskonRaw);
  if (!Number.isInteger(diskon) || diskon < 0) {
    toast('diskon harus bilangan bulat ≥ 0', 'err');
    $('#diskon').focus();
    return;
  }
  const metodeBayar = $('#metodeBayar').value;
  const jenisBayar=$('#payType').value;
  const uangDibayar = jenisBayar==='utang'?0:parseUang($('#uangDibayar')?.value);
  if(paymentIssue()) return toast(paymentIssue(),'err');
  if (uangDibayar != null && (!Number.isInteger(uangDibayar) || uangDibayar < 0)) {
    toast('uang diterima harus bilangan bulat ≥ 0', 'err');
    $('#uangDibayar').focus();
    return;
  }
  const ongkirRaw = $('#ongkir').value.trim();
  const ongkir = ongkirRaw === '' ? 0 : Number(ongkirRaw);
  if (!Number.isInteger(ongkir) || ongkir < 0) {
    toast('ongkir harus bilangan bulat ≥ 0', 'err');
    $('#ongkir').focus();
    return;
  }
  const btn = $('#go');
  savingOrder = true;
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    btn.dataset.requestId ||= Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    const r = await j('/api/orders', {
      waDraft:waCartRef(),source:$('#saleSource').value, requestId:btn.dataset.requestId,
      customer: custRes.customer,
      jenisBayar, expectedTotal:currentTotal, promo:$('#promoConsent').checked,
      items,
      orderType: $('#otype').value,
      channel: 'kasir',
      ongkir,
      diskon,
      metodeBayar,
      uangDibayar,
    }, 'POST');
    if (r.ok) {
      $('#saleSource').value='Toko'
      setWaDraft(null)
      delete btn.dataset.requestId
      const order = r.data;
      // semua field kembali default, lalu struk order ini ditampilkan
      stopReceiptPolling();
      receiptCurrentOrderId = null;
      $('#checkout').close();
      $('#payType').value='lunas';
      $('#promoConsent').checked=false;
      $('#items').innerHTML = '';
      $('#custNama').value = '';
      $('#custNo').value = '';
      $('#otype').value = 'retail';
      $('#ongkir').value = '0';
      $('#diskon').value = '0';
      $('#metodeBayar').value = 'tunai';
      $('#uangDibayar').value = '';
      $('#kasirpay').hidden = false;
      $('#quickpay').hidden = false;
      $('#kasirSearch').value = '';
      if ($('#kasirKat')) $('#kasirKat').value = '';
      if ($('#kasirSort')) $('#kasirSort').value = 'nama';
      kasirPage = 1;
      clearKasirErrors();
      updateItemsUI();
      // grid produk ditutup sampai kasir menekan "Order baru"
      $('#kasirProductList')?.closest('fieldset')?.classList.add('closed');
      $('#btnNewOrder').hidden = false;
      $('#seksi-kasir').classList.remove('cartOnly');
      updateKasirTotals();
      products = [];
      await muatKatalogKasir().catch(() => renderKasirProducts());
      renderReceipt(order);
    } else {
      checkoutBox.close();
      const serverMsg = r.data?.error || 'order ditolak';
      if(serverMsg.startsWith('Pembayaran sudah tersimpan sebagai transaksi #')){
        alert(serverMsg+' Keranjang akan dimuat ulang.')
        location.reload()
        return
      }
      if (/nama pelanggan/i.test(serverMsg)) setKasirFieldError('custNama', serverMsg);
      else if (/kontak|nomor wa|noWa/i.test(serverMsg)) setKasirFieldError('custNo', serverMsg);
      toast('gagal: ' + serverMsg, 'err');
      if (/stok|nonaktif|produk/i.test(serverMsg)) {
        products = [];
        await muatKatalogKasir().catch(() => renderKasirProducts());
        $$('#items .orderrow').forEach(updateRow);
        updateItemsUI();
      }
    }
  } catch (e) {
    checkoutBox.close();
    toast('gagal: ' + (e.message || e), 'err');
  } finally {
    savingOrder = false;
    btn.textContent = 'Simpan order'; updateKasirTotals();
  }
}
