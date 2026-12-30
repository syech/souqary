-- FASE 20 TUGAS 2 — Batch & FEFO: rincian stok per batch (masukan + kadaluwarsa).
-- Invariant: products.stok == SUM(product_batches.qty) per produk (ditaguh lib/batch.mjs).
CREATE TABLE "product_batches" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "kode" TEXT NOT NULL,
    "masuk" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kadaluwarsa" TIMESTAMP(3),
    "qty" INTEGER NOT NULL DEFAULT 0,
    "sumber" TEXT,

    CONSTRAINT "product_batches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_batches_product_id_kode_key" ON "product_batches"("product_id", "kode");
CREATE INDEX "product_batches_product_id_kadaluwarsa_idx" ON "product_batches"("product_id", "kadaluwarsa");

ALTER TABLE "product_batches"
    ADD CONSTRAINT "product_batches_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: produk ber-stok yang ada (sebelum FASE 20) → batch "AWAL" tanpa kadaluwarsa.
INSERT INTO "product_batches" ("product_id", "kode", "qty", "sumber")
SELECT "id", 'AWAL', "stok", 'awal' FROM "products" WHERE "stok" > 0;
