// Validasi & normalisasi data pelanggan (pure, tanpa DB).
// Dipakai POST /api/customers dan proses order (simpan pelanggan sekaligus).

/** Normalisasi nomor kontak Indonesia ke format 08xxxxxxxxxx.
 *  Menerima: 0812…, 812…, 62812…, +62 812-… → 08… ; invalid → '' */
export function normalizeNoWa(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  if (!/^08\d{7,13}$/.test(d)) return '';
  return d;
}

/** parseCustomerInput({nama, noWa|kontak}) → {nama, noWa} atau throw Error. */
export function parseCustomerInput(b) {
  b = b || {};
  const nama = String(b.nama ?? '').trim().replace(/\s+/g, ' ');
  if (!nama) throw new Error('nama pelanggan wajib diisi');
  if (nama.length > 80) throw new Error('nama pelanggan maksimal 80 karakter');

  const kontak = String(b.noWa ?? b.kontak ?? b.contact ?? '').trim();
  if (!kontak) throw new Error('kontak (nomor WA) pelanggan wajib diisi');
  const noWa = normalizeNoWa(kontak);
  if (!noWa) throw new Error('nomor WA tidak valid — gunakan format 08xxxxxxxxxx');

  return { nama, noWa };
}
