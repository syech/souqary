// FASE 11 — AI client LIVE (chat WA real-time) + fallback provider otomatis.
// Rantai default: Groq → NIM → lokal Magnitude (Qwen 9B). Gemini DIHAPUS default
// (privasi: free tier training data) — opt-in dengan LIVE_ALLOW_GEMINI=true.
// Semua OpenAI-compatible → SATU transport (llm-core.runToolLoopFallback).
// Tools & prompt dibawa caller (llm.mjs, context customer) dan dipakai
// IDENTIK di semua provider — didefinisikan sekali, bukan per provider.
// 429/timeout dari Groq → LANGSUNG NIM; 429/timeout NIM → LANGSUNG lokal,
// TANPA retry. Groq & lokal dibatasi konkurensi via antrean (bounded queue
// lokal: full → jawaban fallback jujur, tidak menggantung).
// Jawaban chit-chat (tanpa tool call) di-cache fuzzy 5 menit — jawaban stok/
// harga/ongkir SELALU lewat tool sehingga TIDAK PERNAH di-cache (fresh DB).
// Privasi NIM live: yang dikirim hanya pertanyaan + tool schema + riwayat
// tercap (LIVE_HISTORY_MAX_MESSAGES) — tidak ada WA/nama/riwayat beli.
import fs from 'node:fs';
import path from 'node:path';
import { runToolLoopFallback, limiterQueueDepth } from './llm-core.mjs';
import { nimProvider } from './llm-batch.mjs';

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

export const LIVE_TIMEOUT_MS = 5_000;
/** Timeout lokal 9B di chain live: 90s (model lokal dingin/berat; sama dgn llm-internal). */
export const LOCAL_9B_TIMEOUT_MS = 90_000;
/** Gemini live: OFF default (privasi). LIVE_ALLOW_GEMINI=true untuk opt-in. */
export const GEMINI_ENABLED = env.LIVE_ALLOW_GEMINI === 'true';
/** Batas paralel request Groq (antrean; default 2). */
export const GROQ_CONCURRENCY = Number(env.GROQ_MAX_CONCURRENT) || 2;
/** Batas paralel lokal 9B (antrean; default 2) — flake overload hilang. */
export const LOCAL_9B_MAX_CONCURRENCY = Number(env.LOCAL_9B_MAX_CONCURRENCY) || 4; // FASE 16 TUGAS 3: 2→4 (skala mock: 4 stabil, wall -49%)
/** Antrean lokal berbatas: >N menunggu → fallback jujur, tidak menggantung. */
export const LOCAL_MAX_QUEUE = Number(env.LOCAL_MAX_QUEUE) || 20;
/** Riwayat chat live: hanya N pesan terakhir yang dikirim (hemat token ITPM). */
export const LIVE_HISTORY_MAX_MESSAGES = Number(env.LIVE_HISTORY_MAX_MESSAGES) || 5;
/** NIM layer live: ON default; LIVE_ALLOW_NIM=false → rantai kembali Groq → lokal. */
export const NIM_LIVE_ENABLED = env.LIVE_ALLOW_NIM !== 'false';
/** Timeout NIM live (customer-facing): lebih pendek dari batch (30s+). */
export const NIM_LIVE_TIMEOUT_MS = Number(env.NIM_LIVE_TIMEOUT_MS) || 25_000; // FASE 16 TUGAS 2: 8s → 25s (NIM multi-round tool loop butuh waktu; free endpoint shared)
/** Guard TUGAS 1: pertanyaan butuh ANGKA (stok/harga/ongkir/paket) tidak boleh dijawab
 *  provider online TANPA tool_call — hasil tool (fresh DB) satu-satunya sumber angka. */
