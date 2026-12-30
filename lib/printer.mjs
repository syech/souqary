// Printer thermal ESC/POS: konfigurasi, teks struk, dan pengiriman via jaringan atau Bluetooth (COM Windows).
import net from 'node:net';
import { spawn } from 'node:child_process';
import { formatReceiptDate, formatRupiah, receiptPayments } from './receipt.mjs';
import { labelUnitQty } from './units.mjs';

export const PRINTER_BAUDS = [9600, 19200, 38400, 57600, 115200];
export const PRINTER_DEFAULTS = Object.freeze({
  mode: 'network', host: '', port: 9100, com: '', baud: 9600, paper: '58', autoPrint: false,
});

export const PRINTER_SETTING_KEYS = Object.freeze({
  PRINTER_MODE: 'mode', PRINTER_HOST: 'host', PRINTER_PORT: 'port', PRINTER_COM: 'com',
  PRINTER_BAUD: 'baud', PRINTER_PAPER: 'paper', PRINTER_AUTO: 'autoPrint',
});

export function paperColumns(paper) {
  return String(paper) === '80' ? 48 : 32;
}

/** Validasi ketat input form pengaturan printer. */
export function parsePrinterConfig(b = {}) {
  b = b || {};
  const mode = b.mode === 'bluetooth' || b.mode === 'network' ? b.mode : null;
  if (!mode) throw new Error('mode printer harus network atau bluetooth');
  const paper = String(b.paper ?? '58');
  if (paper !== '58' && paper !== '80') throw new Error('ukuran kertas harus 58 atau 80');
  const host = String(b.host ?? '').trim();
  if (host && !/^[A-Za-z0-9._-]+$/.test(host)) throw new Error('host/IP printer tidak valid');
  const port = b.port === '' || b.port == null ? 9100 : Number(b.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('port printer harus 1-65535');
  const com = String(b.com ?? '').trim().toUpperCase();
  if (com && !/^COM\d{1,3}$/.test(com)) throw new Error('COM port harus berformat COM3');
  const baud = b.baud === '' || b.baud == null ? 9600 : Number(b.baud);
  if (!PRINTER_BAUDS.includes(baud)) throw new Error('baud rate tidak didukung');
  // host/COM kosong = printer dimatikan (configured false), bukan error.
  if (mode === 'bluetooth' && !com) throw new Error('COM port wajib diisi untuk koneksi Bluetooth');
  return { mode, host, port, com, baud, paper, autoPrint: b.autoPrint === true || b.autoPrint === '1' || b.autoPrint === 'true' };
}

/** Baca konfigurasi dari tabel settings (toleran terhadap isian lama/kosong). */
export function printerConfigFromMap(map = {}) {
  const mode = map.PRINTER_MODE === 'bluetooth' ? 'bluetooth' : 'network';
  const host = /^[A-Za-z0-9._-]+$/.test(String(map.PRINTER_HOST || '').trim()) ? String(map.PRINTER_HOST).trim() : '';
  const port = Number(map.PRINTER_PORT);
  const com = /^COM\d{1,3}$/.test(String(map.PRINTER_COM || '').trim().toUpperCase()) ? String(map.PRINTER_COM).trim().toUpperCase() : '';
  const baud = Number(map.PRINTER_BAUD);
  return {
    mode, host,
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 9100,
    com,
    baud: PRINTER_BAUDS.includes(baud) ? baud : 9600,
    paper: String(map.PRINTER_PAPER) === '80' ? '80' : '58',
    autoPrint: map.PRINTER_AUTO === '1',
  };
}

export function printerConfigured(cfg) {
  return cfg?.mode === 'bluetooth' ? !!cfg.com : !!cfg.host;
}

export function asciiText(s) {
  return String(s ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[×]/g, 'x')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\n]/g, '?');
}

function wrap(text, width, prefix = '', hang = null) {
  const clean = asciiText(text).replace(/\s+/g, ' ').trim();
  const firstIndent = prefix;
  const nextIndent = hang == null ? ' '.repeat(prefix.length) : hang;
  if (!clean) return [firstIndent.trimEnd()];
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  let avail = Math.max(8, width - firstIndent.length);
  const flush = () => { if (cur) { lines.push(cur); cur = ''; avail = Math.max(8, width - nextIndent.length); } };
  for (const w of words) {
    const cand = cur ? cur + ' ' + w : w;
    if (cand.length <= avail) { cur = cand; continue; }
    flush();
    let rest = w;
    while (rest.length > avail) { lines.push(rest.slice(0, avail)); rest = rest.slice(avail); avail = Math.max(8, width - nextIndent.length); }
    cur = rest;
  }
  if (cur) lines.push(cur);
  return lines.map((l, i) => (i === 0 ? firstIndent : nextIndent) + l).map(l => l.trimEnd());
}

