'use strict';

/* ============================================================
   INSTAGRAM — konten harian + inbox DM/komentar
   ============================================================ */
async function loadIg() {
  const s = $('#igst').value;
  const [rc, ri] = await Promise.all([j('/api/ig/content?status=' + s), j('/api/ig/inbox?status=' + s)]);
  $('#igkuota').innerHTML = rc.ok
    ? '<div class="kpi" style="margin-bottom:12px;padding:10px 16px;border:1px solid var(--tan)"><span class="label">Kuota IG harian</span> <b style="font-weight:500;margin-left:8px">' + rc.data.kuota.terpakai + '/' + rc.data.kuota.cap + '</b> <span class="note" style="display:inline;margin-left:8px">' + (rc.data.kuota.penuh ? 'PENUH — approve ditolak' : 'sisa ' + rc.data.kuota.sisa) + '</span></div>'
    : '<div class="empty">' + esc(rc.data?.error || 'gagal load konten IG') + '</div>';

  let hc = '<table><caption class="sr-only">Draft konten Instagram</caption><thead><tr><th class="label" scope="col">#</th><th class="label" scope="col">Jenis</th><th class="label" scope="col">Topik</th><th class="label" scope="col">Draft (bisa edit)</th><th class="label" scope="col">Aksi</th></tr></thead><tbody>';
  if (!rc.data?.items?.length) hc += '<tr><td colspan="5"><div class="empty">tidak ada draft konten untuk status ini</div></td></tr>';
  rc.data?.items?.forEach(it => {
    hc += '<tr><td>' + it.id + '</td><td>' + esc(it.jenis) + '</td><td><small>' + esc(it.topik) + '</small></td>' +
      '<td class="draftcell"><textarea data-id="' + it.id + '" aria-label="Draft konten IG #' + it.id + '">' + esc(it.draft) + '</textarea></td>' +
      '<td class="actions">' + (it.status === 'pending'
        ? '<button class="sm ghost" data-iact="cedit" data-id="' + it.id + '">Simpan</button> <button class="sm" data-iact="capprove" data-id="' + it.id + '">Approve</button> <button class="sm ghost" data-iact="creject" data-id="' + it.id + '">Tolak</button>'
        : '<span class="badge ' + esc(it.status) + '">' + esc(it.status) + '</span>' + (it.status === 'sent' && it.terkirimAt ? '<br><small>' + new Date(it.terkirimAt).toLocaleDateString('id-ID') + '</small>' : '')) +
      '</td></tr>';
  });
  $('#igc').innerHTML = '<h3 style="font-size:18px;margin:8px 0 12px">Konten harian</h3>' +
    tblWrap('Tabel draft konten Instagram', hc + '</tbody></table>');

  let hi = '<table><caption class="sr-only">Inbox DM dan komentar Instagram</caption><thead><tr><th class="label" scope="col">#</th><th class="label" scope="col">Tipe</th><th class="label" scope="col">Dari</th><th class="label" scope="col">Pesan</th><th class="label" scope="col">Reply draft (bisa edit)</th><th class="label" scope="col">Aksi</th></tr></thead><tbody>';
  if (!ri.data?.items?.length) hi += '<tr><td colspan="6"><div class="empty">inbox kosong untuk status ini</div></td></tr>';
  ri.data?.items?.forEach(it => {
    hi += '<tr><td>' + it.id + '</td><td>' + esc(it.tipe) + '</td><td><small>' + esc(it.dari) + '</small></td>' +
      '<td><small>' + esc(it.teks) + '</small></td>' +
      '<td class="draftcell"><textarea data-igid="' + it.id + '" aria-label="Reply pesan IG #' + it.id + '">' + esc(it.reply || '') + '</textarea></td>' +
      '<td class="actions">' + (it.status === 'pending'
        ? '<button class="sm ghost" data-iact="iedit" data-id="' + it.id + '">Simpan</button> <button class="sm" data-iact="iapprove" data-id="' + it.id + '">Approve</button> <button class="sm ghost" data-iact="ireject" data-id="' + it.id + '">Tolak</button>'
        : '<span class="badge ' + esc(it.status) + '">' + esc(it.status) + '</span>' + (it.status === 'sent' && it.terkirimAt ? '<br><small>' + new Date(it.terkirimAt).toLocaleDateString('id-ID') + '</small>' : '')) +
      '</td></tr>';
  });
  $('#igi').innerHTML = '<h3 style="font-size:18px;margin:20px 0 12px">Inbox — DM / komentar</h3>' +
    tblWrap('Tabel inbox Instagram', hi + '</tbody></table>');
  $$('#igc button[data-iact], #igi button[data-iact]').forEach(b => b.onclick = () => igAct(b.dataset.iact, +b.dataset.id));
}

async function igAct(act, id) {
  if (act === 'cedit') {
    const r = await j('/api/ig/content/' + id + '/edit', { draft: document.querySelector('#igc textarea[data-id="' + id + '"]').value }, 'POST');
    toast(r.ok ? 'draft konten #' + id + ' tersimpan' : 'gagal: ' + (r.data?.error || 'simpan ditolak'), r.ok ? 'ok' : 'err');
    return;
  }
  if (act === 'iedit') {
    const r = await j('/api/ig/inbox/' + id + '/edit', { reply: document.querySelector('textarea[data-igid="' + id + '"]').value }, 'POST');
    toast(r.ok ? 'reply #' + id + ' tersimpan' : 'gagal: ' + (r.data?.error || 'simpan ditolak'), r.ok ? 'ok' : 'err');
    return;
  }
  const kind = act.startsWith('c') ? 'content' : 'inbox';
  const verb = act.slice(1); // capprove→approve, iapprove→approve, creject→reject, ireject→reject
  const r = await j('/api/ig/' + kind + '/' + id + '/' + verb, {}, 'POST');
  toast(r.ok ? ((verb === 'approve' ? kind + ' #' + id + ' di-approve — outbox IG akan kirim' : kind + ' #' + id + ' ditolak')) : 'gagal: ' + (r.data?.error || verb + ' ditolak'), r.ok ? 'ok' : 'err');
  loadIg();
}
