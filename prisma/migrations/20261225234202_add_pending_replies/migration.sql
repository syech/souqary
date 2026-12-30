-- CreateTable
CREATE TABLE "pending_replies" (
    "id" SERIAL NOT NULL,
    "peer_jid" TEXT NOT NULL,
    "teks_masuk" TEXT NOT NULL,
    "balas" TEXT,
    "aturan" TEXT,
    "tool_trace" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dibuat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dikirim" TIMESTAMP(3),

    CONSTRAINT "pending_replies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pending_replies_status_dibuat_idx" ON "pending_replies"("status", "dibuat");
