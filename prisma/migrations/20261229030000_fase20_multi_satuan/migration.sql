-- FASE 20 TUGAS 3 -- Multi-satuan dengan konversi
CREATE TABLE "product_units" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "nama" TEXT NOT NULL,
    "faktor" INTEGER NOT NULL,
    "harga" INTEGER,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_units_product_id_nama_key" ON "product_units"("product_id", "nama");

ALTER TABLE "product_units"
    ADD CONSTRAINT "product_units_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Snapshot satuan pada baris order (nullable: baris lama tetap satuan dasar)
ALTER TABLE "order_items" ADD COLUMN "satuan_label" TEXT;
ALTER TABLE "order_items" ADD COLUMN "satuan_faktor" INTEGER;
