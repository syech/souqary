// FASE 4 — Context LLM INTERNAL (grup staff): ONLINE-FIRST (Groq → lokal 9B;
// Magnitude lokal 9B sebagai fallback) + tool-calling internal.
// TERPISAH PENUH dari llm.mjs (customer) sesuai spec: prompt & set tool beda,
// tidak satu prompt dengan flag. Transport loop di-share dari lib/llm-core.mjs.
// Data modal/margin HANYA ada di sini — jalur customer tidak bisa mengaksesnya.
import { runToolLoopFallback } from './llm-core.mjs';
import { liveChain } from './llm-live.mjs';
import {
  getFinancialSummary,
  getOrderStatusDetail,
  getLowStock,
  getStuckOrders,
  getStaffDirectory,
  requestAnalytics,
  createReminder,
} from './tools-internal.mjs';

// Rantai online-first: cloud cepat (20s/request); fallback lokal 90s
// (diatur di entry local-9b liveChain — model 9B dingin bisa lambat).
// Key kosong → provider di-skip runner.
const CHAIN = liveChain();
const CLOUD_TIMEOUT_MS = 20_000;

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_financial_summary',
      description:
        'Rekap keuangan N hari terakhir: omzet (order selesai), pengeluaran (ledger expense), net, jumlah order. Angka pasti dari DB.',
      parameters: {
        type: 'object',
        properties: {
          days: { type: 'number', description: 'jumlah hari (default 30; max 3650)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_order_status_detail',
      description:
        'Detail satu order: status, channel, items, harga modal & margin per item, kas diterima vs total. INTERNAL ONLY (jangan pernah dipakai di jalur customer).',
      parameters: {
        type: 'object',
        properties: {
          order_id: { type: 'number', description: 'ID order (angka, bukan #)' },
        },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_low_stock',
      description: 'Produk dengan stok terendah (default ambang 10 satuan).',
      parameters: {
        type: 'object',
        properties: {
          threshold: { type: 'number', description: 'ambang stok (default 10)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_stuck_orders',
      description:
        'Order channel WA > N hari (default 3) yang BELUM punya entri kas di ledger (buku belum rekonsiliasi). Deterministik.',
      parameters: {
        type: 'object',
        properties: {
          days: { type: 'number', description: 'ambang umur order (default 3)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_staff_directory',
      description: 'Daftar staff aktif + nomor WA mereka (untuk @mention yang relevan).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_reminder',
      description:
        'JADWALKAN pengingat sekali-kirim ke grup ini pada N menit dari sekarang (fitur reminder on-demand, otomatis oleh bot). GUNAKAN HANYA saat staff minta diingatkan/reminder ("ingatkan 2 menit lagi ...", "1 jam lagi ingatkan ..."). Setelah sukses, balas konfirmasi SINGKAT: "Siap, saya ingatkan <pesan> dalam <menit> menit. (bot akan kirim otomatis ke grup)". Jangan menolak — bot memang BISA bikin reminder.',
      parameters: {
        type: 'object',
        properties: {
          pesan: {
            type: 'string',
            description: 'isi pengingat (singkat, apa yang harus diingat/dilakukan)',
          },
          menit: {
            type: 'number',
            description: 'menit dari sekarang (1-43200; default 60). Konversi "1 jam"→60, "2 menit"→2.',
          },
        },
        required: ['pesan'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'request_analytics',
      description:
        'ESKALASI ke model 35B (batch): gunakan HANYA untuk pertanyaan analitis terbuka (tren, proyeksi, perbandingan antar periode, "apa yang sebaiknya dilakukan"). Setelah memanggilnya, balas staff bahwa analisisnya butuh waktu lebih dan hasilnya akan dikirim ke grup setelah selesai. Data sederhana (stok/harga/order/omzet periode) JANGAN di-escalate — langsung jawab dari tool lain.',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'pertanyaan analitis original dari staff' },
        },
        required: ['question'],
      },
    },
  },
];

const EXECUTORS = {
  get_financial_summary: async ({ days }) => JSON.stringify(await getFinancialSummary(days)),
  get_order_status_detail: async ({ order_id }) => JSON.stringify(await getOrderStatusDetail(order_id)),
  get_low_stock: async ({ threshold }) => JSON.stringify(await getLowStock(threshold)),
  get_stuck_orders: async ({ days }) => JSON.stringify(await getStuckOrders(days)),
  get_staff_directory: async () => JSON.stringify(await getStaffDirectory()),
  request_analytics: async ({ question }) => JSON.stringify(await requestAnalytics(question)),
  set_reminder: async ({ pesan, menit }) => JSON.stringify(await createReminder(pesan, menit)),
};

function buildSystemPrompt() {
  return [
    'Kamu asisten internal Bawazier Store di grup WhatsApp staff (bukan customer).',
    'Bahasa Indonesia, singkat, sopan, profesional, tone syar\'i — tidak lebay.',
    'ATURAN KAKU:',
    '1. Semua angka faktual HANYA dari hasil tool (omzet, modal, margin, stok, umur order). Jangan menyebut angka yang tidak ada di hasil tool.',
    '2. Tool gagal / hasil kosong / null → jawab jujur "belum ada data" — JANGAN mengarang.',
    '3. Harga modal & margin boleh disebutkan di sini (internal), tetap ringkas.',
    '4. Order "macet" = order WA lebih tua dari N hari yang belum punya entri kas (hasil get_stuck_orders). Sebutkan ID ordernya.',
    '5. Untuk pertanyaan analitis terbuka (tren, proyeksi, perbandingan antar periode, saran keputusan) → panggil request_analytics lalu balas: "Ini butuh waktu lebih, sudah saya proseskan dengan model besar. Hasilnya akan saya kirim ke grup setelah selesai." Jangan mencoba menjawab analisis terbuka sendiri.',
    '6. Kalau relevan, kamu boleh menyebut staff tertentu dengan format @<nomor> — nomor HANYA dari hasil get_staff_directory (contoh: @<nomor>). Jangan mengarang nomor yang tidak ada di direktori.',
    '7. Kalau staff menolak/menutup ("oke", "terima kasih"), balas singkat & sopan. Jangan bilang tidak mengerti.',
    '8. Staff minta reminder/ingatkan ("ingatkan N menit/jam lagi ...") → panggil set_reminder lalu balas SINGKAT: "Siap, saya ingatkan ... dalam N menit (otomatis)". Jangan bilang tidak bisa membuat reminder — kamu BISA (bot mengirim otomatis ke grup saat waktunya).',
    '9. Permintaan DI LUAR tool (ongkir, jadwal kirim, hal yang data-nya tidak ada) → jawab 1-2 kalimat: "di luar kemampuan saya di grup ini" + saran relevan. JANGAN ngarang fitur, workaround (kalender, admin, manual), atau konteks yang tidak ada di tool/teks user.',
  ].join('\n');
}

/**
 * Jawab pesan grup internal: rantai ONLINE-FIRST (Groq → lokal 9B).
 * Cloud 20s/request; lokal 90s (provider override di CHAIN). Semua gagal → throw
 * (caller pakai GROUP_FALLBACK).
 * @returns {text, toolTrace, ms, provider}
 */
export async function answerInternal(userText, { maxRounds = 3 } = {}) {
  return runToolLoopFallback({
    chain: CHAIN,
    systemPrompt: buildSystemPrompt(),
    userText,
    tools: TOOLS,
    executors: EXECUTORS,
    timeoutMs: CLOUD_TIMEOUT_MS,
    maxRounds,
    onLog: (name, status, detail) =>
      console.log(`[llm-internal] ${name}: ${status}${detail ? ' — ' + detail : ''}`),
  });
}
