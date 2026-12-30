// Validasi input produk (dipakai POST /api/products dan PUT /api/products/:id).
// Pure function — tanpa DB, mudah diuji.
export const KATEGORI_PRODUK = ['kurma', 'coklat', 'herbal', 'parfum', 'ihram', 'oleh-oleh'];

export function parseProdukInput(b) {
  b = b || {};
  const nama = String(b.nama || '').trim();
  if (!nama) throw new Error('nama produk wajib diisi');
  if (!KATEGORI_PRODUK.includes(b.kategoriDasar)) {
    throw new Error('kategoriDasar harus: ' + KATEGORI_PRODUK.join('|'));
  }
  const satuan = String(b.satuan || '').trim();
  if (!satuan) throw new Error('satuan wajib diisi');

  const bulat = (v, label) => {
    if (v == null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new Error(label + ' harus bilangan bulat ≥ 0');
    return n;
  };
  const stok = bulat(b.stok, 'stok') ?? 0;
  const hargaDasar = bulat(b.hargaDasar, 'hargaDasar');
  const hargaModal = bulat(b.hargaModal, 'hargaModal');

  const tierList = Array.isArray(b.tiers) ? b.tiers : [];
  const tiers = [];
  for (const t of tierList) {
    const q = Number(t?.qtyMinimum), h = Number(t?.harga);
    if (!Number.isInteger(q) || q < 1) throw new Error('tier: qtyMinimum harus bilangan bulat ≥ 1');
    if (!Number.isInteger(h) || h <= 0) throw new Error('tier: harga harus bilangan bulat > 0');
    if (tiers.some((x) => x.qtyMinimum === q)) throw new Error('tier: qtyMinimum ' + q + ' duplikat');
    tiers.push({ qtyMinimum: q, harga: h });
  }

  const teksOpsional = (v) => (v === undefined ? undefined : (String(v ?? '').trim() || null));

  return {
    nama,
    kategoriDasar: b.kategoriDasar,
    satuan,
    stok,
    hargaDasar,
    hargaModal,
    kemasanPorsi: teksOpsional(b.kemasanPorsi),
    deskripsi: teksOpsional(b.deskripsi),
    tiers,
  };
}
