-- FASE 19 TUGAS 8 — Invoice: dokumen formal per order (nomor INV-tahun-seq unik,
-- total = salinan order.total saat terbit agar riwayat tetap akurat).
CREATE TABLE "invoice" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "nomor" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "invoice_order_id_key" ON "invoice"("order_id");
CREATE UNIQUE INDEX "invoice_nomor_key" ON "invoice"("nomor");
CREATE INDEX "invoice_created_at_idx" ON "invoice"("created_at");
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