function pairLines(left, right, width) {
  left = asciiText(left); right = asciiText(right);
  const gap = width - left.length - right.length;
  if (gap >= 1) return [left + ' '.repeat(gap) + right];
  return [left, ' '.repeat(Math.max(0, width - right.length)) + right];
}

function centerLines(text, width) {
  return wrap(text, width).map(l => {
    const pad = Math.max(0, Math.floor((width - l.length) / 2));
    return ' '.repeat(pad) + l;
  });
}

function buildHeader(lines, width, storeName, storeAddress) {
  centerLines(storeName || 'BAWAZIER STORE', width).forEach(l => lines.push(l));
  if (storeAddress) centerLines(storeAddress, width).forEach(l => lines.push(l));
}

/**
 * Teks struk thermal polos (siap dikirim ke ESC/POS).
 * order: { id, tanggal, orderType, total, diskon, metodeBayar, uangDibayar, customer?, items[] }
 */
export function buildThermalReceipt(order, { paper = '58', kasir = '', storeName = '', storeAddress = '' } = {}) {
  if (!order) throw new Error('order tidak ditemukan');
  const W = paperColumns(paper);
  const items = Array.isArray(order.items) ? order.items : [];
  const subtotal = items.reduce((s, it) => s + (it.hargaTransaksi != null ? it.hargaTransaksi : (it.hargaSatuan || 0) * (it.qty || 0)), 0);
  const total = order.total != null ? order.total : subtotal;
  const diskon = Number.isInteger(order.diskon) ? order.diskon : 0;
  const ongkir = Math.max(0, total - subtotal + diskon);
  const cust = order.customer || null;
  const lines = [];
  buildHeader(lines, W, storeName, storeAddress);
  centerLines('Struk Pembelian #' + order.id, W).forEach(l => lines.push(l));
  wrap('Tanggal: ' + formatReceiptDate(order.tanggal), W).forEach(l => lines.push(l));
  if (kasir) wrap('Kasir: ' + kasir, W).forEach(l => lines.push(l));
  wrap('Pelanggan: ' + (cust?.nama || 'Pelanggan umum'), W).forEach(l => lines.push(l));
  if (cust?.noWa) wrap('Kontak: ' + cust.noWa, W).forEach(l => lines.push(l));
  lines.push('-'.repeat(W));
  if (!items.length) {
    lines.push('(tidak ada item)');
  } else {
    items.forEach((it, idx) => {
      const nama = it.product?.nama || ('Produk #' + (it.productId ?? '?'));
      wrap(nama, W, (idx + 1) + '. ').forEach(l => lines.push(l));
      const qty = it.qty ?? 0;
      const line = it.hargaTransaksi != null ? it.hargaTransaksi : (it.hargaSatuan || 0) * qty;
      const unitText = labelUnitQty(qty, it.satuanLabel, it.satuanFaktor, it.product?.satuan);
      if (unitText) {
        const unitQty = qty / it.satuanFaktor;
        wrap('   ' + unitText + ' x ' + formatRupiah(Math.round(line / unitQty)), W).forEach(l => lines.push(l));
      } else {
        wrap('   ' + qty + ' x ' + formatRupiah(it.hargaSatuan ?? 0), W).forEach(l => lines.push(l));
      }
      pairLines('', formatRupiah(line), W).forEach(l => lines.push(l));
    });
  }
  lines.push('-'.repeat(W));
  pairLines('Subtotal', formatRupiah(subtotal), W).forEach(l => lines.push(l));
  if (diskon > 0) pairLines('Diskon', '-' + formatRupiah(diskon), W).forEach(l => lines.push(l));
  pairLines('Ongkir', formatRupiah(ongkir), W).forEach(l => lines.push(l));
  pairLines('TOTAL', formatRupiah(total), W).forEach(l => lines.push(l));
  for(const [label,value] of receiptPayments(order,total))lines.push(...pairLines(label,value,W));
  if (order.orderType) wrap('Tipe: ' + order.orderType, W).forEach(l => lines.push(l));
  lines.push('-'.repeat(W));
  centerLines('Terima kasih - semoga berkah.', W).forEach(l => lines.push(l));
  return lines.join('\n');
}

