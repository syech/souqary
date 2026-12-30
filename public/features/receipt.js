'use strict';

/* ---- struk pembelian: cetak & kirim WA pelanggan ---- */
let receiptPollTimer = null;
let receiptCurrentOrderId = null;
let receiptWaBusy = false;

function stopReceiptPolling() {
  if (receiptPollTimer) { clearTimeout(receiptPollTimer); receiptPollTimer = null; }
}

async function refreshPrinterConfig() {
  try {
    const r = await j('/api/printer');
    if (r.ok) printerCfg = r.data;
  } catch (e) { /* printer opsional */ }
  return printerCfg;
}

async function printThermalOrder(orderId, btn) {
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Mencetak.'; }
  try {
    const r = await j('/api/orders/' + orderId + '/print', {}, 'POST');
    if (!r.ok) throw new Error(r.data?.error || 'gagal mencetak');
    toast('struk #' + orderId + ' dicetak', 'ok');
    return true;
  } catch (e) {
    toast('gagal cetak: ' + (e.message || e), 'err');
    return false;
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = old || 'Cetak struk'; }
  }
}

function receiptRupiahClient(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(v);
}

function receiptDateClient(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
}

function buildReceiptTextClient(order, history=false) {
  const items = order.items || [];
  const subtotal = items.reduce((s, it) => s + (it.hargaTransaksi != null ? it.hargaTransaksi : (it.hargaSatuan || 0) * (it.qty || 0)), 0);
  const total = order.total != null ? order.total : subtotal;
  const diskon = Number.isInteger(order.diskon) ? order.diskon : 0;
  const ongkir = Math.max(0, total - subtotal + diskon);
  const cust = order.customer;
  const lines = [];
  lines.push(window.desktopShop||'SOUQARY');
  lines.push('Struk Pembelian #' + order.id);
  lines.push('Tanggal: ' + receiptDateClient(order.tanggal));
  if (!history && staff?.username) lines.push('Kasir: ' + staff.username);
  lines.push('');
  lines.push('Pelanggan: ' + (cust?.nama || 'Pelanggan umum'));
  if (cust?.noWa) lines.push('Kontak: ' + cust.noWa);
  lines.push('');
  lines.push('Item:');
  items.forEach((it, i) => {
    const nama = it.product?.nama || ('Produk #' + (it.productId ?? '?'));
    const qty = it.qty ?? 0;
    const unit = it.hargaSatuan ?? 0;
    const line = it.hargaTransaksi != null ? it.hargaTransaksi : unit * qty;
    lines.push((i + 1) + '. ' + nama);
    const unitText = labelUnitQtyClient(qty, it.satuanLabel, it.satuanFaktor, it.product?.satuan);
    if (unitText) {
      const unitQty = qty / it.satuanFaktor;
      lines.push('   ' + unitText + ' x ' + receiptRupiahClient(Math.round(line / unitQty)) + ' = ' + receiptRupiahClient(line));
    } else {
      lines.push('   ' + qty + ' x ' + receiptRupiahClient(unit) + ' = ' + receiptRupiahClient(line));
    }
  });
  lines.push('');
  lines.push('Subtotal: ' + receiptRupiahClient(subtotal));
  if (diskon > 0) lines.push('Diskon: ' + receiptRupiahClient(diskon));
  lines.push('Ongkir: ' + receiptRupiahClient(ongkir));
  lines.push('Total: ' + receiptRupiahClient(total));
  if (order.metodeBayar && (order.uangDibayar!==0 || total===0)) lines.push('Metode: ' + order.metodeBayar);
  if (order.status==='completed') lines.push('Status: '+paymentLabel(order));
  if (order.uangDibayar != null) {
    const kurang = order.uangDibayar - total;
    lines.push((kurang<0 && order.uangDibayar?'DP diterima: ':'Diterima: ') + receiptRupiahClient(order.uangDibayar));
    if(kurang<0||order.metodeBayar==='tunai') lines.push((kurang<0?(order.debt?'Sisa saat transaksi: ':'Sisa tagihan: '):'Kembalian: ') + receiptRupiahClient(Math.abs(kurang)));
  }
  if (order.orderType) lines.push('Tipe: ' + (order.orderType==='retail'?'Eceran':'Grosir'));
  lines.push('');
  if (!history) lines.push('Terima kasih — semoga berkah.');
  return lines.join('\n');
}

