// FASE 3/4 — Transport loop tool-calling LLM (OpenAI-compatible, provider-agnostic).
// HANYA transport: prompt, daftar tool, dan executor DIBAWA oleh caller
// (llm.mjs = context customer; llm-internal.mjs = context internal).
// Spec FASE 4: dua context terpisah — jangan gabungkan jadi satu prompt ber-flag.
// Default provider = Magnitude lokal (perilaku lama); caller bisa override
// baseUrl/apiKey untuk provider lain (Groq/NIM/OpenRouter — lib/llm-live, llm-batch).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
// .env sederhana (konsisten dengan pola FASE 0)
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

const BASE = env.MAGNITUDE_BASE_URL || 'http://127.0.0.1:10100/inference/v1';
const KEY = env.MAGNITUDE_API_KEY;

/**
 * Jalankan chat LLM dengan tool-calling (maks `maxRounds` ronde tool).
 * @param {object} o
 * @param {string} o.model        model ID provider
 * @param {string} [o.baseUrl]    override base URL OpenAI-compatible (default Magnitude)
 * @param {string} [o.apiKey]     override API key (default MAGNITUDE_API_KEY)
 * @param {string} o.systemPrompt system prompt context caller
 * @param {string} o.userText     teks user
 * @param {Array}  o.tools        definisi tool (format OpenAI)
 * @param {Object} o.executors    { namaTool: async (args) => string(JSON hasil) }
 * @param {number} [o.timeoutMs]  timeout per request HTTP
 * @param {number} [o.maxRounds]  maksimum ronde tool-calling
 * @returns {text, toolTrace: [{tool, arg, hasil}], ms}
 */
export async function runToolLoop({ model, baseUrl, apiKey, systemPrompt, userText, history, tools, executors, timeoutMs = 90_000, maxRounds = 3, onDone, maxTokens }) {
  const bUrl = (baseUrl || BASE).replace(/\/+$/, ''); // slash ganda merusak URL
  const bKey = apiKey || KEY;
  if (!bKey) throw new Error('API key provider belum diset di .env');
  if (!model) throw new Error('model belum diset');
  // field `reasoning` hanya dikenal Magnitude; provider cloud OpenAI-compatible bisa menolak
  const isLocal = bUrl === BASE;
  const t0 = Date.now();

  const messages = [
    { role: 'system', content: systemPrompt },
    ...(history || []),
    { role: 'user', content: userText },
  ];

  const toolTrace = [];

  const call = async (body) => {
    const res = await fetch(bUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const text = await res.text();
      const e = new Error(`API ${res.status}: ${text.slice(0, 200)}`);
      e.status = res.status;
      if (res.status === 429) {
        // FASE 16 TUGAS 1: header limit + retry-after utk circuit breaker (cooldown Groq)
        e.retryAfter = res.headers?.get?.('retry-after');
        e.ratelimit = {
          limitRequests: res.headers?.get?.('x-ratelimit-limit-requests') ?? null,
          remainingRequests: res.headers?.get?.('x-ratelimit-remaining-requests') ?? null,
          limitTokens: res.headers?.get?.('x-ratelimit-limit-tokens') ?? null,
          remainingTokens: res.headers?.get?.('x-ratelimit-remaining-tokens') ?? null,
        };
        try { e.ratelimit.message = JSON.parse(text.slice(0, 2000))?.error?.message || null; } catch {}
      }
      throw e;
    }
    return res.json();
  };

  for (let round = 0; round <= maxRounds; round++) {
    const body = { model, messages, tools, temperature: 0.2 };
    if (maxTokens) body.max_completion_tokens = maxTokens; // kurangi reservasi ITPM (Groq)
    if (isLocal) body.reasoning = { effort: 'none' }; // 9B: reasoning OFF (keputusan FASE 0, real-time)
    const data = await call(body);
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('respons LLM kosong');

    // masih mau panggil tool?
    const calls = msg.tool_calls || [];
    if (calls.length === 0) {
      onDone?.({ ms: Date.now() - t0 });
      return { text: msg.content?.trim() || '', toolTrace, ms: Date.now() - t0 };
    }

    if (round === maxRounds) {
      // batasi ronde — paksa jawab dari data yang sudah ada
      messages.push({
        role: 'assistant',
        content: msg.content || '',
        tool_calls: calls,
      });
      messages.push({
        role: 'user',
        content: 'Jawab sekarang dari data di atas. Kalau data tidak cukup, bilang jujur belum ada data.',
      });
      const d2body = { model, messages, temperature: 0.2 };
      if (maxTokens) d2body.max_completion_tokens = maxTokens;
      const d2 = await call(d2body);
      onDone?.({ ms: Date.now() - t0 });
      return { text: d2.choices?.[0]?.message?.content?.trim() || '', toolTrace, ms: Date.now() - t0 };
    }

    // eksekusi tool lokal + catat audit
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
    for (const c of calls) {
      const name = c.function?.name;
      let args = {};
      try { args = JSON.parse(c.function?.arguments || '{}'); } catch {}
      let hasil = 'ERROR: tool tidak dikenal';
      if (executors[name]) {
        try {
          hasil = await executors[name](args);
        } catch (e) {
          hasil = `ERROR: ${e.message}`;
        }
      }
      toolTrace.push({ tool: name, arg: args, hasil });
      messages.push({ role: 'tool', tool_call_id: c.id, content: hasil });
    }
  }
}

