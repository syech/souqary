export async function registerOutreach(app, authRequired, ownerOnly) {
  // ---- FASE 6 — CUSTOMER OUTREACH (pelanggan lama, TANPA auto-kirim) ----
  // Kandidat deterministik dari DB (repeat-buy produk). Draft 35B + fallback
  // template → 'pending'. Staff review/edit → approve (rate-limit harian DB)
  // → 'approved' → bot WA (outbox) kirim → 'sent'. Approval manusia = pager
  // utama risiko ban WA & tone brand.
  const outreach = await import('../outreach.mjs');

  app.get('/api/outreach', authRequired, async (req, res) => {
    try {
      const status = req.query.status || 'pending';
      const items = await outreach.listOutreach(status);
      const kuota = await outreach.getDailyQuota();
      res.json({ items, kuota });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Batch: cari kandidat + buat draft. Manual trigger dari dashboard
  // (batch terjadwal malam opsional via OUTREACH_BATCH_CRON di .env).
  app.post('/api/outreach/batch-run', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await outreach.runOutreachBatch({
        sinceDays: Number(req.body?.sinceDays) || 90,
        minOrders: Number(req.body?.minOrders) || 2,
        maxDraft: Number(req.body?.maxDraft) || 10,
      });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/outreach/:id/edit', authRequired, async (req, res) => {
    try {
      const r = await outreach.editOutreachDraft(Number(req.params.id), req.body?.pesan);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/outreach/:id/approve', authRequired, async (req, res) => {
    try {
      const r = await outreach.approveOutreach(Number(req.params.id), req.staff.username);
      if (!r.ok) return res.status(409).json({ error: r.alasan });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/outreach/:id/reject', authRequired, async (req, res) => {
    try {
      const r = await outreach.rejectOutreach(Number(req.params.id), req.staff.username);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
