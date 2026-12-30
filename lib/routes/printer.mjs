import prisma from '../db.mjs';
import { PRINTER_SETTING_KEYS, parsePrinterConfig, printerConfigFromMap, printerConfigured, buildThermalReceipt, buildPrinterTestText, escposBytes, sendToPrinter } from '../printer.mjs';

export function registerPrinter(app, authRequired, ownerOnly) {
  // ---- PRINTER THERMAL (ESC/POS via jaringan TCP atau Bluetooth COM Windows) ----
  async function bacaKonfigPrinter() {
    const rows = await prisma.setting.findMany({ where: { key: { in: Object.keys(PRINTER_SETTING_KEYS) } } });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const cfg = printerConfigFromMap(map);
    return { ...cfg, configured: printerConfigured(cfg) };
  }

  app.get('/api/printer', authRequired, async (req, res) => {
    try {
      res.json(await bacaKonfigPrinter());
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.put('/api/printer', authRequired, ownerOnly, async (req, res) => {
    try {
      const cfg = parsePrinterConfig(req.body);
      for (const [key, field] of Object.entries(PRINTER_SETTING_KEYS)) {
        const value = field === 'autoPrint' ? (cfg.autoPrint ? '1' : '0') : String(cfg[field]);
        await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
      }
      await prisma.auditLog.create({
        data: { staffId: req.staff.id, aksi: 'update_printer', target: 'printer', detail: cfg },
      });
      res.json({ ...cfg, configured: printerConfigured(cfg) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/printer/test', authRequired, ownerOnly, async (req, res) => {
    try {
      const cfg = parsePrinterConfig(req.body);
      await sendToPrinter(cfg, escposBytes(buildPrinterTestText(cfg.paper, cfg)));
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message || 'gagal tes cetak' });
    }
  });

  app.post('/api/orders/:id/print', authRequired, async (req, res) => {
    try {
      const cfg = await bacaKonfigPrinter();
      if (!cfg.configured) return res.status(400).json({ error: 'printer thermal belum diatur - buka Pengaturan' });
      const order = await prisma.order.findUnique({
        where: { id: Number(req.params.id) },
        include: {
          customer: { select: { nama: true, noWa: true } },
          items: { include: { product: { select: { nama: true, satuan: true } } } },
        },
      });
      if (!order) return res.status(404).json({ error: 'order tidak ditemukan' });
      const prof = await prisma.storeProfile.findFirst();
      const text = buildThermalReceipt(order, {
        paper: cfg.paper, kasir: req.staff.username,
        storeName: prof?.nama || 'Bawazier Store', storeAddress: prof?.alamat || '',
      });
      await sendToPrinter(cfg, escposBytes(text));
      res.json({ ok: true, paper: cfg.paper, mode: cfg.mode });
    } catch (e) {
      res.status(400).json({ error: e.message || 'gagal mencetak struk' });
    }
  });
}