function receiptWaLinkClient(noWa, text) {
  const n = normalizeNoWaClient(noWa);
  if (!n) return null;
  return 'https://wa.me/62' + n.slice(1) + '?text=' + encodeURIComponent(text);
}

function paymentLabel(order){
  if(order.uangDibayar!=null && order.uangDibayar<order.total)return order.uangDibayar===0?'Utang tanpa DP':'Dibayar sebagian (DP)';
  return 'Lunas';
}
function renderReceipt(order) {
  const wrap = $('#receiptWrap');
  if (!wrap) return;
  stopReceiptPolling();
  receiptCurrentOrderId = order.id;
  const items = order.items || [];
  const subtotal = items.reduce((s, it) => s + (it.hargaTransaksi ?? (it.hargaSatuan || 0) * (it.qty || 0)), 0);
  const diskon = Number.isInteger(order.diskon) ? order.diskon : 0;
  const ongkir = Math.max(0, (order.total || 0) - subtotal + diskon);
  const cust = order.customer;
  const hasWa = !!(cust?.noWa && normalizeNoWaClient(cust.noWa));
  const waText = buildReceiptTextClient(order);
  const waHref = hasWa ? receiptWaLinkClient(cust.noWa, waText) : null;
  const tgl = order.tanggal
    ? new Date(order.tanggal).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : '-';
  let rows = '';
  items.forEach(it => {
    const nama = it.product?.nama || ('produk #' + it.productId);
    const unitText = labelUnitQtyClient(it.qty, it.satuanLabel, it.satuanFaktor, it.product?.satuan);
    let qtyLabel;
    if (unitText) {
      const unitQty = it.qty / it.satuanFaktor;
      qtyLabel = unitText + ' x ' + money(Math.round(it.hargaTransaksi / unitQty));
    } else {
      qtyLabel = it.qty + ' x ' + money(it.hargaSatuan);
    }
    rows += '<tr><td><span class="ri-name">' + esc(nama) + '</span>' +
      '<small class="ri-detail">' + esc(qtyLabel) + '</small></td>' +
      '<td class="num">' + money(it.hargaTransaksi) + '</td></tr>';
  });
  const tunai = order.uangDibayar != null;
  const kurang = tunai && order.uangDibayar < order.total;
  const thermalReady = !!(printerCfg && printerCfg.configured);
  wrap.innerHTML = '<div class="card receipt" role="dialog" aria-modal="true" aria-label="Struk pembelian">' +
    '<div class="receipt-actions noprint">' +
      '<h3 id="receiptTitle">Struk #' + order.id + '</h3><span class="spacer"></span>' +
      '<button class="sm" type="button" id="btnPrintReceipt" title="' + (thermalReady ? 'Cetak ke printer thermal' : 'Cetak lewat dialog browser') + '">' + (thermalReady ? 'Cetak thermal' : 'Cetak / PDF') + '</button>' +
      '<button class="sm" type="button" id="btnSendWa"' + (hasWa ? '' : ' disabled') + ' aria-describedby="receiptWaStatus">Kirim ke WA</button>' +
      '<button class="sm ghost" type="button" id="btnCloseReceipt">Tutup</button>' +
      '<div class="receipt-wa-row">' +
        '<p class="receipt-wa" id="receiptWaStatus" role="status" aria-live="polite"></p>' +
        '<a class="receipt-manual" id="receiptManualWa" target="_blank" rel="noopener" hidden>Buka WhatsApp manual</a>' +
      '</div>' +
    '</div>' +
    '<div class="receipt-body" tabindex="0">' +
      '<div class="receipt-paper">' +
        '<div class="receipt-head"><div class="receipt-brand">'+(window.desktopLogo?'<img width="38" height="38" alt="" src="'+esc(window.desktopLogo)+'"><br>':'')+esc(window.desktopShop||'Souqary')+'</div>' +
          '<div class="receipt-sub">Struk Pembelian</div><strong class="receiptState '+(kurang?'due':'')+'">'+paymentLabel(order)+'</strong></div>' +
        '<div class="receipt-meta">' +
          '<div><span>No. order</span><b>#' + order.id + '</b></div>' +
          '<div><span>Tanggal</span><b>' + esc(tgl) + '</b></div>' +
          '<div><span>Kasir</span><b>' + esc(staff?.username || '-') + '</b></div>' +
          '<div><span>Pelanggan</span><b id="receiptCustomer">' + esc(cust?.nama || 'Pelanggan umum') + '</b></div>' +
          (cust?.noWa ? '<div><span>Kontak</span><b>' + esc(cust.noWa) + '</b></div>' : '') +
          '<div><span>Tipe</span><b>' + esc(order.orderType || '-') + '</b></div>' +
        '</div>' +
        '<table class="receipt-items"><caption class="sr-only">Item pada struk pembelian</caption>' +
          '<thead><tr><th scope="col">Item</th><th scope="col" class="num">Total</th></tr></thead>' +
          '<tbody>' + rows + '</tbody></table>' +
        '<div class="receipt-totals">' +
          '<div><span>Subtotal</span><b>' + money(subtotal) + '</b></div>' +
          (diskon > 0 ? '<div><span>Diskon</span><b>- ' + money(diskon) + '</b></div>' : '') +
          '<div><span>Ongkir</span><b>' + money(ongkir) + '</b></div>' +
          '<div class="receipt-grand"><span>Total</span><b>' + money(order.total) + '</b></div>' +
          (order.metodeBayar && !(kurang && !order.uangDibayar) ? '<div><span>Metode</span><b>' + esc(order.metodeBayar) + '</b></div>' : '') +
          (tunai
            ? '<div><span>'+(kurang && order.uangDibayar?'DP diterima':'Diterima')+'</span><b>' + money(order.uangDibayar) + '</b></div>' +
              (kurang
                ? '<div class="receipt-kurang"><span>Sisa tagihan</span><b>' + money(order.total - order.uangDibayar) + '</b></div>'
                : order.metodeBayar==='tunai'?'<div><span>Kembalian</span><b>' + money(order.uangDibayar - order.total) + '</b></div>':'')
            : '<div><span>Diterima</span><b>'+money(order.total)+'</b></div>') +
        '</div>' +
        '<p class="receipt-thanks">Terima kasih - semoga berkah.</p>' +
      '</div>' +
    '</div>' +
  '</div>';
  wrap.hidden = false;

  const statusEl = $('#receiptWaStatus');
  const sendBtn = $('#btnSendWa');
  const manualEl = $('#receiptManualWa');
  if (manualEl) {
    if (waHref) manualEl.href = waHref; else manualEl.hidden = true;
  }
  function setWaState(state, msg) {
    if (statusEl) statusEl.textContent = msg;
    if (!sendBtn) return;
    if (state === 'idle') { sendBtn.disabled = false; sendBtn.textContent = 'Kirim ke WA'; if (manualEl) manualEl.hidden = !waHref; }
    else if (state === 'sending') { sendBtn.disabled = true; sendBtn.textContent = 'Mengirim.'; if (manualEl) manualEl.hidden = !waHref; }
    else if (state === 'pending') { sendBtn.disabled = true; sendBtn.textContent = 'Dalam antrean WA'; if (manualEl) manualEl.hidden = !waHref; }
    else if (state === 'sent') { sendBtn.disabled = true; sendBtn.textContent = 'Terkirim ke WA'; if (manualEl) manualEl.hidden = true; }
    else if (state === 'failed') { sendBtn.disabled = false; sendBtn.textContent = 'Coba kirim lagi'; if (manualEl) manualEl.hidden = !waHref; }
    else { sendBtn.disabled = true; sendBtn.textContent = 'Kirim ke WA'; if (manualEl) manualEl.hidden = true; }
  }
  function applyWaStatus(d) {
    if (!d) return;
    if (d.status === 'sent') {
      const jam = d.terkirimAt
        ? new Date(d.terkirimAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
        : '';
      setWaState('sent', 'Struk terkirim ke WhatsApp ' + (d.noWa || cust.noWa) + (jam ? ' pukul ' + jam : '') + '.');
    } else if (d.status === 'failed') {
      setWaState('failed', 'Gagal mengirim ke WA' + (d.error ? ': ' + d.error : '') + '. Coba lagi atau kirim manual.');
    } else if (d.status === 'pending') {
      setWaState('pending', 'Struk dalam antrean kirim ke WA ' + (d.noWa || cust.noWa) + ' - menunggu bot WA.');
    }
  }
  function pollWaStatus(attempt) {
    stopReceiptPolling();
    if (receiptCurrentOrderId !== order.id || wrap.hidden) return;
    if (attempt >= 20) {
      setWaState('pending', 'Masih dalam antrean - bot WA akan mengirim otomatis saat tersambung. Bisa juga kirim manual.');
      return;
    }
    receiptPollTimer = setTimeout(async () => {
      receiptPollTimer = null;
      if (receiptCurrentOrderId !== order.id || wrap.hidden) return;
      try {
        const r = await j('/api/orders/' + order.id + '/wa-status');
        if (r.ok && r.data?.status) {
          applyWaStatus(r.data);
          if (r.data.status === 'pending') { pollWaStatus(attempt + 1); return; }
          if (r.data.status === 'sent') toast('struk #' + order.id + ' terkirim ke WA ' + (r.data.noWa || cust.noWa), 'ok');
          if (r.data.status === 'failed') toast('gagal kirim struk #' + order.id + ' ke WA', 'err');
          return;
        }
      } catch (e) { /* coba lagi di poll berikutnya */ }
      pollWaStatus(attempt + 1);
    }, 1500);
  }

  if (!hasWa) {
    setWaState('disabled', cust
      ? 'Pelanggan belum punya nomor WA - struk bisa dicetak, atau isi kontak pelanggan saat order untuk kirim WA.'
      : 'Order tanpa pelanggan - struk bisa dicetak. Isi nama + kontak pelanggan saat order untuk kirim WA.');
  } else {
    setWaState('idle', 'Struk otomatis diantrekan ke WhatsApp ' + cust.noWa + ' - menunggu bot WA.');
    pollWaStatus(0);
  }

  if (sendBtn) {
    sendBtn.onclick = async () => {
      if (receiptWaBusy || !hasWa) return;
      stopReceiptPolling();
      receiptWaBusy = true;
      setWaState('sending', 'Mengirim struk ke WA ' + cust.noWa + '.');
      try {
        const r = await j('/api/orders/' + order.id + '/kirim-wa', {}, 'POST');
        if (!r.ok) {
          const msg = r.data?.error || 'gagal mengirim struk';
          setWaState('failed', 'Gagal mengirim ke WA: ' + msg + '.');
          toast('gagal kirim struk: ' + msg, 'err');
          return;
        }
        applyWaStatus(r.data);
        if (r.data?.status === 'pending') pollWaStatus(0);
      } catch (e) {
        setWaState('failed', 'Gagal mengirim ke WA: ' + (e.message || e) + '.');
        toast('gagal kirim struk: ' + (e.message || e), 'err');
      } finally {
        receiptWaBusy = false;
      }
    };
  }

  $('#btnPrintReceipt').onclick = () => {
    if (thermalReady) return printThermalOrder(order.id, $('#btnPrintReceipt'));
    window.print();
  };
  const closeReceipt = () => {
    stopReceiptPolling();
    receiptCurrentOrderId = null;
    wrap.hidden = true;
    // tutup struk = siap order berikutnya: buka lagi grid produk
    $('#kasirProductList')?.closest('fieldset')?.classList.remove('closed');
    const newOrderBtn = $('#btnNewOrder');
    if (newOrderBtn) newOrderBtn.hidden = true;
    $('#kasirSearch')?.focus();
  };
  $('#btnCloseReceipt').onclick = closeReceipt;
  wrap.onclick = e => { if (e.target === wrap) closeReceipt(); };
  wrap.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); closeReceipt(); } };
  wrap.focus({ preventScroll: true });
}
