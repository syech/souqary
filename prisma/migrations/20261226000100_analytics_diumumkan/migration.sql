-- FASE 4: flag penanda hasil 35B sudah diumumkan ke grup (loop cron)

-- AlterTable
ALTER TABLE "analytics_requests" ADD COLUMN "diumumkan" BOOLEAN NOT NULL DEFAULT false;
