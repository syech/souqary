'use strict';

/* FASE 19 — Piutang: daftar utang aktif + form catat piutang. */
async function loadPiutang() {
  if (!isOwner()) return;
  const r = await j('/api/piutang?history=1&status='+$('#debtState').value);
  const el = $('#piutangList');
  if (!Array.isArray(r.data)) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load piutang') + '</div>'; return; }
  const daftar = r.data;
  let t = '<table><caption class="sr-only">Piutang aktif</caption><thead><tr><th class="label" scope="col">Debitur</th><th class="label num" scope="col">Total</th><th class="label num" scope="col">Sisa</th><th class="label" scope="col">Catatan</th></tr></thead><tbody>';
  if (!daftar.length) t += '<tr><td colspan="4"><div class="empty">tidak ada piutang aktif</div></td></tr>';
  daftar.forEach(p => {
    t += '<tr><td>#' + p.id + ' ' + esc(p.nama) + (p.orderId ? ' (order #' + p.orderId + ')' : '') + '</td><td class="num">' + money(p.total) + '</td><td class="num"><strong>' + money(p.jumlah) + '</strong></td><td>' + esc(p.catatan || '—') + ' <button class="sm ghost" data-history="'+p.id+'">Riwayat</button></td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel piutang', t);
  el.querySelectorAll('[data-history]').forEach(b=>b.onclick=()=>debtReceipt(daftar.find(p=>p.id===Number(b.dataset.history))));
}

/* FASE 19 — Pelunasan: pilih piutang aktif + jumlah bayar. */
async function loadPelunasan() {
  if (!isOwner()) return;
  const r = await j('/api/piutang?status=aktif');
  const daftar = Array.isArray(r.data) ? r.data : [];
  let opts = '<option value="">— pilih piutang —</option>';
  daftar.forEach(p => { opts += '<option value="' + p.id + '">' + esc(p.nama) + ' #'+p.id+(p.orderId?' · Order #'+p.orderId:'')+' (sisa ' + money(p.jumlah) + ')</option>'; });
  $('#pelunasanPiutang').innerHTML = opts;
}