/**
 * Limiter konkurensi per nama provider (antrean sederhana) — lonjakan chat
 * tidak boleh menghabiskan rate-limit cloud provider sekaligus.
 */
const limiters = new Map(); // name -> { active, waiters }
export function limiterQueueDepth(name) {
  return limiters.get(name)?.waiters.length ?? 0;
}
/** Hanya untuk test: bersihkan state antrean antar skenario. */
export function resetLimiters() {
  limiters.clear();
}
function acquire(name, limit) {
  let l = limiters.get(name);
  if (!l) { l = { active: 0, waiters: [] }; limiters.set(name, l); }
  if (l.active < limit) { l.active++; return; }
  return new Promise((res) => l.waiters.push(res));
}
function release(name) {
  const l = limiters.get(name);
  if (!l) return;
  const next = l.waiters.shift();
  if (next) next(); // slot di-ambil alih waiter (active tetap)
  else l.active--;
}

/**
 * Jalankan tool loop dengan RANTAI provider + fallback otomatis.
 * Provider dicoba berurutan; gagal (error/timeout/rate-limit 429) → LANGSUNG
 * provider berikutnya, tanpa retry. p.concurrency = batas paralel per provider
 * (antrean). Pemenang dicatat (audit: seberapa sering fallback terjadi).
 * @param {object} o
 * @param {Array}  o.chain  [{ name, baseUrl, apiKey, model, timeoutMs?, concurrency? }]
 * @param {number} [o.timeoutMs] timeout PER provider (bukan total)
 * @param {function} [o.onLog] (providerName, status, detail?) — audit
 * @returns {text, toolTrace, ms, provider}
 */
export async function runToolLoopFallback({ chain, systemPrompt, userText, tools, executors, timeoutMs = 5_000, maxRounds = 3, onLog, history, onDone, guard, afterFail, onError }) {
  const errors = [];
  const q = [...chain];
  for (let i = 0; i < q.length; i++) {
    const p = q[i];
    if (!p.apiKey) {
      onLog?.(p.name, 'skip', 'api key belum diset');
      continue;
    }
    if (p.concurrency) await acquire(p.name, p.concurrency);
    try {
      // provider bisa override timeout sendiri (p.timeoutMs) — mis. cloud 20s, lokal 90s
      const r = await runToolLoop({
        ...p,
        timeoutMs: p.timeoutMs || timeoutMs,
        systemPrompt, userText, tools, executors, maxRounds, history,
        maxTokens: p.maxTokens,
        onDone: onDone ? (m) => onDone({ provider: p.name, queueDepth: limiterQueueDepth(p.name), ...m }) : undefined,
      });
      if(!r.text?.trim())throw new Error('provider tidak mengembalikan teks');
      onLog?.(p.name, 'menjawab');
      // Guard: jawaban online yang tidak bisa dipercaya (mis. butuh angka tapi tanpa tool)
      // ditolak — lanjut ke provider berikutnya, TANPA release-bug.
      if (guard?.(p, r)) {
        onLog?.(p.name, 'guard', r.text?.slice(0, 80));
        if (p.concurrency) release(p.name);
        continue;
      }
      if (p.concurrency) release(p.name);
      return { ...r, provider: p.name };
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`);
      onLog?.(p.name, 'gagal', e.message);
      onError?.(p.name, e);
      if (p.concurrency) release(p.name);
      // routing dinamis: caller boleh mengurutkan ulang sisa provider
      const rest = q.splice(i + 1);
      q.push(...(afterFail?.(p.name, rest) ?? rest));
    }
  }
  throw new Error(`semua provider gagal — ${errors.join(' | ')}`);
}
