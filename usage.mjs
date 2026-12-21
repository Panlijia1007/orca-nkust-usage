import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE = 'https://www.iai.nkust.edu.tw/aihub'
export const USAGE_URL = 'https://www.iai.nkust.edu.tw/new/app/usage'
export const DEFAULT_BUDGET = 12

// The daily budget resets at 00:00 UTC, which is 08:00 in Taiwan (UTC+8).
export const RESET_UTC_HOUR = 0

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

let cachedKey = null
export function readKey() {
  cachedKey ??= lookupKey()
  return cachedKey
}

function lookupKey() {
  if (process.env.IAI_API_KEY) return process.env.IAI_API_KEY
  if (process.platform !== 'win32') return null
  // The worker does not inherit shell variables; on Windows the user-level variable lives in the registry.
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', 'IAI_API_KEY'], {
      encoding: 'utf8',
      windowsHide: true
    })
    return /IAI_API_KEY\s+REG_\w+\s+(\S+)/.exec(out)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * One tiny embeddings call (~1e-8 USD). Spend comes back in a header on success and, once the
 * budget is used up, in the error body. Only the two numbers are kept: that body also names the
 * account, so it is never stored, logged or shown.
 */
export async function probe(now = Date.now()) {
  const key = readKey()
  if (!key) return { ok: false, error: '找不到環境變數 IAI_API_KEY', fetchedAt: now }
  try {
    const res = await fetch(`${BASE}/v1/embeddings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'Embedding', input: 'ping' }),
      signal: AbortSignal.timeout(20000)
    })
    const header = res.headers.get('x-litellm-key-spend')
    if (res.ok && header !== null && Number.isFinite(Number(header))) {
      return { ok: true, spend: Number(header), budget: DEFAULT_BUDGET, over: false, fetchedAt: now }
    }
    return parseBody(await res.text(), res.status, now)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), fetchedAt: now }
  }
}

export function parseBody(body, status, now = Date.now()) {
  const m = /Spend=([\d.]+),\s*Budget=([\d.]+)/.exec(body)
  if (m) return { ok: true, spend: Number(m[1]), budget: Number(m[2]), over: true, fetchedAt: now }
  return { ok: false, error: `HTTP ${status}，無法解析用量`, fetchedAt: now }
}

/** Next reset after `now`, in ms since the epoch. */
export function nextReset(now = Date.now()) {
  const d = new Date(now)
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), RESET_UTC_HOUR)
  return today > now ? today : today + DAY
}

/** Start of the budget day that contains `now`, in ms since the epoch. */
export function dayStart(now = Date.now()) {
  return nextReset(now) - DAY
}

/**
 * `x-litellm-key-spend` is a running total that never resets; the school's page shows spend since
 * the last reset. So the day's spend is the header minus the value seen when the day began.
 * `baseline` is `{ day, spend }`, kept by the caller. The first reading of a new day becomes the
 * baseline, which undercounts only what was spent before this plugin first looked that day.
 * Over-budget readings come from the error body and are returned untouched.
 */
export function applyBaseline(reading, baseline, now = Date.now()) {
  if (!reading.ok || reading.over) return { reading, baseline }
  const day = dayStart(now)
  const base = baseline?.day === day && baseline.spend <= reading.spend ? baseline : { day, spend: reading.spend }
  return { reading: { ...reading, spend: reading.spend - base.spend }, baseline: base }
}

/** "1天 16時", "4時 35分", "41分": the same style Orca uses for its own usage rows. */
export function formatCountdown(ms) {
  const minutes = Math.max(0, Math.ceil(ms / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return `${days}天 ${hours}時`
  if (hours > 0) return `${hours}時 ${mins}分`
  return `${mins}分`
}

/** Local wall-clock time such as "08:00". */
export function formatClock(ms) {
  return new Date(ms).toLocaleTimeString('zh-TW', { hour: "2-digit", minute: "2-digit", hour12: false })
}

function toneFor(pct) {
  return pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'
}

/** What the panel draws. Plain JSON, so it can cross the worker/panel boundary as is. */
export function view(reading, now = Date.now()) {
  const resetAt = nextReset(now)
  const base = { usageUrl: USAGE_URL, resetAt, resetClock: formatClock(resetAt), countdown: formatCountdown(resetAt - now) }
  if (!reading) return { ...base, state: 'loading' }
  if (!reading.ok) return { ...base, state: 'error', error: reading.error, fetchedClock: formatClock(reading.fetchedAt) }
  const pct = (reading.spend / reading.budget) * 100
  return {
    ...base,
    state: 'ok',
    spend: reading.spend,
    budget: reading.budget,
    over: reading.over,
    pct: Math.round(pct),
    left: Math.max(0, reading.budget - reading.spend),
    tone: toneFor(pct),
    fetchedClock: formatClock(reading.fetchedAt)
  }
}

export function formatStatus(reading, now = Date.now()) {
  const v = view(reading, now)
  if (v.state === 'loading') return { text: 'NKUST …', tone: 'neutral', tooltip: '正在讀取 NKUST iAI 用量…' }
  if (v.state === 'error') {
    return { text: 'NKUST ?', tone: 'neutral', tooltip: `讀取失敗：${v.error}\n點擊開啟 NKUST 用量網頁` }
  }
  const over = v.over ? '（已超額，請求會被拒絕）' : ''
  return {
    text: `NKUST $${v.spend.toFixed(2)}/${v.budget} ${v.pct}% · ${v.countdown}`,
    tone: v.tone,
    tooltip:
      `今日已花費 $${v.spend.toFixed(4)}，剩餘 $${v.left.toFixed(2)}${over}\n` +
      `${v.countdown}後重置（每天 ${v.resetClock}）\n點擊開啟 NKUST 用量網頁`
  }
}

// `node usage.mjs` prints the status text once, for a quick check outside Orca.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(formatStatus(await probe()).text)
}
