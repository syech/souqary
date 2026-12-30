-- FASE 4: AnalyticsRequest.diumumkan_at (penanda cron bot sudah kirim hasil 35B ke grup)

-- AlterTable
ALTER TABLE "analytics_requests" ADD COLUMN "diumumkan_at" TIMESTAMP(3);
