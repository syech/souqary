'use strict';

/* FASE 19 — Pemasukan & Pengeluaran: dua route, satu seksi Kas (GET /api/ledger?tipe=). */
let kasTipe = 'income';
async function loadKas(tipe) {
  if (!isOwner()) return;
  kasTipe = ['income', 'expense'].includes(tipe) ? tipe : kasTipe;
  const nama = kasTipe === 'income' ? 'Pemasukan' : 'Pengeluaran';
  $('#kasTitle').textContent = nama;
  const n = Number($('#kasPer').value) || 30;
  const sejak = new Date(Date.now() - (n - 1) * 86400000);
  sejak.setHours(0, 0, 0, 0);
  const r = await j('/api/ledger?tipe=' + kasTipe + '&since=' + encodeURIComponent(sejak.toISOString()) + '&limit=200');
  const el = $('#kasList');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load kas') + '</div>'; return; }
  const d = r.data;
  const total = kasTipe === 'income' ? d.totalMasuk : d.totalKeluar;
  $('#kasTotal').innerHTML =
    '<div class="kpis"><div class="kpi accent"><span class="label">Total ' + nama + ' · '+n+' hari</span><div class="value">' + money(total) +
    '</div><div class="note">' + d.entries.length + ' entri terbaru ditampilkan</div></div>' +
    '<div class="kpi"><span class="label">Arus bersih</span><div class="value">' + money(d.saldo) +
    '</div><div class="note">masuk − keluar selama periode</div></div></div>';
  if(kasTipe==='expense')$('#kasTotal').append(vBtn('+ Catat pengeluaran',()=>vSpend('expense'),true));
  let t = '<table><caption class="sr-only">Entri ' + nama.toLowerCase() + ' ledger</caption><thead><tr><th class="label" scope="col">Tanggal</th><th class="label" scope="col">Catatan</th><th class="label num" scope="col">Jumlah</th></tr></thead><tbody>';
  if (!d.entries.length) t += '<tr><td colspan="3"><div class="empty">belum ada entri ' + nama.toLowerCase() + '</div></td></tr>';
  d.entries.forEach(e => {
    t += '<tr><td>' + esc(new Date(e.tanggal).toLocaleString('id-ID')) + '</td><td>' + esc(e.catatan || '—') + '</td><td class="num">' + money(e.jumlah) + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel entri ' + nama.toLowerCase(), t);
  el.querySelectorAll('tbody tr').forEach((row,i)=>{
    const entry=d.entries[i];if(!entry)return;
    row.tabIndex=0;row.style.cursor='pointer';
    row.onclick=()=>vLedgerDetail(entry).catch(vError);
    row.onkeydown=e=>{if(e.key==='Enter')row.click()};
  });
}

/* FASE 19 — Transfer Rekening: saldo per rekening + form transfer (owner only). */
async function loadRekening() {
  if (!isOwner()) return;
  const r = await j('/api/rekening');
  const el = $('#rekeningList');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load rekening') + '</div>'; return; }
  const daftar = r.data.rekening;
  let t = '<table><caption class="sr-only">Rekening & saldo</caption><thead><tr><th class="label" scope="col">Rekening</th><th class="label num" scope="col">Saldo mula</th><th class="label num" scope="col">Saldo</th><th class="label" scope="col">Status</th></tr></thead><tbody>';
  if (!daftar.length) t += '<tr><td colspan="4"><div class="empty">belum ada rekening</div></td></tr>';
  daftar.forEach(x => {
    t += '<tr><td>' + esc(x.nama) + '</td><td class="num">' + money(x.saldoMula) + '</td><td class="num"><strong>' + money(x.saldo) + '</strong></td><td>' + (x.aktif ? 'aktif' : 'nonaktif') + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel rekening', t);
  const opts = daftar.map(x => '<option value="' + x.id + '">' + esc(x.nama) + ' — ' + money(x.saldo) + '</option>').join('');
  $('#rekeningDari').innerHTML = opts;
  $('#rekeningKe').innerHTML = opts;
  if (daftar.length > 1) $('#rekeningKe').selectedIndex = 1;
}

/* FASE 19 — Retur Penjualan: daftar order + tombol Retur (reuse POST /api/orders/:id/cancel —
   atomik: order cancelled, stok balik +N, ledger expense, audit). */
async function loadRetur() {
  if (!isOwner()) return;
  const r = await j('/api/orders?limit=50');
  const el = $('#returList');
  if (!Array.isArray(r.data)) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load order') + '</div>'; return; }
  let t = '<table><caption class="sr-only">Order untuk retur</caption><thead><tr><th class="label" scope="col">Order</th><th class="label" scope="col">Pelanggan</th><th class="label" scope="col">Channel</th><th class="label num" scope="col">Total</th><th class="label" scope="col">Status</th><th class="label" scope="col"></th></tr></thead><tbody>';
  r.data.forEach(o => {
    const statusLabel = o.status === 'cancelled' ? '<span class="muted">sudah dibatalkan</span>' : 'completed';
    const btn = o.status === 'completed'
      ? '<button class="ghost" data-retur="' + o.id + '">Retur</button>'
      : '';
    t += '<tr><td>#' + o.id + '</td><td>' + esc((o.customer && o.customer.nama) || '—') + '</td><td>' + esc(o.channel || '—') + '</td><td class="num">' + money(o.total) + '</td><td>' + statusLabel + '</td><td>' + btn + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel order untuk retur', t);
  el.querySelectorAll('[data-retur]').forEach(b => {
    b.onclick = async () => {
      const alasan = prompt('Alasan retur order #' + b.dataset.retur + ':');
      if (alasan === null) return;
      if (!alasan.trim()) return toast('Isi alasan pembatalan terlebih dahulu.');
      const rr = await j('/api/orders/' + b.dataset.retur + '/cancel', { alasan: alasan || '' }, 'POST');
      if (rr.ok) { toast('order #' + b.dataset.retur + ' dibatalkan — stok balik + ledger tercatat', 'ok'); loadRetur(); }
      else toast(rr.data?.error || 'gagal batalkan order', 'err');
    };
  });
}

/* FASE 19 — Retur Pembelian: balik stok supplier (atomik: stok -qty + ledger income + audit). */
async function loadReturPembelian() {
  if (!isOwner()) return;
  await ensureProducts();
  const opts = products.map(p => '<option value="' + p.id + '"' + (p.aktif === false ? ' disabled' : '') + '>' + esc(p.nama) + ' (stok ' + p.stok + ')</option>').join('');
  $('#returPembelianProduk').innerHTML = opts || '<option value="">tidak ada produk</option>';
}

/* FASE 19 — Pendanaan: suntik dana owner (1 entri income + audit). */
async function loadPendanaan() {
  if (!isOwner()) return;
  const r = await j('/api/rekening');
  const daftar = Array.isArray(r.data?.rekening) ? r.data.rekening : [];
  let opts = '<option value="">default (Kas)</option>';
  daftar.forEach(x => { opts += '<option value="' + x.id + '">' + esc(x.nama) + ' — ' + money(x.saldo) + '</option>'; });
  $('#pendanaanRekening').innerHTML = opts;
}
