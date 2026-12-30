-- Diskon & Metode Pembayaran di Order (nama tabel: orders)
ALTER TABLE "orders" ADD COLUMN "diskon" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "metode_bayar" TEXT NOT NULL DEFAULT 'tunai';
ALTER TABLE "orders" ADD COLUMN "uang_dibayar" INTEGER;