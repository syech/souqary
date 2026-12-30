// FASE 20 T3 — Multi-satuan: validasi input, konversi qty & harga (pure, tanpa DB).
// shortcut: faktor integer only, upgrade kalau perlu jual per-gram/ons di FASE 21.

export function validFaktor(faktor) {
  return Number.isInteger(faktor) && faktor > 0;
}

export function assertUnitNotBase(nama, baseSatuan) {
  if (String(nama || '').trim().toLowerCase() === String(baseSatuan || '').trim().toLowerCase()) {
    throw new Error(`satuan tambahan tidak boleh sama dengan satuan dasar "${baseSatuan}"`);
  }
}

export function parseUnitInput(b, { partial = false } = {}) {
  b = b || {};
  const out = {};
  if (!partial || b.nama !== undefined) {
    const nama = String(b.nama ?? '').trim();
    if (!nama) throw new Error('nama satuan wajib diisi');
    if (nama.length > 30) throw new Error('nama satuan maksimal 30 karakter');
    out.nama = nama;
  }
  if (!partial || b.faktor !== undefined) {
    const faktor = Number(b.faktor);
    if (!validFaktor(faktor)) throw new Error('faktor harus bilangan bulat > 0');
    out.faktor = faktor;
  }
  if (!partial || b.harga !== undefined) {
    if (b.harga === undefined || b.harga === null || b.harga === '') out.harga = null;
    else {
      const harga = Number(b.harga);
      if (!Number.isInteger(harga) || harga < 0) throw new Error('harga harus bilangan bulat >= 0');
      out.harga = harga;
    }
  }
  return out;
}

/** qty dalam satuan terpilih → qty satuan dasar. */
export function baseQtyFor(qty, faktor = 1) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error('qty harus bilangan bulat > 0');
  if (!validFaktor(faktor)) throw new Error('faktor harus bilangan bulat > 0');
  return qty * faktor;
}

/** Harga per 1 satuan tambahan: override unit.harga, atau hargaDasar * faktor. */
export function unitPrice({ hargaDasar, unit }) {
  if (!unit) return null;
  if (unit.harga != null) return unit.harga;
  if (!validFaktor(unit.faktor) || hargaDasar == null) return null;
  return hargaDasar * unit.faktor;
}

/** Teks struk: "2 goni (100 pack)" dari qty dasar + snapshot satuan. */
export function labelUnitQty(qtyBase, satuanLabel, satuanFaktor, baseSatuan) {
  if (!satuanLabel || !validFaktor(satuanFaktor)) return null;
  const unitQty = qtyBase / satuanFaktor;
  const qtyText = Number.isInteger(unitQty) ? String(unitQty) : String(Number(unitQty.toFixed(2)));
  const base = baseSatuan ? `${qtyBase} ${baseSatuan}` : String(qtyBase);
  return `${qtyText} ${satuanLabel} (${base})`;
}
