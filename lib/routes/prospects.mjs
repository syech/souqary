export async function registerProspects(app, authRequired, ownerOnly) {
  // ---- FASE 7 — PROSPEK B2B (agen travel PPIU) — TANPA auto-kirim ----
  // Import prospek → cek validitas WA (bot cron, fetchJid) → draft 35B per
  // agen (kalimat beda antar agen, guard keunikan) → outreach_queue 'pending'
  // → approval + rate-limit harian (FASE 6) → outbox bot WA → sent.
  const prospek = await import('../prospect.mjs');

  app.get('/api/prospects', authRequired, async (req, res) => {
    try {
      const items = await prospek.listProspects(req.query.status || null);
      res.json({ items });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Import (PPIU / manual): teks baris `Nama|0812…|Wilayah`. Upsert by no_hp.
  app.post('/api/prospects/import', authRequired, ownerOnly, async (req, res) => {
    try {
      const parsed = prospek.parseProspectRows(req.body?.rows, req.body?.sumber || 'manual');
      const r = await prospek.importProspects(parsed.rows, req.body?.sumber || 'manual');
      res.json({ ...r, skipped: parsed.skipped });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Batch draft 35B per prospek wa_valid → outreach_queue pending (owner).
  app.post('/api/prospects/batch-run', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await prospek.runProspectOutreachBatch({
        maxDraft: Number(req.body?.maxDraft) || 5,
        cooldownHari: Number(req.body?.cooldownHari) || 30,
      });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Lifecycle status + override validitas WA (dev/test nomor dummy;
  // produksi: wa_valid diisi cron bot).
  app.post('/api/prospects/:id/update', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await prospek.updateProspect(Number(req.params.id), {
        status: req.body?.status ?? undefined,
        waValid: req.body?.waValid ?? undefined,
      });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