export const NUMERIC_QUESTION_RE = /\b(stok|harga|berapa|total|ongkir|biaya|kirim|paket)\b/i;
export function needsNumbers(text) { return NUMERIC_QUESTION_RE.test(String(text || '')); }
/** Groq menghitung prompt + max_completion_tokens sebagai reservasi ITPM —
 *  kunci 429 kronis: ITPM 7000 vs prompt+tools ~634 → cap 768 (bukan 1536)
 *  = reservasi ~1.400 tok/req → ~5 req/menit (2.3x lebih banyak dari ~2).
 *  Jawaban fuzzy <300 token — 768 masih 2.5x cukup. Naikkan ke 1024
 *  via .env (GROQ_MAX_COMPLETION_TOKENS) kalau ada jawaban terpotong. */
export const GROQ_MAX_COMPLETION_TOKENS = Number(env.GROQ_MAX_COMPLETION_TOKENS || '768');
export const NIM_MAX_COMPLETION_TOKENS = Number(env.NIM_MAX_COMPLETION_TOKENS) || 1536;
/** Model NIM live — bisa lebih cepat/kecil dari NIM_MODEL (batch tak terpengaruh).
 *  A/B FASE 15: p95 terendah dgn 13/13 cocok DB → default ini + sisanya di fallback. */
export const NIM_LIVE_MODEL = env.NIM_LIVE_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';
/** Model NIM berikutnya saat NIM_LIVE_MODEL gagal (berurutan, dipisah koma) → baru lokal. */
export const NIM_LIVE_FALLBACK_MODELS = (env.NIM_LIVE_FALLBACK_MODELS || '').split(',').map((s) => s.trim()).filter(Boolean);
/** TUGAS 2: groq gagal + antrean lokal < N → bypass NIM, langsung lokal cepat
 *  (~2s vs ~10s NIM). Default 2 = 2 slot lokal kosong saat groq gagal. */
export const LOCAL_FAST_PATH_MAX = Number(env.LOCAL_FAST_PATH_MAX || '2'); // 0 valid (matikan fast path)
/** FASE 16 TUGAS 1: Groq = bonus fast path, BUKAN andalan (RPD 100/hari free tier).
 *  429/kuota habis → cooldown N ms; selama itu Groq tak dipanggil (skip hemat kuota). */
export const GROQ_COOLDOWN_MS = Number(env.GROQ_COOLDOWN_MS || '60000');

/** Rantai prioritas live. Entry tanpa apiKey di-skip runner (fallback otomatis). */
export function liveChain() {
  const chain = [
    {
      name: 'groq',
      baseUrl: env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      apiKey: env.GROQ_API_KEY,
      model: env.GROQ_MODEL || 'qwen/qwen3.8-27b',
      concurrency: GROQ_CONCURRENCY,
      maxTokens: GROQ_MAX_COMPLETION_TOKENS,
    },
  ];
  if (NIM_LIVE_ENABLED) {
    const nimLive = (name, model) => ({ ...nimProvider(), name, model, timeoutMs: NIM_LIVE_TIMEOUT_MS, maxTokens: NIM_MAX_COMPLETION_TOKENS });
    chain.push(nimLive('nim', NIM_LIVE_MODEL));
    NIM_LIVE_FALLBACK_MODELS.forEach((m, i) => chain.push(nimLive(`nim-${i + 2}`, m)));
  }
  if (GEMINI_ENABLED) {
    chain.push({
      name: 'gemini-flash',
      baseUrl: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL_FLASH || 'gemini-3.5-flash-lite',
    });
  }
  if (process.env.POS_CLOUD_ONLY !== '1') chain.push({
    name: 'local-9b',
    baseUrl: env.MAGNITUDE_BASE_URL || 'http://127.0.0.1:10100/inference/v1',
    apiKey: env.MAGNITUDE_API_KEY,
    model: env.MODEL_9B,
    concurrency: LOCAL_9B_MAX_CONCURRENCY, // T3: semaphore lokal seperti Groq
    timeoutMs: LOCAL_9B_TIMEOUT_MS, // lokal tak ikut 5s cloud — 9B dingin bisa >5s
  });
  return chain;
}

// ------------------------------------------------------------------
// Cache fuzzy jawaban NON-TRANSAKSIONAL (chit-chat) — TTL 5 menit.
// Jawaban yang memakai tool (stok/harga/ongkir) TIDAK pernah masuk cache:
// toolTrace kosong = aman di-cache; invalidasi stok otomatis karena fresh.
// ------------------------------------------------------------------
const CACHE_TTL_MS = 5 * 60_000;
export const liveCache = new Map(); // cacheKeyFor(text) -> { text, at }

