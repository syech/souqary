// FASE 5 — Laporan Keuangan: agregat murni dari orders + order_items + ledger_entries.
// Prinsip proyek: ANGKA HANYA dari DB (deterministik) — AI (35B) hanya boleh
// merangkai narasi di atas angka ini, tidak pernah menghitung sendiri.
// Fungsi "pure" (data masuk → hasil keluar) di-unit-test tanpa DB; wrapper tipis.
import prisma from './db.mjs';

// ------------------------------------------------------------------
// PURE — bisa di-unit-test deterministik
// ------------------------------------------------------------------

/** dayKey(date, tz) — kunci bucket hari "YYYY-MM-DD" sesuai zona (default WIB). */
export function dayKey(date, tz = 'Asia/Jakarta') {
  return new Date(date).toLocaleDateString('en-CA', { timeZone: tz }); // en-CA = YYYY-MM-DD
}

/** monthKey(date, tz) — kunci bucket bulan "YYYY-MM". */
export function monthKey(date, tz = 'Asia/Jakarta') {
  return dayKey(date, tz).slice(0, 7);
}

/** yearKey(date, tz) — kunci bucket tahun "YYYY". */
export function yearKey(date, tz = 'Asia/Jakarta') {
  return dayKey(date, tz).slice(0, 4);
}

/**
 * summarizePeriod(orders, ledgerRows) — agregat satu periode:
 * omzet = total order COMPLETED; pengeluaran = sum ledger expense; net = selisih.
 * (Deterministik — angka dari data, bukan dari model.)
 */
export function summarizePeriod(orders, ledgerRows) {
  const omzet = orders.filter((o) => o.status === 'completed').reduce((s, o) => s + o.total, 0);
  const pengeluaran = (ledgerRows || [])
    .filter((l) => l.tipe === 'expense')
    .reduce((s, l) => s + l.jumlah, 0);
  return {
    jumlahOrder: orders.length,
    jumlahOrderSelesai: orders.filter((o) => o.status === 'completed').length,
    jumlahOrderDibatalkan: orders.filter((o) => o.status === 'cancelled').length,
    omzet,
    pengeluaran,
    net: omzet - pengeluaran,
  };
}

/**
 * bucketRows(orders, ledgerRows, keyFn, labelFn) — kelompok per bucket (hari/bulan/tahun):
 * { key: { label, omzet, pengeluaran, net, jumlahOrder } }. Urut key naik.
 * Bucket tanpa data tetap muncul (label saja, angka 0) via rangeKeys.
 */
export function bucketRows(orders, ledgerRows, keyFn, rangeKeys = []) {
  const map = new Map();
  const ensure = (k) => {
    if (!map.has(k)) map.set(k, { key: k, omzet: 0, pengeluaran: 0, jumlahOrder: 0 });
    return map.get(k);
  };
  for (const o of orders || []) {
    const b = ensure(keyFn(o.tanggal));
    if (o.status === 'completed') b.omzet += o.total;
    b.jumlahOrder += 1;
  }
  for (const l of ledgerRows || []) {
    if (l.tipe !== 'expense') continue; // omzet sudah dihitung dari order; income ledger tidak dobel
    ensure(keyFn(l.tanggal)).pengeluaran += l.jumlah;
  }
  // pastikan semua bucket range muncul (termasuk yang kosong)
  for (const k of rangeKeys || []) ensure(k);
  const rows = [...map.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)));
  return rows.map((r) => ({ ...r, net: r.omzet - r.pengeluaran }));
}

/**
 * topProducts(orderItems, products, limit) — produk terlarik per omzet baris:
 * { nama, qty, omzet }. product bisa null (hapus produk) → tetap masuk, nama "(hapus)".
 */
export function topProducts(orderItems, limit = 5) {
  const map = new Map();
  for (const it of orderItems || []) {
    const key = it.productId;
    const cur = map.get(key) || { nama: it.product?.nama ?? '(hapus)', qty: 0, omzet: 0 };
    cur.qty += it.qty;
    cur.omzet += it.hargaTransaksi;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.omzet - a.omzet).slice(0, limit);
}

/**
 * productReportRows(items, urutkan) — FASE 18: agregat per produk dari order items
 * satu periode: { nama, qty, omzet, laba }.
 * laba = Σ(hargaSatuan − hargaModal)×qty; hargaModal ada yang belum diisi → laba null
 * (jujur, tidak dikarang — pola sama dengan computeOrderDetail).
 * urutkan: 'omzet' | 'qty' | 'laba' (laba null selalu paling akhir, diurut omzet).
 */
