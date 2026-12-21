import { atom, plugin, read, set, Badge, Callout, Heading, IconButton, Link, Progress, Row, Skeleton, Stack, Text } from 'orca'
import type { PanelContext } from 'orca'

// Mirrors `view()` in usage.mjs; the worker does all the work and this panel only draws it.
type View = {
  state: 'loading' | 'ok' | 'error'
  usageUrl: string
  resetAt: number
  resetClock: string
  countdown: string
  fetchedClock?: string
  spend?: number
  budget?: number
  pct?: number
  left?: number
  over?: boolean
  tone?: 'success' | 'warning' | 'danger'
  error?: string
}

const view = atom<View | null>('view', null)
const busy = atom('busy', false)

async function load(name: 'usage.get' | 'usage.refresh') {
  set(busy, true)
  try {
    set(view, (await plugin.request(name, undefined, { timeoutMs: 30000 })) as View)
  } catch (e) {
    const prev = read(view)
    set(view, {
      state: 'error',
      error: e instanceof Error ? e.message : String(e),
      usageUrl: prev?.usageUrl ?? 'https://www.iai.nkust.edu.tw/new/app/usage',
      resetAt: prev?.resetAt ?? 0,
      resetClock: prev?.resetClock ?? '',
      countdown: prev?.countdown ?? ''
    })
  } finally {
    set(busy, false)
  }
}

export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(plugin.on('usage.changed', (v) => set(view, v as View)))
  void load('usage.get')
}

export default function Panel() {
  const v = read(view)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading level={2}>NKUST iAI 今日用量</Heading>
        <IconButton icon="refresh" label="重新整理" variant="ghost" size="sm" disabled={read(busy)} onPress={() => void load('usage.refresh')} />
      </Row>
      {v === null || v.state === 'loading' ? (
        <Skeleton shape="text" lines={3} label="讀取用量中" />
      ) : v.state === 'error' ? (
        <Callout tone="warning" title="讀取失敗">
          {v.error}
        </Callout>
      ) : (
        <Stack gap="xs">
          <Row justify="between">
            <Text weight="semibold" size="md">
              ${v.spend!.toFixed(2)} / ${v.budget}
            </Text>
            <Badge tone={v.tone}>{v.pct}%</Badge>
          </Row>
          <Progress label="今日用量" labelHidden value={Math.min(100, v.pct!)} />
          {v.over ? (
            <Callout tone="danger" title="已超額">
              請求會被拒絕，重置後恢復。
            </Callout>
          ) : (
            <Text muted size="sm">
              剩餘 ${v.left!.toFixed(2)}
            </Text>
          )}
        </Stack>
      )}
      {v?.countdown ? (
        <Text size="sm">
          {v.countdown}後重置（每天 {v.resetClock}）
        </Text>
      ) : null}
      {v?.fetchedClock ? (
        <Text muted size="xs">
          更新於 {v.fetchedClock}
        </Text>
      ) : null}
      <Link href={v?.usageUrl ?? 'https://www.iai.nkust.edu.tw/new/app/usage'}>開啟 NKUST 用量網頁</Link>
    </Stack>
  )
}
