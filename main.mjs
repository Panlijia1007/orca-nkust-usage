import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { USAGE_URL, applyBaseline, formatStatus, probe, view } from './usage.mjs'

const BASELINE_FILE = resolve(dirname(fileURLToPath(import.meta.url)), 'data/baseline.json')

function loadBaseline() {
  try {
    return JSON.parse(readFileSync(BASELINE_FILE, 'utf8'))
  } catch {
    return null
  }
}

function saveBaseline(b) {
  try {
    mkdirSync(dirname(BASELINE_FILE), { recursive: true })
    writeFileSync(BASELINE_FILE, JSON.stringify(b))
  } catch {}
}

const PROBE_MS = 5 * 60 * 1000 // ask the API
const TICK_MS = 60 * 1000 // redraw the reset countdown; no network

/** Opens the usage page in the default browser. A worker cannot call `shell.openExternal` (panels only). */
function openUsagePage() {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', USAGE_URL]]
      : process.platform === 'darwin'
        ? ['open', [USAGE_URL]]
        : ['xdg-open', [USAGE_URL]]
  execFile(cmd, args, { windowsHide: true }, () => {})
}

/** @param {import('orca/worker').OrcaWorkerApi} orca */
export default function activate(orca) {
  let last = null
  let inflight = null
  let sig = ''
  let baseline = loadBaseline()

  // Redraws the status bar item and any open panel from the last reading. Cheap: no network.
  const paint = async () => {
    orca.panels.post('usage.changed', view(last))
    const f = formatStatus(last)
    const next = JSON.stringify(f)
    if (next === sig) return f.text
    sig = next
    await orca.host.call('statusBar.update', { id: 'usage', text: f.text, tone: f.tone, tooltip: f.tooltip })
    return f.text
  }

  const refresh = () => {
    inflight ??= probe()
      .then((r) => {
        const a = applyBaseline(r, baseline)
        if (a.baseline !== baseline) saveBaseline(a.baseline)
        baseline = a.baseline
        last = a.reading
        return paint()
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  }

  const guarded = (fn) => () => fn().catch((e) => orca.log(`refresh failed: ${e instanceof Error ? e.message : e}`))

  orca.commands.register('refresh', refresh)
  orca.commands.register('openUsage', () => {
    openUsagePage()
  })
  orca.panels.handle('usage.get', async () => {
    if (!last) await refresh()
    return view(last)
  })
  orca.panels.handle('usage.refresh', async () => {
    await refresh()
    return view(last)
  })

  guarded(refresh)()
  const probeTimer = setInterval(guarded(refresh), PROBE_MS)
  const tickTimer = setInterval(guarded(paint), TICK_MS)
  return {
    dispose: () => {
      clearInterval(probeTimer)
      clearInterval(tickTimer)
    }
  }
}

export function deactivate() {}