export function productReportRows(items, urutkan = 'omzet') {
  const map = new Map();
  for (const it of items || []) {
    const cur = map.get(it.productId) || {
      nama: it.product?.nama ?? '(hapus)',
      qty: 0,
      omzet: 0,
      laba: 0,
      adaModal: (it.modalSaatJual??it.product?.hargaModal) != null,
    };
    cur.qty += it.qty;
    cur.omzet += it.hargaTransaksi;
    const modal = it.modalSaatJual??it.product?.hargaModal;
    if (modal != null) cur.laba += (it.hargaSatuan - modal) * it.qty;
    else cur.adaModal = false;
    map.set(it.productId, cur);
  }
  const rows = [...map.values()].map((r) => ({ nama: r.nama, qty: r.qty, omzet: r.omzet, laba: r.adaModal ? r.laba : null }));
  if (urutkan === 'laba') {
    rows.sort((a, b) => {
      if (a.laba == null && b.laba == null) return b.omzet - a.omzet;
      if (a.laba == null) return 1;
      if (b.laba == null) return -1;
      return b.laba - a.laba;
    });
  } else {
    rows.sort((a, b) => (urutkan === 'qty' ? b.qty - a.qty : b.omzet - a.omzet));
  }
  return rows;
}

/**
 * comparePeriod(curr, prev) — FASE 18: banding dua periode (input = dua output
 * summarizePeriod): omzet & order selesai, delta + persen (persen null bila
 * periode lalu 0 — tak bisa dihitung, jangan dikarang).
 */
export function comparePeriod(curr, prev) {
  const c = curr || { omzet: 0, jumlahOrderSelesai: 0 };
  const p = prev || { omzet: 0, jumlahOrderSelesai: 0 };
  const baris = (a, b) => {
    const delta = a - b;
    return { periodeIni: a, periodeLalu: b, delta, persen: b === 0 ? null : Math.round((delta / b) * 1000) / 10 };
  };
  return {
    omzet: baris(c.omzet || 0, p.omzet || 0),
    jumlahOrder: baris(c.jumlahOrderSelesai || 0, p.jumlahOrderSelesai || 0),
  };
}

/**
 * slowMovers(products, soldProductIds) — FASE 18: produk AKTIF tanpa penjualan
 * dalam periode. Urut stok terbesar dulu (yang paling menumpuk = paling lambat).
 */
export function slowMovers(products, soldProductIds, limit = 15) {
  const sold = new Set(soldProductIds || []);
  return (products || [])
    .filter((p) => p.aktif && !sold.has(p.id))
    .sort((a, b) => (b.stok ?? 0) - (a.stok ?? 0))
    .slice(0, limit)
    .map((p) => ({ nama: p.nama, stok: p.stok, satuan: p.satuan }));
}

/**
 * buildRangeKeys(kind, n, refDate, tz) — daftar kunci bucket N periode terakhir
 * (termasuk periode berjalan). kind: 'day' | 'month' | 'year'.
 */
export function buildRangeKeys(kind, n, refDate = new Date(), tz = 'Asia/Jakarta') {
  const keys = [];
  const ref = new Date(refDate);
  if (kind === 'day') {
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(ref);
      d.setDate(d.getDate() - i);
      keys.push(dayKey(d, tz));
    }
  } else if (kind === 'month') {
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
      keys.push(monthKey(d, tz));
    }
  } else {
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(ref.getFullYear() - i, 0, 1);
      keys.push(yearKey(d, tz));
    }
  }
  return keys;
}

// ------------------------------------------------------------------
// DB WRAPPER — tipis, panggil fungsi pure di atas
// ------------------------------------------------------------------

function periodWindow(kind, n, tz) {
  const now = new Date();
  let since;
  if (kind === 'day') {
    // N hari kalender terakhir (mulai dari tengah malam hari ke-(n) WIB)
    const keys = buildRangeKeys('day', n, now, tz);
    since = new Date(keys[0] + 'T00:00:00+07:00');
  } else if (kind === 'month') {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1), 1);
    since = new Date(d);
  } else {
    const d = new Date(now.getFullYear() - (n - 1), 0, 1);
    since = new Date(d);
  }
  return { since, tz, now };
}

/**
 * getFinancialReport(kind, n, tz) — laporan lengkap satu periode:
 * { periode, ringkasan, perBucket, topProducts }
 * kind: 'day' (n hari) | 'month' (n bulan) | 'year' (n tahun).
 * Semua angka murni agregat DB — boleh dipakai 35B untuk NARASI saja (opsional FASE 5).
 */
