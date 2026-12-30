-- CreateTable
CREATE TABLE "reminders" (
    "id" SERIAL NOT NULL,
    "pesan" TEXT NOT NULL,
    "fire_at" TIMESTAMP(3) NOT NULL,
    "dibuat_oleh" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terkirim_at" TIMESTAMP(3),

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reminders_status_fire_at_idx" ON "reminders"("status", "fire_at");
