-- CreateTable
CREATE TABLE "outreach_queue" (
    "id" SERIAL NOT NULL,
    "customer_id" INTEGER NOT NULL,
    "produk" TEXT NOT NULL,
    "pola" TEXT NOT NULL,
    "alasan" TEXT NOT NULL,
    "pesan" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disetujui_at" TIMESTAMP(3),
    "disetujui_oleh" TEXT,
    "terkirim_at" TIMESTAMP(3),

    CONSTRAINT "outreach_queue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outreach_queue_status_dibuat_idx" ON "outreach_queue"("status", "dibuat");

-- CreateIndex
CREATE INDEX "outreach_queue_customer_id_status_idx" ON "outreach_queue"("customer_id", "status");
