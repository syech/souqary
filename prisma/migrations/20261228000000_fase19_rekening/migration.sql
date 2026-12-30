-- FASE 19 TUGAS 3 — rekening (transfer rekening antar rekening).
-- Saldo per rekening = saldo_mula + Σ income − Σ expense ledger_entries.rekening_id.
-- Seed "Kas" + backfill seluruh entri lama → rekening_id 1 (kas historis).
CREATE TABLE "rekening" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "saldo_mula" INTEGER NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rekening_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rekening_nama_key" UNIQUE ("nama")
);

ALTER TABLE "ledger_entries" ADD COLUMN "rekening_id" INTEGER;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_rekening_id_fkey"
    FOREIGN KEY ("rekening_id") REFERENCES "rekening"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ledger_entries_rekening_id_idx" ON "ledger_entries"("rekening_id");

INSERT INTO "rekening" ("id", "nama", "saldo_mula", "aktif") VALUES (1, 'Kas', 0, true);
UPDATE "ledger_entries" SET "rekening_id" = 1 WHERE "rekening_id" IS NULL;
ALTER SEQUENCE "rekening_id_seq" RESTART WITH 2;