export function buildPrinterTestText(paper = '58', cfg = {}) {
  const W = paperColumns(paper);
  const lines = [];
  buildHeader(lines, W, 'BAWAZIER STORE', 'Tes Cetak Printer');
  lines.push('-'.repeat(W));
  pairLines('Kertas', paper + ' mm', W).forEach(l => lines.push(l));
  pairLines('Kolom', String(W), W).forEach(l => lines.push(l));
  const koneksi = cfg.mode === 'bluetooth'
    ? 'Bluetooth ' + (cfg.com || '-')
    : 'Jaringan ' + (cfg.host || '-') + ':' + (cfg.port || 9100);
  wrap('Koneksi: ' + koneksi, W).forEach(l => lines.push(l));
  lines.push('-'.repeat(W));
  centerLines('Jika teks ini terbaca rapi, printer siap dipakai.', W).forEach(l => lines.push(l));
  return lines.join('\n');
}

/** Byte ESC/POS: init, codepage CP437, teks ASCII, umpan kertas, potong (diabaikan printer tanpa cutter). */
export function escposBytes(text) {
  const body = asciiText(text).replace(/\r\n?/g, '\n') + '\n\n\n';
  return Buffer.concat([
    Buffer.from([0x1b, 0x40, 0x1b, 0x74, 0x00]),
    Buffer.from(body, 'latin1'),
    Buffer.from([0x1d, 0x56, 0x42, 0x00]),
  ]);
}

export function sendNetworkPrinter(bytes, { host, port = 9100, timeoutMs = 5000 }) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = err => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch (e) { /* sudah tertutup */ }
      if (err) reject(err); else resolve();
    };
    const sock = net.createConnection({ host, port });
    const timer = setTimeout(() => finish(new Error('printer jaringan tidak merespons (' + host + ':' + port + ')')), timeoutMs);
    sock.on('error', e => finish(new Error('gagal konek printer jaringan ' + host + ':' + port + ': ' + e.message)));
    sock.on('connect', () => {
      sock.end(Buffer.from(bytes), () => finish());
    });
  });
}

/** Kirim byte ke COM port Bluetooth Windows (printer harus sudah di-pair dan punya COM port). */
export function sendBluetoothPrinter(bytes, { com, baud = 9600, timeoutMs = 10000 }) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(new Error('printer Bluetooth via COM hanya didukung di server Windows'));
    }
    if (!/^COM\d{1,3}$/.test(String(com || ''))) return reject(new Error('COM port tidak valid'));
    const b64 = Buffer.from(bytes).toString('base64');
    const script = [
      "$ErrorActionPreference='Stop'",
      `$p=New-Object System.IO.Ports.SerialPort('${com}',${Number(baud) || 9600},'None',8,'One')`,
      'try {',
      '  $p.DtrEnable=$true; $p.RtsEnable=$true',
      '  $p.Open()',
      `  $b=[Convert]::FromBase64String('${b64}')`,
      '  $p.Write($b,0,$b.Length)',
      '  Start-Sleep -Milliseconds 500',
      '} finally { if ($p.IsOpen) { $p.Close() } }',
    ].join('; ');
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    } catch (e) {
      return reject(new Error('gagal menjalankan PowerShell: ' + e.message));
    }
    let stderr = '';
    let done = false;
    const finish = err => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve();
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch (e) { /* proses sudah selesai */ }
      finish(new Error('printer Bluetooth tidak merespons (' + com + ')'));
    }, timeoutMs);
    child.stderr.on('data', d => { stderr += d.toString(); });
    child.on('error', e => finish(new Error('gagal akses ' + com + ': ' + e.message)));
    child.on('close', code => {
      if (code === 0) return finish();
      const msg = stderr.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || ('kode keluar ' + code);
      finish(new Error('gagal kirim ke ' + com + ': ' + msg));
    });
  });
}

export function sendToPrinter(cfg, bytes) {
  if (cfg.mode === 'bluetooth') return sendBluetoothPrinter(bytes, { com: cfg.com, baud: cfg.baud });
  return sendNetworkPrinter(bytes, { host: cfg.host, port: cfg.port });
}
