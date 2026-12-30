-- FASE 19 TUGAS 6 — Piutang (tempo pelanggan + utang pihak ketiga) & Pelunasan.
-- jumlah = sisa utang; turun atomik saat pelunasan; lunas otomatis saat sisa = 0.
CREATE TABLE "piutang" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "jumlah" INTEGER NOT NULL,
    "order_id" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'aktif',
    "catatan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "piutang_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pelunasan" (
    "id" SERIAL NOT NULL,
    "piutang_id" INTEGER NOT NULL,
    "jumlah" INTEGER NOT NULL,
    "staff_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pelunasan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "piutang_status_idx" ON "piutang"("status");
CREATE INDEX "pelunasan_piutang_id_idx" ON "pelunasan"("piutang_id");
ALTER TABLE "pelunasan" ADD CONSTRAINT "pelunasan_piutang_id_fkey"
    FOREIGN KEY ("piutang_id") REFERENCES "piutang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
