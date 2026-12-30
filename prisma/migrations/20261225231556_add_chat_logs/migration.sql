-- CreateTable
CREATE TABLE "chat_logs" (
    "id" SERIAL NOT NULL,
    "peer_jid" TEXT NOT NULL,
    "arah" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "aturan" TEXT,
    "waktu" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_logs_peer_jid_waktu_idx" ON "chat_logs"("peer_jid", "waktu");
