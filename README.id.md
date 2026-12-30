![Souqary](docs/images/souqary.svg)

**[Unduh Souqary Desktop untuk Windows x64 · Beta](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe)** · [Windows / Panduan](desktop/README.md) · [SHA256](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

[English](README.md) · [Bahasa Indonesia](README.id.md) · [العربية](README.ar.md)

# Dari pertanyaan di WhatsApp hingga transaksi di kasir

Souqary adalah aplikasi kasir yang bisa Anda jalankan di server sendiri. Cek stok, siapkan pesanan, terima DP dan pantau sisa tagihan pelanggan toko maupun WhatsApp.

[MIT](LICENSE.md) · Node.js 24 · PostgreSQL · [Docker Compose](compose.yaml) · [GitHub Issues](https://github.com/syech/souqary/issues)

## Kenali Souqary AI

Saat pelanggan bertanya “Kalau tiga berapa?”, asisten dapat merujuk pesan sebelumnya untuk mengenali produk. Harga dan total mengikuti aturan katalog. Staf bisa mengambil alih percakapan dan memverifikasi pembayaran.

![Ilustrasi dengan data simulasi. Antarmuka aplikasi menggunakan bahasa Indonesia.](docs/images/flow.gif)

Ilustrasi dengan data simulasi. Antarmuka aplikasi menggunakan bahasa Indonesia.

## Jelajahi toko

### Omzet harian, piutang dan peringatan stok

![Omzet harian, piutang dan peringatan stok](docs/images/ringkasan.png)

### Cari produk di grid 4 × 5, tunda keranjang, terima cicilan dan terbitkan struk

![Cari produk di grid 4 × 5, tunda keranjang, terima cicilan dan terbitkan struk](docs/images/kasir.png)

### Pantau harga modal, batch, satuan dan kedaluwarsa

![Pantau harga modal, batch, satuan dan kedaluwarsa](docs/images/stok.png)

### Pembelian dan keuangan

Kelola pemasok, pesanan pembelian, retur, pengeluaran, shift kas dan piutang.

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


## WhatsApp dan privasi

Pada instalasi lokal, isi GROQ_API_KEY di .env untuk respons AI. Hentikan proses web, jalankan npm start dan pindai QR dari Perangkat Tertaut WhatsApp. Baileys merupakan klien tidak resmi. Bot dapat langsung membalas pesan. Gunakan akun uji dahulu. Penyedia cloud dapat menerima isi pesan dan mengenakan biaya.

Batasi akses server ke perangkat lokal. Cadangkan PostgreSQL secara terpisah. Jangan unggah .env, log percakapan atau sesi perangkat. Instagram menggunakan simulasi secara default. Docker hanya menjalankan web dan belum diuji menyeluruh.

## Kontribusi

Buat fork dan kirim pull request beserta langkah pengujian dan data sintetis. Prioritas berikutnya meliputi antarmuka multibahasa, tes instalasi otomatis dan pengujian publik.

Bebas digunakan, diubah dan didistribusikan sesuai MIT. Sertakan pemberitahuan hak cipta dan lisensi.

[MIT](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
