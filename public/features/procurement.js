'use strict';

/* FASE 19 — Purchase Order: daftar PO + form (1 item/PO) + tombol Terima (stok masuk atomik). */
async function loadPo() {
  if (!isOwner()) return;
  await ensureProducts();
  const prodOpts = products.filter(p => p.aktif !== false).map(p => '<option value="' + p.id + '">' + esc(p.nama) + '</option>').join('');
  $('#poProduk').innerHTML = prodOpts || '<option value="">tidak ada produk aktif</option>';
  const r = await j('/api/po');
  const el = $('#poList');
  if (!Array.isArray(r.data)) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load PO') + '</div>'; return; }
  const daftar = r.data;
  let t = '<table><caption class="sr-only">Purchase order</caption><thead><tr><th class="label" scope="col">PO</th><th class="label" scope="col">Supplier</th><th class="label" scope="col">Item</th><th class="label" scope="col">Status</th><th class="label" scope="col"></th></tr></thead><tbody>';
  if (!daftar.length) t += '<tr><td colspan="5"><div class="empty">belum ada PO</div></td></tr>';
  daftar.forEach(po => {
    const items = po.items.map(i => i.nama + ' ×' + i.qty).join(', ');
    const btn = po.status === 'pending' ? '<button class="ghost" data-porec="' + po.id + '">Terima</button>' : '<span class="muted">selesai</span>';
    t += '<tr><td>#' + po.id + '</td><td>' + esc(po.supplier) + '</td><td>' + esc(items) + '</td><td>' + (po.status === 'pending' ? 'menunggu' : 'diterima') + '</td><td>' + btn + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = tblWrap('Tabel purchase order', t);
  el.querySelectorAll('[data-porec]').forEach(b => {
    b.onclick = async () => {
      const rr = await j('/api/po/' + b.dataset.porec + '/receive', {}, 'POST');
      if (rr.status === 201) { toast('PO #' + b.dataset.porec + ' diterima — stok masuk', 'ok'); loadPo(); }
      else toast(rr.data?.error || 'gagal terima PO', 'err');
    };
  });
}
