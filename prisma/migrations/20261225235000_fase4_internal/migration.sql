-- FASE 4: harga modal produk (internal-only), noWa staff (mention grup), analytics_requests (eskalasi 35B)

-- AlterTable
ALTER TABLE "products" ADD COLUMN "harga_modal" INTEGER;

-- AlterTable
ALTER TABLE "staff" ADD COLUMN "no_wa" TEXT;

-- CreateTable
CREATE TABLE "analytics_requests" (
    "id" SERIAL NOT NULL,
    "pertanyaan" TEXT NOT NULL,
    "konteks" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "hasil" TEXT,
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diselesaikan_at" TIMESTAMP(3) NULL,
    CONSTRAINT "analytics_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_no_wa_key" ON "staff"("no_wa");

-- CreateIndex
CREATE INDEX "analytics_requests_status_dibuat_idx" ON "analytics_requests"("status", "dibuat");
