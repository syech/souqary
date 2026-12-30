'use strict';

async function loadOutreach() {
  const s = $('#ost').value;
  const r = await j('/api/outreach?status=' + s);
  const el = $('#outreach');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load outreach') + '</div>'; return; }
  const q = r.data.kuota;
  $('#outkuota').innerHTML = '<div class="kpi" style="margin-bottom:12px;padding:10px 16px;border:1px solid var(--tan)">' +
    '<span class="label">Kuota WA harian</span> <b style="font-weight:500;margin-left:8px">' + q.terpakai + '/' + q.cap + '</b> ' +
    '<span class="note" style="display:inline;margin-left:8px">' + (q.penuh ? 'PENUH — approve ditolak' : 'sisa ' + q.sisa) + '</span></div>';
  let h = '<table><caption class="sr-only">Antrean draft WA</caption><thead><tr><th class="label" scope="col">#</th><th class="label" scope="col">Customer</th><th class="label" scope="col">Produk</th><th class="label" scope="col">Alasan</th><th class="label" scope="col">Draft (bisa edit)</th><th class="label" scope="col">Aksi</th></tr></thead><tbody>';
  if (!r.data.items.length) h += '<tr><td colspan="6"><div class="empty">antrean kosong untuk status ini</div></td></tr>';
  r.data.items.forEach(it => {
    h += '<tr><td>' + it.id + '</td>' +
      '<td>' + esc(it.label || it.customer?.nama || '—') + '<br><small>' + esc(it.customer?.noWa || it.prospect?.no_hp || '') + '</small></td>' +
      '<td>' + esc(it.produk) + '</td><td><small>' + esc(it.alasan || '') + '</small></td>' +
      '<td class="draftcell"><textarea class="outpesan" data-id="' + it.id + '" aria-label="Draft WA untuk ' + esc(it.label || it.customer?.nama || 'pelanggan') + '">' + esc(it.pesan) + '</textarea></td>' +
      '<td class="actions">' + (it.status === 'pending'
        ? '<button class="sm ghost" data-act="edit" data-id="' + it.id + '">Simpan</button> <button class="sm" data-act="approve" data-id="' + it.id + '">Approve</button> <button class="sm ghost" data-act="reject" data-id="' + it.id + '">Tolak</button>'
        : '<span class="badge ' + esc(it.status) + '">' + esc(it.status) + '</span>' + (it.status === 'sent' && it.terkirimAt ? '<br><small>' + new Date(it.terkirimAt).toLocaleDateString('id-ID') + '</small>' : '')) +
      '</td></tr>';
  });
  el.innerHTML = tblWrap('Tabel antrean draft WA', h + '</tbody></table>');
  el.querySelectorAll('button[data-act]').forEach(b => b.onclick = () => outAct(b.dataset.act, +b.dataset.id));
}

async function outAct(act, id) {
  const ta = document.querySelector('textarea.outpesan[data-id="' + id + '"]');
  if (act === 'edit') {
    const r = await j('/api/outreach/' + id + '/edit', { pesan: ta.value }, 'POST');
    toast(r.ok ? 'draft #' + id + ' tersimpan' : 'gagal: ' + (r.data?.error || 'simpan ditolak'), r.ok ? 'ok' : 'err');
    return;
  }
  const r = await j('/api/outreach/' + id + '/' + act, {}, 'POST');
  toast(r.ok ? (act === 'approve' ? 'draft #' + id + ' di-approve — bot WA akan kirim' : 'draft #' + id + ' ditolak') : 'gagal: ' + (r.data?.error || act + ' ditolak'), r.ok ? 'ok' : 'err');
  loadOutreach();
}
