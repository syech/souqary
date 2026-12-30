-- Antrean kirim struk pembelian ke WA pelanggan (dipicu eksplisit kasir).
CREATE TABLE "wa_outbox" (
    "id" SERIAL NOT NULL,
    "jenis" TEXT NOT NULL DEFAULT 'receipt',
    "order_id" INTEGER,
    "customer_id" INTEGER,
    "jid" TEXT NOT NULL,
    "pesan" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "percobaan" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terkirim_at" TIMESTAMP(3),

    CONSTRAINT "wa_outbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "wa_outbox_status_dibuat_idx" ON "wa_outbox"("status", "dibuat");
CREATE INDEX "wa_outbox_order_id_jenis_idx" ON "wa_outbox"("order_id", "jenis");

-- Satu struk hanya boleh punya satu antrean aktif (pending/sent) per order;
-- baris 'failed' tetap boleh dibuat ulang saat kasir menekan "Coba kirim lagi".
CREATE UNIQUE INDEX "wa_outbox_active_receipt_uniq" ON "wa_outbox"("order_id", "jenis")
WHERE "status" IN ('pending', 'sent');
