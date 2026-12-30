// FASE 1 — Logika transaksi kasir (atomic): harga tier otomatis, stok decrement, ledger, audit.
// Semua angka faktual dari DB — tidak ada yang dikarang.
import {linkSale} from './wa-desk.mjs'
import {credit,sources} from './store-insights.mjs'
import {payment} from './retail.mjs';
import prisma from './db.mjs';
import { upsertCustomerTx } from './customers.mjs';
import { defaultRekeningId } from './rekening.mjs';
import { addStockTx, takeStockTx } from './batch.mjs'; // FASE 20 T2: keluar/masuk stok lewat FEFO
import { validFaktor, unitPrice } from './units.mjs'; // FASE 20 T3: multi-satuan

/**
 * Cari harga per satuan untuk qty tertentu dari price_tiers.
 * Aturan: ambil tier dengan qty_minimum terbesar yang <= qty (termasuk tier persis).
 * Fallback: hargaDasar di products. Kalau keduanya tidak ada → error (transaksi batal).
 */
export function priceForQty(tiers, qty, hargaDasar) {
  const applicable = tiers
    .filter((t) => t.qtyMinimum <= qty)
    .sort((a, b) => b.qtyMinimum - a.qtyMinimum);
  if (applicable.length > 0) return applicable[0].harga;
  if (hargaDasar != null) return hargaDasar;
  return null;
}

/**
 * Guard: produk nonaktif tidak boleh dijual (kasir / WA).
 * Pure agar teruji — undefined dianggap aktif (data lama sebelum kolom `aktif` ada).
 */
export function assertProductAktif(p) {
  if (p.aktif === false) {
    throw new Error(`produk ${p.nama} sedang nonaktif — aktifkan dulu di dashboard Stok`);
  }
}

/**
 * Proses satu order (semua dalam 1 transaksi DB → atomic).
 * items: [{ productId, qty, catatan? }]
 * Return: order yang sudah tercatat (total, harga per item).
 */
