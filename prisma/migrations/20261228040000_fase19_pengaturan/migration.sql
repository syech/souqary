-- FASE 19 TUGAS 9 — Pengaturan: Setting (key/value, DB overrides env) + StoreProfile (maks 1 baris).
CREATE TABLE "settings" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settings_key_key" UNIQUE ("key")
);

CREATE TABLE "store_profile" (
    "id" SERIAL NOT NULL,
    "nama_toko" TEXT NOT NULL,
    "alamat" TEXT,
    "no_wa" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_profile_pkey" PRIMARY KEY ("id")
);
