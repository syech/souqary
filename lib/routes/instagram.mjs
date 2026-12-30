export async function registerInstagram(app, authRequired, ownerOnly) {
  // ---- FASE 8 — INSTAGRAM (konten harian + inbox DM/komentar) — TANPA
  // auto-post/auto-reply (keputusan wajib spec: Graph API resmi + manusia).
  // Draft 35B mengikuti aturan brand (syar'i, tanpa musik, tanpa angka,
  // catatan logo+caption gambar) → pending → approval + rate-limit harian
  // bersama (IG_DAILY_MAX) → outbox bot (dry-run/live) → sent.
  const ig = await import('../instagram.mjs');

  app.get('/api/ig/content', authRequired, async (req, res) => {
    try {
      const r = await ig.listIgContent(req.query.status || 'pending');
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Batch draft konten (owner): topik deterministik dari produk DB.
  app.post('/api/ig/content/batch-run', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await ig.runIgContentBatch({
        maxDraft: Number(req.body?.maxDraft) || 5,
        jenis: req.body?.jenis || 'caption',
        cooldownHari: Number(req.body?.cooldownHari) || 14,
      });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/content/:id/edit', authRequired, async (req, res) => {
    try {
      const r = await ig.editIgContent(Number(req.params.id), req.body?.draft);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/content/:id/approve', authRequired, async (req, res) => {
    try {
      const r = await ig.approveIgContent(Number(req.params.id), req.staff.username);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/content/:id/reject', authRequired, async (req, res) => {
    try {
      const r = await ig.rejectIgContent(Number(req.params.id), req.staff.username);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/ig/inbox', authRequired, async (req, res) => {
    try {
      const r = await ig.listIgInbox(req.query.status || 'pending');
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Polling inbox (owner): dry-run = fixture simulasi; live = Meta API.
  app.post('/api/ig/inbox/poll', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await ig.pollNewIgInbox({});
      res.json({ ...r, live: ig.igLive() });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/inbox/:id/edit', authRequired, async (req, res) => {
    try {
      const r = await ig.editIgReply(Number(req.params.id), req.body?.reply);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/inbox/:id/approve', authRequired, async (req, res) => {
    try {
      const r = await ig.approveIgInbox(Number(req.params.id), req.staff.username);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/ig/inbox/:id/reject', authRequired, async (req, res) => {
    try {
      const r = await ig.rejectIgInbox(Number(req.params.id), req.staff.username);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
