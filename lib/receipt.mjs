// Struk pembelian: teks kirim WA + link manual (pure, tanpa DB).
// Dipakai server (respons order + antrean WA) dan bisa diuji deterministik.
import { normalizeNoWa } from './customer-input.mjs';
import { labelUnitQty } from './units.mjs';

const TZ = 'Asia/Jakarta';

export function formatRupiah(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(v);
}

export function formatReceiptDate(value) {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ });
}

/**
 * buildReceiptText(order) — teks struk pembelian untuk WhatsApp pelanggan.
 * order: { id, tanggal, orderType, total, kasir?, customer?, items:[{qty,hargaSatuan,hargaTransaksi,product:{nama}}] }
 */
export function receiptPayments(order,total) {
  const amount=order.uangDibayar;
  const due=amount!=null && amount<total;
  const rows=[];
  if(order.status==='cancelled')return [['Status','Dibatalkan']];
  if(due || order.status==='completed' || amount!=null)
    rows.push(['Status',due?(amount?'Dibayar sebagian (DP)':'Utang tanpa DP'):'Lunas']);
  if(order.metodeBayar && !(due && !amount))rows.push(['Metode',order.metodeBayar]);
  if(amount!=null){
    rows.push([due && amount?'DP diterima':'Terbayar',formatRupiah(amount)]);
    if(due)rows.push(['Sisa tagihan',formatRupiah(total-amount)]);
    else if(order.metodeBayar==='tunai')rows.push(['Kembalian',formatRupiah(amount-total)]);
  }
  return rows;
}

export function buildReceiptText(order) {
  if (!order) throw new Error('order tidak ditemukan');
  const items = Array.isArray(order.items) ? order.items : [];
  const subtotal = items.reduce(
    (s, it) => s + (it.hargaTransaksi != null ? it.hargaTransaksi : (it.hargaSatuan || 0) * (it.qty || 0)),
    0,
  );
  const total = order.total != null ? order.total : subtotal;
  const diskon = Number.isInteger(order.diskon) ? order.diskon : 0;
  const ongkir = Math.max(0, total - subtotal + diskon);
  const cust = order.customer || null;

  const lines = [];
  lines.push('BAWAZIER STORE');
  lines.push('Struk Pembelian #' + order.id);
  lines.push('Tanggal: ' + formatReceiptDate(order.tanggal));
  if (order.kasir) lines.push('Kasir: ' + order.kasir);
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
    lines.push(`${i + 1}. ${nama}`);
    const unitText = labelUnitQty(qty, it.satuanLabel, it.satuanFaktor, it.product?.satuan);
    if (unitText) {
      const unitQty = qty / it.satuanFaktor;
      lines.push(`   ${unitText} x ${formatRupiah(Math.round(line / unitQty))} = ${formatRupiah(line)}`);
    } else {
      lines.push(`   ${qty} x ${formatRupiah(unit)} = ${formatRupiah(line)}`);
    }
  });
  lines.push('');
  lines.push('Subtotal: ' + formatRupiah(subtotal));
  if (diskon > 0) lines.push('Diskon: ' + formatRupiah(diskon));
  lines.push('Ongkir: ' + formatRupiah(ongkir));
  lines.push('Total: ' + formatRupiah(total));
  for(const [label,value] of receiptPayments(order,total))lines.push(label+': '+value);
  if (order.orderType) lines.push('Tipe: ' + order.orderType);
  lines.push('');
  lines.push('Terima kasih — semoga berkah.');
  return lines.join('\n');
}

/**
 * buildGroupReceiptText(order) — notif penjualan baru untuk grup internal staff.
 * Format ringkas (struk lengkap sudah terkirim terpisah ke pelanggan).
 */
export function buildGroupReceiptText(order) {
  if (!order) throw new Error('order tidak ditemukan');
  const items = Array.isArray(order.items) ? order.items : [];
  const lines = [
    'PENJUALAN BARU — BAWAZIER STORE',
    'Order #' + order.id + (order.orderType ? ' (' + order.orderType + ')' : '') + ' • ' + formatReceiptDate(order.tanggal),
    'Pelanggan: ' + (order.customer?.nama || 'Pelanggan umum'),
  ];
  items.forEach((it, i) => {
    const nama = it.product?.nama || ('Produk #' + (it.productId ?? '?'));
    const qty = it.qty ?? 0;
    const unitText = labelUnitQty(qty, it.satuanLabel, it.satuanFaktor, it.product?.satuan);
    lines.push(`${i + 1}. ${nama} ×${unitText || qty}`);
  });
  lines.push('Total: ' + formatRupiah(order.total));
  if (order.kasir) lines.push('Kasir: ' + order.kasir);
  return lines.join('\n');
}

/** Link wa.me untuk kirim manual (fallback bila bot WA belum tersambung). */
export function receiptWaLink(noWa, text) {
  const n = normalizeNoWa(noWa);
  if (!n) return null;
  return 'https://wa.me/62' + n.slice(1) + '?text=' + encodeURIComponent(String(text ?? ''));
}
