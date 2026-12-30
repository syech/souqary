-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "modal_saat_jual" INTEGER;

-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "kategori" TEXT;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "kontak" TEXT;

-- AlterTable
ALTER TABLE "po_item" ADD COLUMN     "diterima" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "noWa" TEXT NOT NULL,
    "alamat" TEXT,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penerimaan" (
    "id" SERIAL NOT NULL,
    "kode" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "kontak" TEXT,
    "nota" TEXT,
    "poId" INTEGER,
    "masuk" TIMESTAMP(3) NOT NULL,
    "tempo" TIMESTAMP(3),
    "total" INTEGER NOT NULL,
    "sisa" INTEGER NOT NULL,
    "rincian" JSONB NOT NULL,

    CONSTRAINT "penerimaan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesi_kas" (
    "id" SERIAL NOT NULL,
    "staffId" INTEGER NOT NULL,
    "rekeningId" INTEGER NOT NULL,
    "aktif" INTEGER,
    "awal" INTEGER NOT NULL,
    "mulai" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "selesai" TIMESTAMP(3),
    "fisik" INTEGER,
    "harapan" INTEGER,
    "catatan" TEXT,

    CONSTRAINT "sesi_kas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_nama_key" ON "suppliers"("nama");

-- CreateIndex
CREATE UNIQUE INDEX "penerimaan_kode_key" ON "penerimaan"("kode");

-- CreateIndex
CREATE UNIQUE INDEX "sesi_kas_aktif_key" ON "sesi_kas"("aktif");

