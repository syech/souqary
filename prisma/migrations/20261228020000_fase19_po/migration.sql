-- FASE 19 TUGAS 7 — Purchase Order (rencana beli ke supplier).
-- 'receive' = stok +qty (1 tx: baris item + stok produk + audit). Pembayaran terpisah (endpoint pembelian).
CREATE TABLE "purchase_orders" (
    "id" SERIAL NOT NULL,
    "supplier" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "po_item" (
    "id" SERIAL NOT NULL,
    "po_id" INTEGER NOT NULL,
    "product_id" INTEGER,
    "nama" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "harga" INTEGER,

    CONSTRAINT "po_item_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status");
CREATE INDEX "po_item_po_id_idx" ON "po_item"("po_id");
ALTER TABLE "po_item" ADD CONSTRAINT "po_item_po_id_fkey"
    FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
