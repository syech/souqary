import prisma from '../db.mjs';
import { dbAmbang } from './threshold.mjs';

export function registerSettings(app, authRequired, ownerOnly) {
  // ---- PENGATURAN (FASE 19 T9 — owner only) ----
  // Ambang batas: DB (tipe settings) overrides env; env overrides default.
  app.get('/api/settings', authRequired, ownerOnly, async (req, res) => {
    res.json({
      lowStockThreshold: await dbAmbang('LOW_STOCK_THRESHOLD', 10),
      orderMacetHari: await dbAmbang('ORDER_MACET_HARI', 3),
    });
  });

  app.post('/api/settings', authRequired, ownerOnly, async (req, res) => {
    try {
      const { lowStockThreshold, orderMacetHari } = req.body || {};
      const pairs = [
        ['LOW_STOCK_THRESHOLD', lowStockThreshold],
        ['ORDER_MACET_HARI', orderMacetHari],
      ].filter(([, v]) => v !== undefined);
      if (!pairs.length) return res.status(400).json({ error: 'isi lowStockThreshold dan/atau orderMacetHari' });
      for (const [key, v] of pairs) {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1) return res.status(400).json({ error: key + ' harus bilangan bulat >= 1' });
        await prisma.setting.upsert({ where: { key }, update: { value: String(n) }, create: { key, value: String(n) } });
      }
      res.json({ ok: true, lowStockThreshold: await dbAmbang('LOW_STOCK_THRESHOLD', 10), orderMacetHari: await dbAmbang('ORDER_MACET_HARI', 3) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // ---- PROFIL TOKO (FASE 19 T9 — owner only, maks 1 baris) ----
  app.get('/api/store-profile', authRequired, ownerOnly, async (req, res) => {
    const logo=(await prisma.setting.findUnique({where:{key:'STORE_LOGO'}}))?.value||''
    const r = await prisma.storeProfile.findFirst();
    res.json(r ? { logo, nama: r.nama, alamat: r.alamat || '', no_wa: r.noWa || '' } : { nama: '', alamat: '', no_wa: '' });
  });

  app.post('/api/store-profile', authRequired, ownerOnly, async (req, res) => {
    try {
      const { nama, alamat, no_wa } = req.body || {};
      if (!nama || String(nama).trim().length < 2) return res.status(400).json({ error: 'nama toko minimal 2 karakter' });
      const data = { nama: String(nama).trim(), alamat: alamat ? String(alamat) : null, noWa: no_wa ? String(no_wa) : null };
      const existing = await prisma.storeProfile.findFirst();
      if (existing) await prisma.storeProfile.update({ where: { id: existing.id }, data });
      else await prisma.storeProfile.create({ data });
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
