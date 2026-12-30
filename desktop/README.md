# Souqary Desktop untuk Windows

**Versi 1.0.0-beta.1 • Windows x64 • Antarmuka Indonesia**

[Unduh installer](https://github.com/syech/souqary/releases/download/v1.0.0-beta.1/Souqary-Setup-1.0.0-beta.1-x64.exe) · [Rilis dan checksum](https://github.com/syech/souqary/releases/tag/v1.0.0-beta.1)

## Pertama kali memasang

1. Gunakan Windows 64 bit dan sediakan setidaknya 3 GB ruang kosong, ditambah ruang untuk cadangan. Coba di komputer pengujian dulu. Installer beta belum ditandatangani. Windows dapat menampilkan peringatan. Verifikasi sumber dan checksum, jangan nonaktifkan proteksi Windows.
2. Buka berkas **Souqary-Setup-1.0.0-beta.1-x64.exe**. Program dipasang untuk pengguna Windows saat ini. Node.js, PostgreSQL 18 dan aplikasi sudah disertakan. Tidak perlu memasang Git atau mengetik perintah.
3. Buka **Souqary** dari menu Start. Tunggu database lokal selesai disiapkan. Pilih **Buat toko baru**. Nama toko minimal dua karakter. Logo bersifat opsional. Masukkan kata sandi unik minimal 16 karakter dua kali dan simpan di tempat aman.
4. Masuk dengan nama pengguna **owner** dan kata sandi tadi. Mata uang rupiah. Tidak ada pajak otomatis. Tambahkan produk pertama melalui menu Produk.
5. Jika sudah mempunyai cadangan Souqary, pilih **Pulihkan dari cadangan** alih-alih membuat toko. Pilih hanya berkas PostgreSQL Custom Format (.dump) tepercaya dari aplikasi yang kompatibel. Setelah pemulihan gunakan akun pemilik dari cadangan.

Jika ada pesan DLL Microsoft Visual C++ yang hilang, gunakan [runtime x64 Microsoft](https://aka.ms/vs/17/release/vc_redist.x64.exe). Jika layanan gagal dimulai, periksa ruang disk dan folder logs. Jangan menghapus database.

## Pemakaian sehari-hari

- Buka **Souqary** dari Start. Tekan **F11** untuk layar penuh. Pilih **Simpan di tray** saat menutup jendela untuk membiarkan layanan berjalan. Klik ikon tray untuk membukanya lagi. Pilih **Keluar** agar layanan benar-benar berhenti.
- Setelah masuk sebagai owner, tekan **Ctrl + ,** atau klik ikon monitor di kanan atas. Pilih **Aplikasi** untuk mengatur peluncuran saat masuk Windows atau memeriksa pembaruan dari GitHub. Unduhan otomatis memerlukan internet. Simpan pekerjaan dan buat cadangan eksternal sebelum memasang pembaruan yang tersedia.
- Untuk struk, buka Pengaturan kasir. Printer USB memakai driver Windows melalui **OS / USB / PDF**. Printer ESC/POS jaringan membutuhkan alamat IP dan port. Untuk Bluetooth, pasangkan di Windows lalu pilih COM keluar yang sesuai. Uji satu struk dahulu.
- **WhatsApp & AI** bersifat opsional. Bot nonaktif saat pemasangan baru. Siapkan akun khusus uji, masukkan kunci Groq bila diperlukan, aktifkan bot dan simpan. Pindai QR dari menu Perangkat Tertaut. Jangan membagikan QR. Baileys merupakan klien tidak resmi. Bot yang aktif bisa membalas pesan serta memproses antrean. Saat memulihkan data, periksa antrean terlebih dahulu. PC harus menyala, tidak tidur, dan terhubung internet. Konten dapat diproses penyedia AI dan dikenai biaya.
- Instagram memakai simulasi. Aplikasi kasir hanya mendengarkan koneksi lokal. Gunakan akun Windows pribadi dan kunci layar ketika pergi.

## Cadangan dan pemulihan

Data ada di `%LOCALAPPDATA%\Souqary\Data`. Salin alamat tersebut ke File Explorer untuk membukanya. Pengaturan sensitif dilindungi melalui Electron safeStorage pada akun Windows setempat. Perlindungan ini tidak mengenkripsi berkas dump atau seluruh database.

1. Tekan **Ctrl + , → Cadangan → Cadangkan sekarang**. Salin berkas .dump ke media terpisah dengan akses terbatas. Dump berisi data toko, termasuk data pribadi. Simpan dengan aman.
2. Cadangan dibuat otomatis saat aplikasi aktif setiap hari, saat keluar normal, dan sebelum migrasi versi. Periksa ruang disk berkala karena cadangan lama tidak dihapus otomatis. Lakukan uji pemulihan sebelum mengandalkan cadangan.
3. Saat memulihkan, selesaikan transaksi dahulu. Aplikasi membuat database baru dan memeriksa keberadaan akun owner sebelum memilih database itu. Database lama tetap ada. Jika memilih toko yang salah, gunakan dump sebelumnya untuk kembali.
4. Sesi WhatsApp, preferensi Windows dan kunci AI tidak ikut dalam dump. Saat berganti toko, putuskan tautan WhatsApp lama dari ponsel sebelum menautkan akun baru.
5. Penghapusan aplikasi tidak ditujukan untuk menghapus data pengguna. Simpan salinan eksternal sebelum menghapus atau memindahkan aplikasi. Jangan menyalin direktori PostgreSQL yang sedang aktif.

## Untuk pengembang

Gunakan checkout bersih di Windows x64 dengan Node.js 24.18.0 dan distribusi PostgreSQL 18 x64 yang menyertakan bin, lib, share serta pemberitahuan lisensi. Tetapkan SOUQARY_PG18 bila lokasi berbeda dari folder PostgreSQL/18 di profil pengguna. Untuk versi Node lain perbarui lisensi runtime yang dibundel. Gunakan versi desktop baru untuk setiap rilis.

```powershell
cd desktop
npm.cmd ci
node -p "require('electron')"
npm.cmd run dist
```

Build sengaja menolak direktori stage yang sudah ada. Gunakan checkout bersih untuk build baru. Hanya isi runtime yang diizinkan yang disalin. Jangan menaruh data pelanggan di source tree. Jangan menerbitkan folder qa-data, dist/win-unpacked atau stage.

```powershell
New-Item -ItemType Directory -Force qa-data
node build/db-test.cjs dist/win-unpacked/resources/runtime
node build/ui-test.cjs
```

Tes membuka database dan profil sementara tanpa bot. Untuk GitHub Releases unggah installer, blockmap, latest.yml dan SHA256SUMS.txt bersama tag yang cocok. Tahap beta belum memverifikasi pembaruan lintas dua rilis GitHub, perangkat printer fisik, layanan WhatsApp nyata, atau instalasi pada Windows bersih.
