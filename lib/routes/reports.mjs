export function registerReports(app, authRequired, ownerOnly) {
  // ---- LAPORAN KEUANGAN (FASE 5 — owner only) ----
  // AI tidak menyentuh angka di sini — angka selalu hasil query DB.
  app.get('/api/reports', authRequired, ownerOnly, async (req, res) => {
    try {
      const { getFinancialReport } = await import('../reports.mjs');
      const periode = ['day', 'month', 'year'].includes(req.query.periode) ? req.query.periode : 'day';
      const n = Number(req.query.n);
      const r = await getFinancialReport(periode, n, process.env.REPORT_TZ || 'Asia/Jakarta');
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // FASE 18 — Laporan produk (owner only): best-seller + laba + banding periode + lambat.
  // Agregat murni lib/reports.mjs (productReportRows/slowMovers/comparePeriod).
  app.get('/api/reports/products', authRequired, ownerOnly, async (req, res) => {
    try {
      const { getProductReport } = await import('../reports.mjs');
      const urutkan = ['laba', 'omzet', 'qty'].includes(req.query.urutkan) ? req.query.urutkan : 'omzet';
      res.json(await getProductReport(Number(req.query.n) || 30, urutkan, process.env.REPORT_TZ || 'Asia/Jakarta'));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
