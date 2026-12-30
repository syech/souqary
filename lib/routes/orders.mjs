import prisma from '../db.mjs';
import { processOrder, cancelOrder } from '../pos.mjs';
import { enqueueReceiptWa, getReceiptWaStatus } from '../receipt-outbox.mjs';
import { defaultRekeningId } from '../rekening.mjs';
import { dbAmbang } from './threshold.mjs';

export function registerOrders(app, authRequired, ownerOnly) {
  // ---- TRANSAKSI ----
  app.post('/api/orders', authRequired, async (req, res) => {
    try {
      const { customerId, customer, items, orderType, channel, catatan, ongkir, diskon, metodeBayar, uangDibayar } = req.body || {};
      const order = await processOrder({ waDraft:req.body.waDraft, source:req.body.source, requestId:req.body.requestId, staff: req.staff, jenisBayar:req.body.jenisBayar, promo:req.body.promo, expectedTotal:req.body.expectedTotal, customerId, customer, items, orderType, channel, catatan, ongkir, diskon, metodeBayar, uangDibayar });
      if(req.staff.role!=='owner') for(const item of order.items)delete item.modalSaatJual;
      res.status(201).json(order);
      // Auto-antre struk WA saat order disimpan; watcher bot (~5 detik) mengirim.
      // Order tanpa nomor WA pelanggan → baris "group-only" (notif grup saja),
      // penjualan tetap wajib diinfo ke grup internal.
      enqueueReceiptWa(order.id, req.staff).catch((e) => console.log(`[wa] auto-struk #${order.id} dilewati: ${e.message}`));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Kirim struk pembelian ke WA pelanggan (dipicu eksplisit kasir, bukan auto-send).
  // POS hanya memasukkan antrean; proses bot WA yang mengirim via socket & menandai status.
  app.post('/api/orders/:id/kirim-wa', authRequired, async (req, res) => {
    try {
      const r = await enqueueReceiptWa(Number(req.params.id), req.staff);
      res.status(r.already ? 200 : 202).json(r);
    } catch (e) {
      const msg = e.message || 'gagal mengirim struk';
      res.status(/tidak ditemukan/.test(msg) ? 404 : 400).json({ error: msg });
    }
  });

  app.get('/api/orders/:id/wa-status', authRequired, async (req, res) => {
    try {
      res.json(await getReceiptWaStatus(Number(req.params.id)));
    } catch (e) {
      const msg = e.message || 'gagal cek status WA';
      res.status(/tidak ditemukan/.test(msg) ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/orders/:id/cancel', authRequired, ownerOnly, async (req, res) => {
    try {
      const r = await cancelOrder({ staff: req.staff, orderId: Number(req.params.id), alasan: req.body?.alasan });
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // FASE 18 — rekonsiliasi kas: catat kas order WA ke ledger (income + orderId terikat).
  // Setelah tercatat, order tidak lagi "macet" (definisi deterministik sama dengan alert WA cron).
  // Channel kasir ditolak: income ledger order kasir sudah otomatis via processOrder (lib/pos.mjs).
  app.post('/api/orders/:id/kas', authRequired, ownerOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const order = await prisma.order.findUnique({ where: { id } });
      if (!order) return res.status(404).json({ error: 'order tidak ditemukan' });
      if (order.status !== 'completed') return res.status(400).json({ error: 'hanya order completed yang bisa dicatat kas' });
      if (order.channel !== 'wa') return res.status(400).json({ error: 'order kasir sudah tercatat otomatis di ledger — tidak perlu catat kas' });
      if (await prisma.ledgerEntry.findFirst({ where: { tipe: 'income', orderId: id } })) {
        return res.status(409).json({ error: 'kas order ini sudah dicatat', sudahDiproses: true });
      }
      const jumlah = req.body?.jumlah != null ? Number(req.body.jumlah) : order.total;
      if (!Number.isInteger(jumlah) || jumlah <= 0) return res.status(400).json({ error: 'jumlah harus bilangan bulat > 0' });
      const entry = await prisma.ledgerEntry.create({
        data: { tipe: 'income', jumlah, orderId: id, catatan: `order#${id}`, rekeningId: await defaultRekeningId() },
      });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'catat_kas',
          target: `order#${id}`,
          detail: { orderId: id, jumlah, totalOrder: order.total, sumber: 'web' },
        },
      });
      res.status(201).json({ entry: { id: entry.id, jumlah, orderId: id, tanggal: entry.tanggal } });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // FASE 18 — daftar order macet: angka web = angka alert WA (getStuckOrders, ambang env ORDER_MACET_HARI).
  app.get('/api/rekonsiliasi', authRequired, ownerOnly, async (req, res) => {
    try {
      const { getStuckOrders } = await import('../tools-internal.mjs');
      const ambangHari = await dbAmbang('ORDER_MACET_HARI', 3); // DB overrides env (T9); cron WA tetap env
      res.json({ ambangHari, orderMacet: await getStuckOrders(ambangHari) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/orders', authRequired, async (req, res) => {
    const orders = await prisma.order.findMany({
      include: { items: { include: { product: { select: { nama: true } } } }, customer: { select: { nama: true, noWa: true } } },
      orderBy: { id: 'desc' },
      take: Number(req.query.limit || 50),
    });
    if(req.staff.role!=='owner') for(const order of orders)for(const item of order.items)delete item.modalSaatJual;
    res.json(orders);
  });
}
