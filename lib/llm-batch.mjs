// FASE 11 — AI client BATCH (job terjadwal: draft outreach / prospect / konten IG).
// Rantai per sensitivity (NIM = NVIDIA, selalu utama; assertFreeModel tetap):
//   sensitive=false (konten IG):  nim → openrouter-free → template
//   sensitive=true  (nama/WA/riwayat customer, prospek agen):
//                              nim → local-35b → template  — TIDAK PERNAH OpenRouter
// Prinsip aman: modul ini HANYA menyusun teks draft. Output selalu masuk tabel
// terkait sebagai 'pending' (outreach_queue / ig outbox) — TIDAK pernah
// auto-kirim/auto-post; approval manusia tetap pager utama.
// Crash-safe: semua provider gagal → null → caller pakai template deterministik;
// tiap fallback tercatat per baris di logs/batch-template-fallback.log
// (hitung per hari = jumlah baris tanggal itu).
import fs from 'node:fs';
import path from 'node:path';
import { runToolLoopFallback } from './llm-core.mjs';

const ROOT = process.cwd();
function loadEnv(file) {
  const out = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return out;
}
const env = { ...loadEnv(path.join(ROOT, '.env')), ...process.env };

export const BATCH_TIMEOUT_MS = 30_000;
const FALLBACK_LOG = path.join(ROOT, 'logs', 'batch-template-fallback.log');

/** Guard biaya: OpenRouter hanya boleh model ":free" (spec batch gratis). */
export function assertFreeModel(model) {
  if (!String(model).endsWith(':free')) {
    throw new Error(`OPENROUTER_MODEL wajib berakhiran ":free" (batch = gratis): ${model}`);
  }
  return model;
}

/**
 * Entry provider NIM (NVIDIA) — dipakai chain batch (timeout 120s/.env) dan
 * layer live (timeout override oleh caller, default 8s). Satu sumber config
 * (NIM_API_KEY/NIM_BASE_URL/NIM_MODEL) supaya tidak terduplikasi.
 */
export function nimProvider() {
  return {
    name: 'nim',
    baseUrl: env.NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1',
    apiKey: env.NIM_API_KEY,
    model: env.NIM_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
    // 30s = default (spec); NIM_TIMEOUT_MS di .env memberi headroom
    // (draft nyata terukur ~29s).
    timeoutMs: Number(env.NIM_TIMEOUT_MS) || 30_000,
  };
}

/**
 * Rantai prioritas batch. sensitive=true = draft menyentuh data customer
 * (nama, WA, riwayat beli, teks DM/prospek) → hanya NIM + lokal 35B;
 * OpenRouter :free (konten 3rd-party bisa dipakai pihak lain) DILARANG.
 */
export function batchChain({ sensitive = false } = {}) {
  if (sensitive) {
    if(process.env.POS_CLOUD_ONLY==='1')return [nimProvider()];
    // lokal 35B diberi timeout lebih longgar (model besar dingin bisa lambat)
    return [
      nimProvider(),
      {
        name: 'local-35b',
        baseUrl: env.MAGNITUDE_BASE_URL || 'http://127.0.0.1:10100/inference/v1',
        apiKey: env.MAGNITUDE_API_KEY,
        model: env.MODEL_35B,
        timeoutMs: 120_000,
      },
    ];
  }
  return [
    nimProvider(),
    {
      name: 'openrouter-free',
      baseUrl: env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
      apiKey: env.OPENROUTER_API_KEY,
      model: assertFreeModel(env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-lightning:free'),
    },
  ];
}

const onLog = (name, status, detail) =>
  console.log(`[llm-batch] ${name}: ${status}${detail ? ' — ' + detail : ''}`);

/** Rekam 1 baris tiap draft jatuh ke template deterministik (audit harian). */
export function logTemplateFallback(sensitive = false, detail = '') {
  const line = `${new Date().toISOString()} | sensitive=${sensitive ? 1 : 0} | semua provider gagal → template${detail ? ` (${detail})` : ''}\n`;
  try {
    fs.mkdirSync(path.dirname(FALLBACK_LOG), { recursive: true });
    fs.appendFileSync(FALLBACK_LOG, line);
  } catch (e) {
    console.warn('[llm-batch] log fallback tidak tertulis:', e.message);
  }
}

/**
 * Draft batch via rantai (NIM → OpenRouter :free ATAU NIM → lokal 35B bila
 * sensitive). Return {text, provider} ATAU null bila semua provider gagal
 * (fallback dicatat, lalu caller pakai template — batch tidak pernah mati).
 */
export async function runBatchDraft({
  systemPrompt,
  userText,
  tools = [],
  executors = {},
  timeoutMs = BATCH_TIMEOUT_MS,
  maxRounds = 1,
  sensitive = false,
}) {
  try {
    return await runToolLoopFallback({ chain: batchChain({ sensitive }), systemPrompt, userText, tools, executors, timeoutMs, maxRounds, onLog });
  } catch (e) {
    onLog('chain', 'gagal', e.message);
    logTemplateFallback(sensitive, e.message);
    return null;
  }
}