export async function processOrder({
  requestId,source,waDraft,
  staff, // { id, username, role } — wajib, untuk audit_log
  customerId = null,
  customer = null, // { nama, noWa } → simpan/tautkan pelanggan dalam transaksi yang sama
  items,
  orderType, // 'retail' | 'grosir'
  channel = 'kasir', // 'kasir' | 'wa'
  catatan = null,
  ongkir = 0, // sudah dihitung terpisah dari shipping_rates (fase ini cukup parameter)
  diskon = 0, // diskon manual (default 0)
  metodeBayar = 'tunai', // tunai | transfer | wa (default tunai)
  jenisBayar = 'lunas', promo, expectedTotal,
  uangDibayar = null, // nominal uang diterima (kasir tunai, nullable)
}) {
  if(waDraft)source='WhatsApp'
  source??=channel==='wa'?'WhatsApp':'Toko'
  if(!sources.includes(source))throw Error('Sumber pesanan tidak valid')
  if (!Array.isArray(items) || items.length === 0) throw new Error('items kosong');
  if (!['retail', 'grosir'].includes(orderType)) throw new Error('orderType harus retail|grosir');
  if (!Number.isInteger(ongkir) || ongkir < 0) throw new Error('ongkir tidak boleh negatif');
  if (!Number.isInteger(diskon) || diskon < 0) throw new Error('diskon harus bilangan bulat >= 0');
  if (!['tunai', 'transfer', 'wa', 'qris'].includes(metodeBayar)) throw new Error('metodeBayar harus tunai|transfer|wa|qris');
  if (uangDibayar != null && (!Number.isInteger(uangDibayar) || uangDibayar < 0)) {
    throw new Error('uangDibayar harus bilangan bulat >= 0');
  }
  if (customerId != null) {
    const cid = Number(customerId);
    if (!Number.isInteger(cid) || cid <= 0) throw new Error('customerId tidak valid');
    customerId = cid;
  }

  return prisma.$transaction(async (tx) => {
    if(requestId!=null){
      if(typeof requestId!=='string'||!/^[\w-]{16,80}$/.test(requestId))throw Error('ID pembayaran tidak valid')
      const inserted=await tx.$executeRaw`insert into pos_requests(staff,request_id) values(${staff.id},${requestId}) on conflict do nothing`
      if(!inserted){
        const [prior]=await tx.$queryRaw`select order_id from pos_requests where staff=${staff.id} and request_id=${requestId}`
        throw Error('Pembayaran sudah tersimpan sebagai transaksi #'+prior.order_id+'. Periksa Penjualan sebelum melanjutkan.')
      }
    }
    // 1) validasi produk + muat tiers + satuan tambahan + stok
    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      include: { tiers: true, units: true },
    });
    const byId = Object.fromEntries(products.map((p) => [p.id, p]));

    const qtyByProduct = new Map();
    const normItems = [];
    for (const it of items) {
      const p = byId[it.productId];
      if (!p) throw new Error(`produk #${it.productId} tidak ditemukan`);
      assertProductAktif(p);
      if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error(`qty tidak valid untuk ${p.nama}`);
      // FASE 20 T3: satuan tambahan opsional → qty dikonversi ke satuan dasar
      let unit = null;
      if (it.unitId != null && it.unitId !== '') {
        unit = (p.units || []).find((u) => u.id === Number(it.unitId));
        if (!unit) throw new Error(`satuan #${it.unitId} tidak ditemukan untuk ${p.nama}`);
        if (!validFaktor(unit.faktor)) throw new Error(`faktor satuan ${unit.nama} tidak valid`);
      }
      const faktor = unit ? unit.faktor : 1;
      const baseQty = it.qty * faktor;
      let hargaUnit;
      if (unit) {
        hargaUnit = unitPrice({ hargaDasar: p.hargaDasar, unit });
        if (hargaUnit == null) throw new Error(`produk ${p.nama} belum punya harga untuk satuan ${unit.nama}`);
      } else {
        hargaUnit = priceForQty(p.tiers, it.qty, p.hargaDasar);
        if (hargaUnit == null) throw new Error(`produk ${p.nama} belum punya harga (tiers/harga_dasar)`);
      }
      const totalQty = (qtyByProduct.get(p.id) || 0) + baseQty;
      if (p.stok < totalQty) {
        throw new Error(`stok ${p.nama} kurang: punya ${p.stok}, diminta ${totalQty}`);
      }
      qtyByProduct.set(p.id, totalQty);
      normItems.push({ ...it, p, unit, faktor, baseQty, hargaUnit });
    }

    // 1b) pelanggan: upsert nama+kontak (atomic dengan order) atau validasi customerId
    let resolvedCustomerId = customerId ?? null;
    let resolvedCustomer = null;
    if (customer) {
      const saved = await upsertCustomerTx(tx, customer);
      resolvedCustomerId = saved.customer.id;
      resolvedCustomer = saved.customer;
      await tx.auditLog.create({
        data: {
          staffId: staff.id,
          aksi: 'save_customer',
          target: `customer#${saved.customer.id}`,
          detail: { nama: saved.customer.nama, noWa: saved.customer.noWa, baru: saved.baru, via: 'order' },
        },
      });
    } else if (resolvedCustomerId != null) {
      resolvedCustomer = await tx.customer.findUnique({ where: { id: resolvedCustomerId } });
      if (!resolvedCustomer) throw new Error(`customer #${resolvedCustomerId} tidak ditemukan`);
    }

    // 2) keluar stok FEFO (atomic: verifikasi total + distribusi batch terkadaluwarsa-dulu)
    for (const it of normItems) {
      await takeStockTx(tx, { productId: it.p.id, qty: it.baseQty, sale: true });
    }

    // 3) hitung total dari harga yang sudah diverifikasi di atas
    // OrderItem.qty TETAP satuan dasar; snapshot satuan terpilih disimpan terpisah.
    let subtotal = 0;
    const pricedItems = normItems.map((it) => {
      const lineTotal = it.hargaUnit * it.qty;
      subtotal += lineTotal;
      return {
        productId: it.p.id,
        qty: it.baseQty,
        hargaSatuan: Math.round(lineTotal / it.baseQty),
        hargaTransaksi: lineTotal,
        satuanLabel: it.unit ? it.unit.nama : null,
        satuanFaktor: it.unit ? it.unit.faktor : null,
        hargaUnit: it.hargaUnit,
        unitQty: it.qty,
      };
    });
    // validasi diskon: tidak boleh melebihi subtotal+ongkir
    if (diskon > subtotal + ongkir) throw new Error('diskon tidak boleh melebihi subtotal + ongkir');
    const total = subtotal + ongkir - diskon;

    if (expectedTotal != null && expectedTotal !== total) throw new Error('Harga produk berubah. Periksa kembali total.');
    const {paid,outstanding}=payment(total,jenisBayar,uangDibayar,resolvedCustomer);
    if(outstanding){
      const {balance,limit}=await credit(tx,resolvedCustomerId,true)
      if(limit!==null&&balance+outstanding>limit)throw Error('Batas kredit terlampaui. Naikkan DP atau minta owner meninjau batas pelanggan.')
    }
    if (resolvedCustomer && typeof promo==='boolean') {
      const tags=(resolvedCustomer.tags||[]).filter(t=>!['promo-ya','promo-tidak'].includes(t));
      tags.push(promo?'promo-ya':'promo-tidak');
      await tx.customer.update({where:{id:resolvedCustomerId},data:{tags}});
    }
    // 4) buat order + items (simpan harga_saat_transaksi — historis tetap akurat)
    const order = await tx.order.create({
      data: {
        customerId: resolvedCustomerId,
        orderType,
        channel,
        status: 'completed',
        total,
        diskon,
        metodeBayar,
        uangDibayar,
        catatan,
        items: {
          create: pricedItems.map((it) => ({
            productId: it.productId,
            qty: it.qty,
            hargaSatuan: it.hargaSatuan,
            hargaTransaksi: it.hargaTransaksi,
            modalSaatJual: byId[it.productId].hargaModal ?? null,
            satuanLabel: it.satuanLabel,
            satuanFaktor: it.satuanFaktor,
          })),
        },
      },
      include: {
        items: { include: { product: { select: { nama: true, satuan: true } } } },
        customer: { select: { id: true, nama: true, noWa: true } },
      },
    });

    // 5) ledger: income (atomic dengan order — spec FASE 1); rekening default ("Kas")
    if (outstanding) await tx.piutang.create({data:{
      nama:resolvedCustomer.nama, total:outstanding, jumlah:outstanding, orderId:order.id,
      catatan:'POS #'+order.id+' · '+resolvedCustomer.noWa+' · DP Rp'+paid
    }});
    const mapped=paid>0 && await tx.setting?.findUnique({where:{key:'REK_'+metodeBayar}});
    if (paid>0) await tx.ledgerEntry.create({
      data: {
        tipe: 'income',
        jumlah: paid,
        orderId: order.id,
        catatan: `order#${order.id} (${orderType}/${channel})`,
        rekeningId: mapped ? Number(mapped.value) : await defaultRekeningId(tx),
      },
    });

    // 6) update agregat customer (total belanja + terakhir beli untuk outreach)
    if (resolvedCustomerId) {
      await tx.customer.update({
        where: { id: resolvedCustomerId },
        data: { totalBelanja: { increment: total }, terakhirBeli: new Date() },
      });
    }

    // 7) audit log: siapa, apa, kapan
    await tx.auditLog.create({
      data: {
        staffId: staff.id,
        aksi: 'create_order',
        target: `order#${order.id}`,
        detail: {
          orderType,
          channel,
          total,
          diskon,
          source, metodeBayar, jenisBayar, paid, outstanding, promo:promo??null,
          uangDibayar,
          customer: resolvedCustomer
            ? { id: resolvedCustomer.id, nama: resolvedCustomer.nama, noWa: resolvedCustomer.noWa }
            : null,
          items: pricedItems.map((i) => ({
            product: byId[i.productId].nama,
            qty: i.qty,
            harga: i.hargaSatuan,
            ...(i.satuanLabel ? { satuan: i.satuanLabel, faktor: i.satuanFaktor, qtyUnit: i.unitQty, hargaUnit: i.hargaUnit } : {}),
          })),
        },
      },
    });

    if(waDraft)await linkSale(tx,waDraft,order,paid,staff)
    if(requestId)await tx.$executeRaw`update pos_requests set order_id=${order.id} where staff=${staff.id} and request_id=${requestId}`
    return order;
  });
}

