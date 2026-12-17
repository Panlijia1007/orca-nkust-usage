import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatCountdown, formatStatus, nextReset, parseBody, view } from '../usage.mjs'

const utc = (iso) => Date.parse(iso)

test('nextReset is the coming 00:00 UTC (08:00 in Taiwan)', () => {
  assert.equal(nextReset(utc('2026-12-17T19:25:00Z')), utc('2026-12-18T00:00:00Z'))
  assert.equal(nextReset(utc('2026-12-18T00:00:01Z')), utc('2026-12-19T00:00:00Z'))
  assert.equal(nextReset(utc('2026-12-31T23:59:59Z')), utc('2027-01-01T00:00:00Z'))
})

test('nextReset at the exact reset moment waits a full day', () => {
  assert.equal(nextReset(utc('2026-12-18T00:00:00Z')), utc('2026-12-19T00:00:00Z'))
})

test('formatCountdown matches the style of Orca usage rows', () => {
  assert.equal(formatCountdown(41 * 60_000), '41分')
  assert.equal(formatCountdown(4 * 3_600_000 + 35 * 60_000), '4時 35分')
  assert.equal(formatCountdown(16 * 3_600_000 + 1), '16時 1分')
  assert.equal(formatCountdown(24 * 3_600_000), '1天 0時')
  assert.equal(formatCountdown(-5), '0分')
})

test('parseBody reads spend and budget from the over-budget error and nothing else', () => {
  const body = '{"error":{"message":"ExceededBudget: User=X over budget. Spend=12.060773609, Budget=12.0"}}'
  const r = parseBody(body, 422, 1)
  assert.deepEqual(r, { ok: true, spend: 12.060773609, budget: 12, over: true, fetchedAt: 1 })
  assert.ok(!JSON.stringify(r).includes('User='))
})

test('parseBody on an unknown body fails without echoing it', () => {
  const r = parseBody('secret-ish body', 500, 1)
  assert.equal(r.ok, false)
  assert.ok(!r.error.includes('secret-ish'))
})

test('formatStatus over budget shows the danger tone, percent and countdown', () => {
  const now = utc('2026-12-17T19:25:00Z')
  const f = formatStatus({ ok: true, spend: 12.060773609, budget: 12, over: true, fetchedAt: now }, now)
  assert.equal(f.text, 'NKUST $12.06/12 101% · 4時 35分')
  assert.equal(f.tone, 'danger')
  assert.match(f.tooltip, /已超額/)
})

test('formatStatus tones by percent', () => {
  const now = utc('2026-12-17T01:00:00Z')
  const tone = (spend) => formatStatus({ ok: true, spend, budget: 12, over: false, fetchedAt: now }, now).tone
  assert.equal(tone(1), 'success')
  assert.equal(tone(9.6), 'warning')
  assert.equal(tone(12), 'danger')
})

test('view carries the countdown and clock strings the panel draws', () => {
  const now = utc('2026-12-17T19:25:00Z')
  const v = view({ ok: true, spend: 3, budget: 12, over: false, fetchedAt: now }, now)
  assert.equal(v.state, 'ok')
  assert.equal(v.pct, 25)
  assert.equal(v.left, 9)
  assert.equal(v.countdown, '4時 35分')
  assert.equal(v.resetAt, utc('2026-12-18T00:00:00Z'))
  assert.match(v.resetClock, /^\d{2}:\d{2}$/)
  assert.match(v.fetchedClock, /^\d{2}:\d{2}$/)
})

test('view reports loading and error states', () => {
  assert.equal(view(null).state, 'loading')
  const v = view({ ok: false, error: 'boom', fetchedAt: 5 })
  assert.equal(v.state, 'error')
  assert.equal(v.error, 'boom')
  assert.equal(formatStatus({ ok: false, error: 'boom', fetchedAt: 5 }).text, 'NKUST ?')
})
