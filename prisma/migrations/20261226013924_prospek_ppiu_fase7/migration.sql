-- AlterTable
ALTER TABLE "outreach_queue" ADD COLUMN     "prospect_id" INTEGER,
ALTER COLUMN "customer_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "prospects" (
    "id" SERIAL NOT NULL,
    "nama_agen" TEXT NOT NULL,
    "no_hp" TEXT NOT NULL,
    "wilayah" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "sumber" TEXT,
    "wa_valid" BOOLEAN NOT NULL DEFAULT false,
    "cek_wa_at" TIMESTAMP(3),
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prospects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prospects_no_hp_key" ON "prospects"("no_hp");

-- CreateIndex
CREATE INDEX "prospects_status_wa_valid_idx" ON "prospects"("status", "wa_valid");

-- CreateIndex
CREATE INDEX "outreach_queue_prospect_id_status_idx" ON "outreach_queue"("prospect_id", "status");