/** Batalkan order: kembalikan stok + ledger expense penyesuaian + audit. */
export async function cancelOrder({ staff, orderId, alasan }) {
  return prisma.$transaction(async (tx) => {
    if(tx.$queryRaw)await tx.$queryRaw`SELECT id FROM orders WHERE id=${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new Error(`order #${orderId} tidak ditemukan`);
    if (order.status === 'cancelled') throw new Error('order sudah dibatalkan');
    if(await tx.auditLog.findFirst?.({where:{aksi:'retur_item',target:'order#'+orderId}}))throw new Error('Transaksi sudah memiliki retur barang. Gunakan retur per barang.');

    const debt=await tx.piutang.findFirst({where:{orderId,catatan:{startsWith:'POS #'+orderId+' ·'}}});
    if (debt?.jumlah) {
      const closed=await tx.piutang.updateMany({where:{id:debt.id,jumlah:debt.jumlah},data:{jumlah:0,status:'batal'}});
      if(!closed.count) throw new Error('Piutang berubah, muat ulang transaksi');
    }
    const refund=order.total-(debt?.jumlah||0);
    // FASE 20 T2: retur masuk ke batch harian (kode D-YYYYMMDD, sumber "retur") — bukan batch asal
    for (const it of order.items) {
      await addStockTx(tx, { productId: it.productId, qty: it.qty, sumber: 'retur' });
    }
    const changed=await tx.order.updateMany({ where: { id: orderId,status:'completed' }, data: { status: 'cancelled', catatan: alasan } });
    if(!changed.count) throw new Error('Order sudah dibatalkan');
    const original=await tx.ledgerEntry.findFirst?.({where:{orderId,tipe:'income'}});
    if(refund>0) await tx.ledgerEntry.create({
      data: {
        tipe: 'expense',
        jumlah: refund,
        orderId,
        catatan: `pembatalan order#${orderId}: ${alasan || 'tanpa alasan'}`,
        rekeningId: original?.rekeningId??await defaultRekeningId(tx),
      },
    });
    if (order.customerId) {
      await tx.customer.update({
        where: { id: order.customerId },
        data: { totalBelanja: { decrement: order.total } },
      });
    }
    await tx.auditLog.create({
      data: {
        staffId: staff.id,
        aksi: 'cancel_order',
        target: `order#${orderId}`,
        detail: { alasan },
      },
    });
    return { orderId, status: 'cancelled' };
  });
}
