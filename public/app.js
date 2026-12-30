// Shared browser state and formatting. Feature scripts load before router and events.
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ---------- helper dasar (dipertahankan dari build lama) ---------- */
const esc = x => String(x ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const money = n => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const parseUang = v => {
  const digits = String(v ?? '').replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
};
const formatUang = v => {
  const n = parseUang(v);
  return n == null ? '' : 'Rp ' + new Intl.NumberFormat('id-ID').format(n);
};
const priceOf = (p, qty) => {
  const t = (p.tiers || []).filter(x => x.qtyMinimum <= qty).sort((a, b) => b.qtyMinimum - a.qtyMinimum);
  return t[0]?.harga ?? p.hargaDasar ?? 0;
};
const unitOf = (p, unitId) => (p?.units || []).find(u => String(u.id) === String(unitId)) || null;
const unitPriceOf = (p, unit) => {
  if (!unit) return null;
  if (unit.harga != null) return unit.harga;
  return p.hargaDasar != null ? p.hargaDasar * unit.faktor : null;
};
const labelUnitQtyClient = (qtyBase, label, faktor, baseSatuan) => {
  if (!label || !Number.isInteger(faktor) || faktor < 1) return null;
  const unitQty = qtyBase / faktor;
  const qtyText = Number.isInteger(unitQty) ? String(unitQty) : String(Number(unitQty.toFixed(2)));
  return qtyText + ' ' + label + ' (' + qtyBase + (baseSatuan ? ' ' + baseSatuan : '') + ')';
};

async function j(url, data, method) {
  const r = await fetch(url, {
    method: method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
    credentials: 'same-origin',
  });
  let parsed = null;
  try { parsed = await r.json(); } catch (e) { /* respons non-JSON */ }
  // sesi basi (server restart / cookie hangus): API membal 401 saat aplikasi masih terbuka
  // → jangan diam saja, kembalikan ke layar login agar user tahu apa yang terjadi.
  if (r.status === 401 && !url.startsWith('/api/login') && $('#app').classList.contains('on')) {
    staff = null;
    toast('sesi habis — silakan login ulang', 'err');
    setTimeout(() => location.reload(), 700);
  }
  return { ok: r.ok, status: r.status, data: parsed };
}

/* ---------- toast pengganti alert() ---------- */
function toast(msg, type) {
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

/* ---------- state ---------- */
let staff = null;
let printerCfg = { configured: false, autoPrint: false, paper: '58', mode: 'network' };
let products = [];
let kasirPage = 1;
let stokPage = 1;
let laporanPage = 1;
let KASIR_PAGE_SIZE = innerWidth<=860?8:20;
let STOK_PAGE_SIZE = innerWidth<=860?2:Math.max(3,Math.floor((innerHeight-330)/55));
const LAPORAN_PAGE_SIZE = 10;
const isOwner = () => staff?.role === 'owner';

function pagerHtml(page, totalPages, kind) {
  if (totalPages <= 1) return '';
  let html = '<div class="pager" role="navigation" aria-label="Halaman">';
  for (let i = 1; i <= totalPages; i++) {
    if (totalPages>7 && Math.abs(i-page)>1 && i!==1 && i!==totalPages) {
      if(i===page-2||i===page+2)html+='<span>…</span>';
      continue;
    }
    html += '<button type="button" class="pagenum' + (i === page ? ' on' : '') + '" data-' + kind + '="' + i + '"' +
      (i === page ? ' aria-current="page"' : '') + ' aria-label="Halaman ' + i + '">' + i + '</button>';
  }
  return html + '</div>';
}

function sortProducts(list, mode) {
  const arr = [...list];
  const byName = (a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
  if (mode === 'harga') arr.sort((a, b) => priceOf(a, 1) - priceOf(b, 1) || byName(a, b));
  else if (mode === 'hargaDesc') arr.sort((a, b) => priceOf(b, 1) - priceOf(a, 1) || byName(a, b));
  else if (mode === 'stokDesc') arr.sort((a, b) => (b.stok || 0) - (a.stok || 0) || byName(a, b));
  else if (mode === 'stokAsc') arr.sort((a, b) => (a.stok || 0) - (b.stok || 0) || byName(a, b));
  else arr.sort(byName);
  return arr;
}
