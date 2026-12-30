# Bawazier POS

Aplikasi kasir dan pengelolaan Bawazier Store berbasis web. Kasir mencatat penjualan di komputer toko. Owner dapat meninjau stok, arus kas, laporan, dan pesanan WhatsApp dalam aplikasi yang sama.

[**Open source · MIT**](LICENSE.md) · **Bahasa Indonesia** · **PostgreSQL** · **Node.js 24**

[Instalasi](#instalasi) · [Lisensi MIT](LICENSE.md)

## Tampilan aplikasi

Tampilan desktop 1440 × 900 dengan data simulasi.

### Dashboard

![Dashboard](docs/images/ringkasan.png)

### POS Kasir

![POS Kasir](docs/images/kasir.png)

### Manajemen Produk

![Manajemen Produk](docs/images/stok.png)

## Fitur utama

| Area | Yang bisa dilakukan |
|---|---|
| Dashboard | Meninjau omzet, transaksi terakhir, stok rendah, produk terlaris dan tren per jam, hari, minggu atau bulan. |
| POS Kasir | Memilih produk dari grid desktop 4 × 5, mencari, memfilter, mengganti satuan, menunda pesanan, memberi diskon, menambah ongkir dan membuka pembayaran dengan F2. |
| Pembayaran | Mencatat lunas, DP atau utang, pembayaran lanjutan, kembalian, retur, pembatalan, struk dan invoice. |
| Persediaan | Mengelola produk, harga modal, barang masuk, batch, kedaluwarsa, mutasi, opname dan beberapa satuan. |
| Pembelian | Mengelola pemasok, purchase order, penerimaan barang, retur dan utang pemasok. |
| Keuangan | Mencatat kas awal dan akhir shift, pemasukan, pengeluaran, rekening, transfer, gaji dan piutang. |
| Pelanggan | Menyimpan kontak pembeli, mengelola grup dan loyalitas, serta mencatat persetujuan promosi. |
| WhatsApp | Menyatukan potongan pesan, menjawab pertanyaan katalog, membuat draf, menangani pesanan hadiah, mengambil alih chat dan menilai respons bot. |
| Laporan dan pengaturan | Meninjau kinerja penjualan, produk, pembelian dan staf, mengelola akses, melihat aktivitas serta mengekspor data. |

Di desktop, halaman menggunakan paginasi. Hanya isi keranjang dan struk yang boleh digulir.

## Spesifikasi

| Komponen | Kebutuhan atau rekomendasi |
|---|---|
| Sistem operasi | Windows 11 64-bit sebagai acuan operasional. Panduan menggunakan PowerShell. |
| Aplikasi | Node.js 24, npm, Express 5, Prisma 6. Jalankan `npm.cmd ci` agar versi sesuai lockfile. |
| Database | PostgreSQL lokal. Versi acuan 18. Verifikasi cadangan memerlukan `pg_dump`, `pg_restore` dan `createdb`. |
| Komputer | Rekomendasi awal untuk satu kasir dengan AI cloud adalah CPU 4 inti, RAM 8 GB dan SSD. Sediakan ruang untuk database, dump, salinan QA dan log. Angka ini belum diuji sebagai batas minimum. |
| Layar dan browser | Browser Chromium modern. Disarankan 1366 × 768 atau lebih. Tata letak desktop juga diuji pada 1280 × 720, 1158 × 848 dan 1920 × 910. |
| Koneksi | Web dan database lokal memerlukan komputer toko yang menyala. WhatsApp, Instagram, layanan AI cloud dan GitHub memerlukan internet. Tidak ada jaminan sinkronisasi offline antarperangkat. |
| Printer opsional | Thermal ESC/POS melalui TCP atau Bluetooth dengan port COM Windows. Perlu uji cetak pada perangkat sebenarnya. |
| Pengembangan | Git dan Git Credential Manager untuk publikasi. Python, Playwright dan Chromium untuk pemeriksaan desktop. |

## Instalasi

Gunakan database PostgreSQL baru dan kosong. Jalankan perintah berikut di PowerShell.

```powershell
git clone https://github.com/syech/bawazier-pos.git
Set-Location bawazier-pos
npm.cmd ci
Copy-Item .env.example .env
```

Isi DATABASE_URL di .env dengan URL PostgreSQL milik Anda. Tetapkan INITIAL_OWNER_PASSWORD dengan kata sandi unik minimal 16 karakter. Jalankan langkah berikut hanya untuk instalasi baru.

```powershell
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run init:owner
```

Hapus INITIAL_OWNER_PASSWORD dari .env setelah akun dibuat. Jalankan `npm.cmd run start:web`, buka http://127.0.0.1:3000 dan masuk dengan nama pengguna owner. Gunakan data uji sebelum mengoperasikan toko. Jangan mengekspos server langsung ke internet.

## Batas rilis

Rilis ini berisi kode aplikasi, skema dan migrasi. Prototipe, skrip uji internal, data toko dan konfigurasi layanan tidak disertakan. Integrasi WhatsApp bersifat opsional. Perintah `npm.cmd start` juga memulai bot dan dapat mengirim pesan setelah terhubung. Instagram menggunakan simulasi secara default. Layanan eksternal dapat mengenakan biaya.

## Kontribusi dan lisensi

Kirim perubahan melalui fork dan pull request. Sertakan cara menguji dengan data sintetis. Jangan sertakan data toko atau kredensial.

Kode asli bebas digunakan dan dimodifikasi sesuai [MIT](LICENSE.md). Sertakan lisensi dalam redistribusi. Lihat [komponen pihak ketiga](THIRD_PARTY_NOTICES.md).
