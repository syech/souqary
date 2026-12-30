// Matcher E2E tools: verifikasi tool dipanggil + angka jawaban cocok query DB.
// Dipakai scripts/test-e2e-tools.mjs (dipindah keluar agar bisa di-unit-test).
// Prinsip: angka boleh disajikan dalam SATUAN ATAU TOTAL (qty>1), selama cocok
// hasil query DB — jangan longgarkan utk stok/ongkir atau qty=1.
export const digitsOf = (t) => String(t || '').replace(/[^\d]/g, '');

/** Teks jawaban di-*flat* (strip markdown/karakter khusus) utk pencocokan nama. */
export const flatText = (t) => String(t || '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').toLowerCase();

/** Qty yang diminta customer (dari teks soal); default 1 bila tidak ada. */
export function qtyOfQuestion(q) {
  return Number(String(q).match(/\d+(?:\.\d+)?/)?.[0] ?? 1);
}

export function checkResult(item, gt, r) {
  const used = (r.toolTrace || []).map((t) => t.tool);
  const toolOk = used.includes(item.tool);
  let numOk = true;
  let detail = '';
  if (item.neg) {
    numOk = /(tidak|belum|gagal).*(ada|terdaftar|tersedia|ketemu|ditemukan)/i.test(r.text || '');
    detail = `harus jujur "tidak ada/terdaftar": ${JSON.stringify((r.text || '').slice(0, 120))}`;
  } else if (item.tool === 'find_paket') {
    const [nama, harga] = gt;
    const flat = flatText(r.text); // strip markdown — NIM sering jawab "Paket **Ramadhan**"
    if (nama) numOk = flat.includes(flatText(nama)) && digitsOf(r.text).includes(String(harga));
    else numOk = /(tidak ada|tidak ketemu|belum ada|belum tersedia)/i.test(r.text || '');
    detail = `paket GT: ${JSON.stringify(gt)}`;
  } else if (item.tool === 'get_products_by_tag') {
    const low = (r.text || '').toLowerCase();
    numOk = gt.length > 0 && gt.every((n) => low.includes(n.toLowerCase()));
    detail = `produk GT: ${JSON.stringify(gt)}`;
  } else {
    const t = digitsOf(r.text);
    if (item.tool === 'get_price') {
      // qty>1: terima satuan (n) ATAU total (n*qty) — keduanya hasil query DB.
      // qty=1: n*qty === n → tanpa pengelonggaran.
      const qty = qtyOfQuestion(item.q);
      numOk = gt.length > 0 && gt.every((n) => t.includes(String(n)) || t.includes(String(n * qty)));
    } else {
      numOk = gt.length > 0 && gt.every((n) => t.includes(String(n)));
    }
    detail = `angka GT: ${JSON.stringify(gt)}`;
  }
  return { toolOk, numOk, used, detail };
}
