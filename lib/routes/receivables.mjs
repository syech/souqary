import prisma from '../db.mjs';
import { defaultRekeningId } from '../rekening.mjs';

export function registerReceivables(app, authRequired, ownerOnly) {
  // ---- PIUTANG & PELUNASAN (FASE 19 — owner only, atomik) ----
  // Piutang = tempo pelanggan + utang pihak ketiga. Pelunasan: 1 tx = baris pelunasan
  // + stok piutang.jumlah turun (+ lunas otomatis) + ledger income + audit.
  app.get('/api/piutang', authRequired, ownerOnly, async (req, res) => {
    try {
      const status = ['aktif', 'lunas'].includes(req.query.status) ? req.query.status : 'aktif';
      res.json(await prisma.piutang.findMany({ where: { status }, orderBy: { id: 'desc' },
        ...(req.query.history==='1'?{include:{pelunasans:{orderBy:{id:'desc'}}}}:{}) }));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/piutang', authRequired, ownerOnly, async (req, res) => {
    const nama = String(req.body?.nama || '').trim();
    const total = Number(req.body?.total);
    const orderId = req.body?.orderId ? Number(req.body.orderId) : null;
    const catatan = req.body?.catatan ? String(req.body.catatan).slice(0, 200) : null;
    if(catatan?.startsWith('POS #')) return res.status(400).json({error:'Awalan POS # khusus transaksi kasir'});
    if (nama.length < 2 || nama.length > 50) return res.status(400).json({ error: 'nama debitur 2–50 karakter' });
    if (!Number.isInteger(total) || total < 1) return res.status(400).json({ error: 'total harus bilangan bulat > 0' });
    try {
      const r = await prisma.$transaction(async (tx) => {
        if(orderId && await tx.piutang.findFirst({where:{orderId,catatan:{startsWith:'POS #'}}})) throw new Error('Order ini sudah memiliki piutang POS');
        const p = await tx.piutang.create({ data: { nama, total, jumlah: total, orderId, catatan } });
        await tx.auditLog.create({ data: { staffId: req.staff.id, aksi: 'buka_piutang', target: `piutang#${p.id}`, detail: { nama, total, orderId, catatan } } });
        return p;
      });
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/piutang/:id/pelunasan', authRequired, ownerOnly, async (req, res) => {
    const jumlah = Number(req.body?.jumlah);
    const catatan = req.body?.catatan ? String(req.body.catatan).slice(0, 200) : null;
    const id = Number(req.params.id);
    if (!Number.isInteger(jumlah) || jumlah < 1) return res.status(400).json({ error: 'jumlah harus bilangan bulat > 0' });
    try {
      const r = await prisma.$transaction(async (tx) => {
        const p = await tx.piutang.findUnique({ where: { id } });
        if (!p) return { status: 404, error: 'piutang tidak ditemukan' };
        if (jumlah > p.jumlah) return { status: 400, error: 'pelunasan melebihi sisa piutang' };
        const sisa = p.jumlah - jumlah;
        const lunas = sisa === 0;
        const baris = await tx.pelunasan.create({ data: { piutangId: id, jumlah, staffId: req.staff.id } });
        const changed=await tx.piutang.updateMany({where:{id,status:'aktif',jumlah:p.jumlah},data:{jumlah:sisa,...(lunas?{status:'lunas'}:{})}});
        if(!changed.count) throw new Error('Piutang berubah, muat ulang sebelum melunasi');
        if(p.orderId && p.catatan?.startsWith('POS #'+p.orderId+' ·')){
          await tx.order.update({where:{id:p.orderId},data:{uangDibayar:{increment:jumlah}}});
        }
        // uang masuk = income ke rekening default (Kas)
        const rek=req.body.rekeningId?await tx.rekening.findFirstOrThrow({where:{id:Number(req.body.rekeningId),aktif:true}}):null;
        await tx.ledgerEntry.create({ data: { tipe: 'income', jumlah, kategori:'pelunasan',catatan: `pelunasan piutang#${id} ${p.nama}` + (catatan ? `: ${catatan}` : ''), rekeningId: rek?.id??await defaultRekeningId(tx) } });
        await tx.auditLog.create({ data: { staffId: req.staff.id, aksi: 'pelunasan_piutang', target: `piutang#${id}`, detail: { nama: p.nama, jumlah, sisa, lunas, catatan } } });
        return { piutangId: id, jumlah, sisa, lunas, pelunasanId: baris.id };
      });
      res.status(r.status || 201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
