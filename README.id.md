![Souqary](docs/images/souqary.svg)

<p align="center"><a href="README.md">English</a> · <a href="README.id.md">Bahasa Indonesia</a> · <a href="README.ar.md">العربية</a></p>

<h1 align="center">Dari chat WhatsApp sampai struk di kasir</h1>

Souqary adalah aplikasi kasir sumber terbuka untuk toko yang melayani pembeli lewat WhatsApp dan di konter. Cek harga dari katalog, terima uang muka, dan pantau sisa piutang setiap pelanggan.

<p align="center"><a href="https://syech.github.io/souqary/"><strong>Coba demo</strong></a>　·　<a href="#setup"><strong>Instalasi</strong></a>　·　<a href="#tour"><strong>Lihat fitur</strong></a>　·　<a href="#flow"><strong>Cara kerja</strong></a></p>

[![Coba satu transaksi dalam 30 detik](docs/images/demo.png)](https://syech.github.io/souqary/)

## Coba satu transaksi dalam 30 detik

Pilih jenis kurma, masukkan tiga kotak ke keranjang, lalu pilih **DP 50%**. Lihat sisa piutang di struk. Ulangi dengan jumlah berbeda dan pilih **Bayar lunas**.

Demo memakai harga fiktif dan percakapan yang sudah disiapkan. Tidak ada pesan atau uang yang dikirim. Muat ulang untuk menghapus simulasi.

## Bagaimana Souqary AI memahami pertanyaan lanjutan?

“Kalau tiga berapa?” Asisten WhatsApp membaca pesan terbaru untuk mengenali produk yang dimaksud. Harga mengikuti katalog dan aturan kasir. Staf bisa mengambil alih percakapan dan memeriksa pembayaran.

![Ilustrasi percakapan WhatsApp](docs/images/flow.gif)

<a id="tour"></a>

## Aktivitas toko

Kelola pemasok, pesanan pembelian, retur, pengeluaran, dan kas per shift. Di desktop, kasir menampilkan 20 produk per halaman dalam susunan 4 × 5.

<table>
<tr><td width="50%"><strong>Tren penjualan dan stok menipis</strong><br><a href="docs/images/ringkasan.png"><img src="docs/images/ringkasan.png" alt="Tren penjualan dan stok menipis"></a></td><td width="50%"><strong>Kasir dan pesanan tertunda</strong><br><a href="docs/images/kasir.png"><img src="docs/images/kasir.png" alt="Kasir dan pesanan tertunda"></a></td></tr>
<tr><td width="50%"><strong>Harga modal, batch, dan kedaluwarsa</strong><br><a href="docs/images/stok.png"><img src="docs/images/stok.png" alt="Harga modal, batch, dan kedaluwarsa"></a></td><td width="50%"><strong>Uang muka dan sisa piutang</strong><br><a href="docs/images/receipt.png"><img src="docs/images/receipt.png" alt="Uang muka dan sisa piutang"></a></td></tr>
</table>

<a id="setup"></a>

## Pilih cara pemasangan

<strong>Windows x64 · beta</strong> — Sediakan 3 GB ditambah ruang cadangan. Node.js dan PostgreSQL sudah disertakan. Installer belum ditandatangani. Periksa SHA256 sebelum membukanya.

**[Unduh Souqary Desktop untuk Windows x64 · Beta](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

<strong>Web · server sendiri</strong> — Siapkan Node.js 24, npm, Git, dan database PostgreSQL baru di komputer yang Anda kelola.

<strong>Docker · pratinjau</strong> — Hanya web. Untuk akses jarak jauh lewat jaringan privat, server harus tetap menyala.

## Instalasi

Gunakan database PostgreSQL baru. Pasang Node.js 24, npm dan Git. Contoh menggunakan PowerShell.

```powershell
git clone https://github.com/syech/souqary.git
cd souqary
npm.cmd ci
Copy-Item .env.example .env
```

Isi DATABASE_URL di .env dengan URL PostgreSQL. Tetapkan INITIAL_OWNER_PASSWORD yang unik minimal 16 karakter.

```powershell
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run init:owner
```

Hapus INITIAL_OWNER_PASSWORD dari .env setelah akun dibuat. Jalankan aplikasi web dan masuk sebagai owner.

```powershell
npm.cmd run start:web
```

[Souqary · localhost](http://127.0.0.1:3000)

## Pratinjau Docker Compose

Sebagai alternatif instalasi lokal, klon proyek dan salin .env.example ke .env. Isi POSTGRES_PASSWORD dengan rangkaian huruf dan angka acak yang panjang. Jalankan Docker dan tunggu migrasi selesai. Perintah kedua membuat akun owner sekali dengan kata sandi yang dimasukkan saat diminta.

```powershell
docker compose up -d --build
docker compose run --rm web sh -c 'stty -echo; printf "Owner password: "; read -r INITIAL_OWNER_PASSWORD; stty echo; export INITIAL_OWNER_PASSWORD; npm run init:owner'
```

<a id="flow"></a>

## Cara kerja

```mermaid
flowchart LR
  T["Staf toko"] --> P["Kasir web"]
  W["WhatsApp"] <--> B["Asisten WhatsApp"]
  P --> C["Katalog dan harga"]
  B --> C
  C --> D[(PostgreSQL)]
```

<strong>Perlu kunci AI untuk mencoba?</strong> Tidak. Coba demo atau jalankan web saja. Bot WhatsApp memerlukan komputer yang tetap menyala dan terhubung ke internet. AI cloud memerlukan kunci tersendiri.

## WhatsApp dan privasi

Pada instalasi lokal, isi GROQ_API_KEY di .env untuk respons AI. Hentikan proses web, jalankan npm start dan pindai QR dari Perangkat Tertaut WhatsApp. Baileys merupakan klien tidak resmi. Bot dapat langsung membalas pesan. Gunakan akun uji dahulu. Penyedia cloud dapat menerima isi pesan dan mengenakan biaya.

Batasi akses server ke perangkat lokal. Cadangkan PostgreSQL secara terpisah. Jangan unggah .env, log percakapan atau sesi perangkat. Instagram menggunakan simulasi secara default. Docker hanya menjalankan web dan belum diuji menyeluruh.

## Kontribusi

Buat fork dan kirim pull request beserta langkah pengujian dan data sintetis. Prioritas berikutnya meliputi antarmuka multibahasa, tes instalasi otomatis dan pengujian publik.

Bebas digunakan, diubah dan didistribusikan sesuai MIT. Sertakan pemberitahuan hak cipta dan lisensi.

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
