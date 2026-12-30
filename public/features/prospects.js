'use strict';

/* ============================================================
   PROSPEK PPIU — import + draft + lifecycle
   ============================================================ */
async function loadProspects() {
  const r = await j('/api/prospects');
  const el = $('#prospects');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load prospek') + '</div>'; return; }
  let h = '<table><caption class="sr-only">Daftar prospek agen PPIU</caption><thead><tr><th class="label" scope="col">Agen</th><th class="label" scope="col">WA</th><th class="label" scope="col">Wilayah</th><th class="label" scope="col">Status</th><th class="label" scope="col">WA valid</th></tr></thead><tbody>';
  if (!r.data.items.length) h += '<tr><td colspan="5"><div class="empty">belum ada prospek — import di atas</div></td></tr>';
  r.data.items.forEach(p => {
    const statusCell = isOwner()
      ? '<select data-ps="' + p.id + '" aria-label="Status agen ' + esc(p.nama_agen) + '" style="height:34px">' + ['new', 'contacted', 'interested', 'converted', 'dead'].map(s => '<option' + (p.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>'
      : '<span class="badge ' + esc(p.status) + '">' + esc(p.status) + '</span>';
    h += '<tr><td>' + esc(p.nama_agen) + (p.sumber ? '<br><small>' + esc(p.sumber) + '</small>' : '') + '</td>' +
      '<td>' + esc(p.no_hp) + '</td><td>' + esc(p.wilayah || '—') + '</td>' +
      '<td>' + statusCell + '</td>' +
      '<td>' + (p.wa_valid ? '<span class="badge valid">valid</span>' : '<span class="badge invalid">' + (p.wa_valid === false ? 'tidak valid' : 'belum dicek') + '</span>') +
      '<br><small>' + (p.cek_wa_at ? 'cek ' + new Date(p.cek_wa_at).toLocaleDateString('id-ID') : 'belum') + '</small></td></tr>';
  });
  el.innerHTML = tblWrap('Tabel prospek agen', h + '</tbody></table>');
  el.querySelectorAll('select[data-ps]').forEach(s => s.onchange = async () => {
    const r = await j('/api/prospects/' + s.dataset.ps + '/update', { status: s.value }, 'POST');
    toast(r.ok ? 'status agen #' + s.dataset.ps + ' → ' + s.value : 'gagal: ' + (r.data?.error || 'update ditolak'), r.ok ? 'ok' : 'err');
  });
}
