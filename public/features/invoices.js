'use strict';

/* FASE 19 — Transaksi & Invoice: daftar order selesai + tombol terbit invoice per order. */
async function loadTransaksi() {
  if (!isOwner()) return;
  const r = await j('/api/transaksi?limit=50');
  const el = $('#transaksiList');
  if (!Array.isArray(r.data)) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load transaksi') + '</div>'; return; }
  const daftar = r.data;
  let t = '<table><caption class="sr-only">Transaksi (order selesai) &amp; invoice</caption><thead><tr><th class="label" scope="col">Order</th><th class="label" scope="col">Pelanggan</th><th class="label" scope="col">Channel</th><th class="label num" scope="col">Total</th><th class="label" scope="col">Invoice</th></tr></thead><tbody>';
  if (!daftar.length) t += '<tr><td colspan="5"><div class="empty">belum ada transaksi</div></td></tr>';
  daftar.forEach(o => {
    const inv = o.invoice ? esc(o.invoice.nomor) : '<button class="ghost" data-inv="' + o.id + '">Terbit</button>';
    t += '<tr><td>#' + o.id + '</td><td>' + esc(o.customer?.nama || 'Umum') + '</td><td>' + esc(o.channel) + '</td><td class="num"><strong>' + money(o.total) + '</strong></td><td>' + inv + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel transaksi &amp; invoice', t);
  el.querySelectorAll('[data-inv]').forEach(b => {
    b.onclick = async () => {
      const rr = await j('/api/transaksi/' + b.dataset.inv + '/invoice', {}, 'POST');
      if (rr.status === 201) { toast('invoice ' + rr.data.nomor + ' terbit (order #' + b.dataset.inv + ')', 'ok'); loadTransaksi(); }
      else toast(rr.data?.error || 'gagal terbit invoice', 'err');
    };
  });
}