// Allocate returns to their original sale. Keep the signed receipt intact.
export async function applyReturns(orders,items=[]){
  if(!orders.length)return
  const sales=new Map(orders.map(o=>['order#'+o.id,o]))
  const lines=new Map(items.map(i=>[i.id,i]))
  const rows=await prisma.auditLog.findMany({where:{aksi:'retur_item',target:{in:[...sales.keys()]}},select:{target:true,detail:true}})
  for(const {target,detail} of rows){
    sales.get(target).total-=detail.refund
    const line=lines.get(detail.itemId)
    if(line){line.qty-=detail.qty;line.hargaTransaksi-=detail.refund}
  }
}
export function cashSummary(ledger){
 const total=rows=>rows.reduce((n,l)=>n+l.jumlah,0)
 const external=ledger.filter(l=>l.kategori!=='transfer'&&!(!l.kategori&&/^transfer /i.test(l.catatan||'')))
 const out=external.filter(l=>l.tipe==='expense')
 const masuk=total(external.filter(l=>l.tipe==='income')),keluar=total(out)
 const beban=total(out.filter(l=>['salary','expense'].includes(l.kategori)))
 const belumTerpilah=total(out.filter(l=>!['purchase','utang','withdraw','retur_item','salary','expense'].includes(l.kategori)&&!/^pembatalan order#/i.test(l.catatan||'')))
 return {masuk,keluar,arusBersih:masuk-keluar,beban,belumTerpilah}
}
export async function getFinancialReport(kind = 'day', n = 30, tz = 'Asia/Jakarta') {
  const k = ['day', 'month', 'year'].includes(kind) ? kind : 'day';
  const num = Math.max(1, Math.min(Math.floor(Number(n)) || 1, k === 'day' ? 365 : 36));
  const { since, tz: zone } = periodWindow(k, num, tz);
  const keyFn = k === 'day' ? (d) => dayKey(d, zone) : k === 'month' ? (d) => monthKey(d, zone) : (d) => yearKey(d, zone);

  const [orders, items, ledger] = await Promise.all([
    prisma.order.findMany({ where: { tanggal: { gte: since } }, select: { id:true,tanggal: true, total: true, status: true } }),
    prisma.orderItem.findMany({
      where: { order: { tanggal: { gte: since }, status: 'completed' } },
      include: { product: { select: { nama: true, hargaModal:true } } },
    }),
    prisma.ledgerEntry.findMany({ where: { tanggal: { gte: since } }, select: { tanggal: true, tipe: true, jumlah: true,catatan:true,kategori:true } }),
  ]);

  const rangeKeys = buildRangeKeys(k, num, new Date(), zone);
  await applyReturns(orders,items)
  const expenses=ledger.filter(l=>!['withdraw','retur_item'].includes(l.kategori) && (l.kategori||!/^(transfer |pembatalan order#)/i.test(l.catatan||'')));
  const summary=summarizePeriod(orders,expenses);
  const flows=cashSummary(ledger)

  const hpp=items.some(i=>(i.modalSaatJual??i.product.hargaModal)==null)?null:items.reduce((n,i)=>n+i.qty*(i.modalSaatJual??i.product.hargaModal),0);
  return {
    periode: k,
    jumlahPeriode: num,
    mulai: since.toISOString(),
    ringkasan: {...summary,...flows,labaOperasi:hpp==null?null:summary.omzet-hpp-flows.beban,hpp,estimasi:items.some(i=>i.modalSaatJual==null),labaKotor:hpp==null?null:summary.omzet-hpp},
    perBucket: bucketRows(orders, expenses, keyFn, rangeKeys),
    topProducts: topProducts(items.filter(i=>i.qty), 5),
  };
}

/**
 * getProductReport(days, urutkan, tz) — FASE 18: laporan produk N hari terakhir:
 * rows (per produk: qty/omzet/laba), lambat (aktif tanpa penjualan), banding
 * (omzet & order vs N hari sebelumnya). Semua agregat DB — angka deterministik.
 */
export async function getProductReport(days = 30, urutkan = 'omzet', tz = 'Asia/Jakarta') {
  const n = Math.max(1, Math.min(Math.floor(Number(days)) || 30, 365));
  const { since } = periodWindow('day', n, tz);
  const sincePrev = new Date(since.getTime() - n * 86400000);
  const [items, products, currOrders, prevOrders] = await Promise.all([
    prisma.orderItem.findMany({
      where: { order: { tanggal: { gte: since }, status: 'completed' } },
      include: { product: { select: { nama: true, hargaModal: true } } },
    }),
    prisma.product.findMany({ select: { id: true, nama: true, aktif: true, stok: true, satuan: true } }),
    prisma.order.findMany({ where: { tanggal: { gte: since } }, select: { id:true,tanggal: true, total: true, status: true } }),
    prisma.order.findMany({ where: { tanggal: { gte: sincePrev, lt: since } }, select: { id:true,tanggal: true, total: true, status: true } }),
  ]);
  await applyReturns([...currOrders,...prevOrders],items)
  return {
    periodeHari: n,
    urutkan,
    mulai: since.toISOString(),
    rows: productReportRows(items.filter(i=>i.qty), urutkan),
    lambat: slowMovers(products, items.filter(i=>i.qty).map((i) => i.productId)),
    banding: comparePeriod(summarizePeriod(currOrders, []), summarizePeriod(prevOrders, [])),
  };
}
