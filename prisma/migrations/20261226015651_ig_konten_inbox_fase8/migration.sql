-- CreateTable
CREATE TABLE "ig_content" (
    "id" SERIAL NOT NULL,
    "jenis" TEXT NOT NULL,
    "topik" TEXT NOT NULL,
    "alasan" TEXT NOT NULL,
    "draft" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disetujui_at" TIMESTAMP(3),
    "disetujui_oleh" TEXT,
    "terkirim_at" TIMESTAMP(3),
    "payload" JSONB,

    CONSTRAINT "ig_content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ig_inbox" (
    "id" SERIAL NOT NULL,
    "tipe" TEXT NOT NULL,
    "dari" TEXT NOT NULL,
    "ref" JSONB,
    "teks" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "reply" TEXT,
    "sumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disetujui_at" TIMESTAMP(3),
    "disetujui_oleh" TEXT,
    "terkirim_at" TIMESTAMP(3),

    CONSTRAINT "ig_inbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ig_content_status_dibuat_idx" ON "ig_content"("status", "dibuat");

-- CreateIndex
CREATE INDEX "ig_content_topik_status_idx" ON "ig_content"("topik", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ig_inbox_hash_key" ON "ig_inbox"("hash");

-- CreateIndex
CREATE INDEX "ig_inbox_status_dibuat_idx" ON "ig_inbox"("status", "dibuat");