/** Kunci cache: normalisasi (case/punctuation/@mention) + hash djb2. */
export function cacheKeyFor(userText) {
  const norm = String(userText || '')
    .toLowerCase()
    .replace(/@\S+/g, ' ') // token mention = noise
    .replace(/[^a-z0-9 ]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let h = 5381;
  for (let i = 0; i < norm.length; i++) h = (h * 33 + norm.charCodeAt(i)) >>> 0;
  return norm + ':' + h.toString(36);
}

export function clearLiveCache() { liveCache.clear(); }

/** Log alasan fallback (audit): "[llm-live] groq 429 → nim" dsb. */
function logFor(chain, name, status, detail) {
  if (status === 'guard') {
    console.log('[llm-live] guard: butuh angka tanpa tool_calls → fallback lokal');
    return;
  }
  if (status === 'gagal') {
    // groq + NIM aktif: log routing dinamis (fast path/sibuk) dicetak afterFail — hindari duplikat
    if (name === 'groq' && NIM_LIVE_ENABLED) return;
    const d = String(detail || '');
    const reason = /429/.test(d) ? '429' : /timed out|aborted|timeout/i.test(d) ? 'timeout' : 'gagal';
    const i = chain.findIndex((p) => p.name === name);
    const next = chain[i + 1]?.name ?? 'semua gagal';
    console.log(`[llm-live] ${name} ${reason} → ${next}`);
    return;
  }
  console.log(`[llm-live] ${name}: ${status}${detail ? ' — ' + detail : ''}`);
}

const LOCAL_LATENCY_LOG = path.join(ROOT, 'logs', 'local-latency.log');
const GROQ_429_LOG = path.join(ROOT, 'logs', 'groq-429.log');
/** Ukur latency jawaban lokal: 1 baris JSON per request (p95 bisa dipantau). */
function logLocalLatency(provider, ms, queueDepth) {
  try {
    fs.mkdirSync(path.dirname(LOCAL_LATENCY_LOG), { recursive: true });
    fs.appendFileSync(LOCAL_LATENCY_LOG, `${new Date().toISOString()} ${JSON.stringify({ provider, ms, queueDepth })}\n`);
  } catch (e) {
    console.warn('[llm-live] log latency tidak tertulis:', e.message);
  }
}

// ------------------------------------------------------------------
// FASE 16 TUGAS 1 — circuit breaker Groq: 429/kuota habis → cooldown,
// request berikutnya LOMPAT Groq (hemat RPD 100/hari free tier, tak
// membuang 429 sia-sia tiap chat). Groq sukses → cooldown clear.
// ------------------------------------------------------------------
let groqCooldownUntil = 0;
export function getGroqCooldownUntil() { return groqCooldownUntil; }
export function isGroqInCooldown() { return Date.now() < groqCooldownUntil; }
export function clearGroqCooldown() { groqCooldownUntil = 0; }

/** Log header 429 Groq (audit kuota): 1 baris JSON + header limit + retry-after. */
function logGroq429(e) {
  try {
    fs.mkdirSync(path.dirname(GROQ_429_LOG), { recursive: true });
    fs.appendFileSync(GROQ_429_LOG, `${new Date().toISOString()} ${JSON.stringify({
      ...(e.ratelimit || {}),
      retryAfter: e.retryAfter || null,
      message: e.message.slice(0, 200),
    })}\n`);
  } catch (err) {
    console.warn('[llm-live] log groq-429 tidak tertulis:', err.message);
  }
}

/** 429 → cooldown: default GROQ_COOLDOWN_MS; retry-after (detik) lebih besar → ikut. */
function setGroqCooldown(e) {
  logGroq429(e);
  let ms = GROQ_COOLDOWN_MS;
  const ra = Number(e.retryAfter);
  if (Number.isFinite(ra) && ra * 1000 > ms) ms = ra * 1000;
  groqCooldownUntil = Date.now() + ms;
  console.log(`[llm-live] groq 429 → cooldown ${Math.round(ms / 1000)}s`);
}

/**
 * Jawab teks user dengan rantai live + fallback (+cache chit-chat).
 * systemPrompt/tools/executors dibawa caller (llm.mjs). Riwayat (opsional)
 * hanya N pesan terakhir (LIVE_HISTORY_MAX_MESSAGES) yang dikirim ke provider.
 * Return {text, toolTrace, ms, provider}; throw bila SEMUA provider gagal
 * (caller live punya fallback teksnya sendiri).
 */
export async function answerLive({ systemPrompt, userText, history, historyLimit = LIVE_HISTORY_MAX_MESSAGES, tools, executors, timeoutMs = LIVE_TIMEOUT_MS, maxRounds = 3 }) {
  let chain = liveChain();
  // FASE 16 TUGAS 1: Groq dalam cooldown → skip (tak buang kuota), jalur
  // berikutnya sesuai routing final: lokal longgar → fast path, sibuk → NIM.
  if (chain.some((p) => p.name === 'groq') && isGroqInCooldown()) {
    console.log('[llm-live] groq cooldown aktif → skip');
    chain = chain.some(p=>p.name==='local-9b') && limiterQueueDepth('local-9b') < LOCAL_FAST_PATH_MAX
      ? chain.filter((p) => p.name === 'local-9b')
      : chain.filter((p) => p.name !== 'groq');
  }
  // antrean lokal penuh → jawaban fallback jujur (tak di-cache: toolTrace tak kosong)
  if (limiterQueueDepth('local-9b') >= LOCAL_MAX_QUEUE) {
    logFor(chain, 'local-9b', 'antrean penuh → fallback');
    return { text: 'Mohon maaf, sedang ramai — mohon ditunggu sebentar ya.', toolTrace: ['queue-full'], ms: 0, provider: 'fallback-ramai' };
  }
  const key = cacheKeyFor(userText);
  const hit = !history?.length && liveCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    logFor(chain, 'cache', 'hit');
    return { text: hit.text, toolTrace: [], ms: 0, provider: 'cache' };
  }
  const cappedHistory = history?.slice(-Math.min(20,historyLimit));
  const r = await runToolLoopFallback({
    chain, systemPrompt, userText, tools: tools || [], executors: executors || {},
    timeoutMs, maxRounds, history: cappedHistory,
    onLog: (n, s, d) => logFor(chain, n, s, d),
    onDone: (info) => { if (info.provider === 'local-9b') logLocalLatency('local-9b', info.ms, info.queueDepth); },
    // TUGAS 1: jawaban online tanpa tool untuk soal angka = tidak dipercaya → provider berikutnya
    guard: (p, r) => p.name !== 'local-9b' && needsNumbers(userText) && r.toolTrace.length === 0,
    // FASE 16 TUGAS 1: 429 Groq → log header + circuit breaker (cooldown)
    onError: (n, e) => { if (n === 'groq' && e.status === 429) setGroqCooldown(e); },
    // TUGAS 2: groq gagal + antrean lokal longgar → bypass NIM, langsung lokal cepat
    afterFail: (failed, rest) => {
      if (failed !== 'groq' || !rest.some((p) => p.name === 'nim')) return rest;
      if (rest.some(p=>p.name==='local-9b') && limiterQueueDepth('local-9b') < LOCAL_FAST_PATH_MAX) {
        console.log('[llm-live] groq 429 → lokal (fast path)');
        return rest.filter((p) => p.name === 'local-9b');
      }
      console.log('[llm-live] groq 429 → nim (lokal sibuk)');
      return rest;
    },
  });
  if (r.provider === 'groq') clearGroqCooldown(); // Groq sehat lagi → breaker reset
  // hanya cache jawaban tanpa tool (non-transaksional) — angka stok/harga selalu fresh
  if (!history?.length && r.text && r.toolTrace.length === 0) liveCache.set(key, { text: r.text, at: Date.now() });
  return r;
}
