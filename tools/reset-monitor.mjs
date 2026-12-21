// Logs the NKUST iAI key spend once an hour and flags the moment it drops (= budget reset).
//   node tools/reset-monitor.mjs            loop forever, every 60 minutes
//   node tools/reset-monitor.mjs --once     one probe, then exit
//   node tools/reset-monitor.mjs --minutes 10   custom interval
// Log: data/reset-log.csv (gitignored). The previous reading is taken from the log's last
// line, so it also works when started again or run from a scheduler with --once.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { probe } from '../usage.mjs'

const LOG = resolve(dirname(fileURLToPath(import.meta.url)), '../data/reset-log.csv')
const args = process.argv.slice(2)
const once = args.includes('--once')
const mi = args.indexOf('--minutes')
const minutes = mi >= 0 ? Number(args[mi + 1]) : 60

const tw = (ms) =>
  new Date(ms + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19)

function lastSpend() {
  if (!existsSync(LOG)) return null
  const rows = readFileSync(LOG, 'utf8').trim().split('\n').slice(1)
  for (let i = rows.length - 1; i >= 0; i--) {
    const spend = Number(rows[i].split(',')[3])
    if (rows[i].split(',')[2] === 'ok' && Number.isFinite(spend)) return spend
  }
  return null
}

async function tick() {
  const now = Date.now()
  const prev = lastSpend()
  const r = await probe(now)
  mkdirSync(dirname(LOG), { recursive: true })
  if (!existsSync(LOG)) appendFileSync(LOG, 'utc,taiwan,status,spend,delta,flag\n')
  let line
  if (r.ok) {
    const delta = prev === null ? 0 : r.spend - prev
    const flag = prev !== null && delta < -0.001 ? 'RESET' : ''
    line = [new Date(now).toISOString(), tw(now), 'ok', r.spend, delta.toFixed(6), flag]
    console.log(`${tw(now)} 台灣  spend=${r.spend.toFixed(4)}  Δ=${delta.toFixed(4)} ${flag ? '<<< RESET 偵測到歸零' : ''}`)
  } else {
    line = [new Date(now).toISOString(), tw(now), 'error', '', '', r.error.replace(/,/g, ';')]
    console.log(`${tw(now)} 台灣  失敗：${r.error}`)
  }
  appendFileSync(LOG, line.join(',') + '\n')
}

await tick()
if (!once) setInterval(tick, minutes * 60e3)
