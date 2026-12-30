'use strict';

/* ============================================================
   LAPORAN (owner only)
   ============================================================ */
async function loadLaporan() {
  if (!isOwner()) return;
  $('#rn').closest('.field').hidden=$('#rper').value!=='day';
  const p = $('#rper').value, n = p === 'day' ? +$('#rn').value : (p === 'month' ? 6 : 3);
  const r = await j('/api/reports?periode=' + p + '&n=' + n);
  const el = $('#rep');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load laporan') + '</div>'; return; }
  const d = r.data, s = d.ringkasan;
  if(!$('#profitDetail'))$('#rper').closest('.field').parentElement.append(Object.assign(vBtn('Laba rugi & kas',()=>profitDetail(s)),{id:'profitDetail'}))
  $('#profitDetail').onclick=()=>profitDetail(s)
  let t = '<table><caption class="sr-only">Laporan keuangan per periode</caption><thead><tr><th class="label" scope="col">Periode</th><th class="label" scope="col">Omzet</th><th class="label" scope="col">Pengeluaran</th><th class="label" scope="col">Selisih</th><th class="label" scope="col">Pesanan</th></tr></thead><tbody>';
  const pageSize=innerWidth<=860?3:Math.min(LAPORAN_PAGE_SIZE,Math.max(3,Math.floor((innerHeight-440)/46)));
  const lapTotalPages = Math.max(1, Math.ceil(d.perBucket.length / pageSize));
  if (laporanPage > lapTotalPages) laporanPage = lapTotalPages;
  if (laporanPage < 1) laporanPage = 1;
  const periodLabel = key => p === 'year' ? key : new Date(key+'T00:00:00').toLocaleDateString('id-ID',{day:p==='day'?'numeric':undefined,month:'short',year:'numeric'});
  const lapItems = [...d.perBucket].reverse().slice((laporanPage - 1) * pageSize, laporanPage * pageSize);
  lapItems.forEach(b => {
    t += '<tr><td>' + esc(periodLabel(p==='month'?b.key+'-01':b.key)) + '</td><td class="num">' + money(b.omzet) + '</td><td class="num">' + money(b.pengeluaran) + '</td><td class="num">' + money(b.net) + '</td><td class="num">' + b.jumlahOrder + '</td></tr>';
  });
  t += '</tbody></table>';
  el.innerHTML = reportMetrics([
    ['Omzet',money(s.omzet)],['Pengeluaran',money(s.pengeluaran)],[s.estimasi?'Estimasi laba kotor':'Laba kotor',s.labaKotor==null?'—':money(s.labaKotor)],
    [s.jumlahOrder+' pesanan',s.jumlahOrderSelesai+' selesai · '+s.jumlahOrderDibatalkan+' batal']
  ]) + tblWrap('Tabel laporan keuangan', t) +
    (d.perBucket.length ? pagerHtml(laporanPage, lapTotalPages, 'lpage') : '') +
    rankList('Produk dengan omzet tertinggi',d.topProducts.map(productRank),'Belum ada penjualan');
}

/* FASE 18 — Laporan produk: best-seller/laba/banding periode/lambat (owner only). */
async function loadLaporanProduk() {
  if (!isOwner()) return;
  const n = $('#pln').value, urut = $('#plurut').value;
  const r = await j('/api/reports/products?n=' + n + '&urutkan=' + urut);
  const el = $('#prodlap');
  if (!r.ok) { el.innerHTML = '<div class="empty">' + esc(r.data?.error || 'gagal load laporan produk') + '</div>'; return; }
  const d = r.data;
  let t = '<table><caption class="sr-only">Laporan produk ' + d.periodeHari + ' hari terakhir (urut ' + esc(d.urutkan) + ')</caption><thead><tr><th class="label" scope="col">Produk</th><th class="label" scope="col">Qty</th><th class="label" scope="col">Omzet</th><th class="label" scope="col">Laba</th></tr></thead><tbody>';
  if (!d.rows.length) t += '<tr><td colspan="4"><div class="empty">belum ada penjualan ' + d.periodeHari + ' hari terakhir</div></td></tr>';
  d.rows.forEach(p => {
    t += '<tr><td>' + esc(p.nama) + '</td><td class="num">' + p.qty + '</td><td class="num">' + money(p.omzet) + '</td>' +
      '<td class="num">' + (p.laba == null ? '<small>modal belum diisi</small>' : money(p.laba)) + '</td></tr>';
  });
  t += '</tbody></table>';
  const b = d.banding;
  const fmtDelta = (x) => (x > 0 ? '+' : '') + money(x);
  const pct = (x) => x == null ? '—' : (x > 0 ? '+' : '') + x + '%';
  let h = tblWrap('Tabel laporan produk ' + n + ' hari', t);
  el.innerHTML = reportMetrics([
    ['Omzet '+n+' hari terakhir',money(b.omzet.periodeIni)],['Omzet '+n+' hari sebelumnya',money(b.omzet.periodeLalu)],
    ['Perubahan',fmtDelta(b.omzet.delta)+' ('+pct(b.omzet.persen)+')'],
    ['Pesanan selesai',b.jumlahOrder.periodeIni+' · sebelumnya '+b.jumlahOrder.periodeLalu]
  ]) + h + rankList('Belum terjual dalam '+n+' hari',d.lambat.map(stockRank),'Semua produk aktif terjual');
}
