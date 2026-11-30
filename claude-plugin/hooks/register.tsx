import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BefikrStatus } from '../types'

const status = atom({ plugin: 'befikr', key: 'status' } as const, null)
const offline = atom({ plugin: 'befikr', key: 'offline' } as const, false)
const seen = atom({ plugin: 'befikr', key: 'seen' } as const, [])
const isHidden = atom({ plugin: 'befikr', key: 'isHidden' } as const, false)
const report = atom({ plugin: 'befikr', key: 'report' } as const, null)

const PANE = 'befikr-report'
const POLL_MS = 20_000

function statusLine(s: BefikrStatus): string {
  const urgent = s.alerts.find(a => a.level === 'urgent')
  if (urgent) return `Befikr ⚠ ${s.parent}: ${urgent.title}`
  if (s.alerts.length) return `Befikr · ${s.parent}: ${s.alerts.length} to look at`
  return `Befikr · ${s.parent}: no alerts${s.lastSpokeAgo ? `, spoke ${s.lastSpokeAgo}` : ''}`
}

let base = 'http://localhost:3000'
let password = ''

async function call($: EngineInterface, path: string, body?: unknown): Promise<string> {
  const auth: Record<string, string> = password ? { authorization: `Bearer ${password}` } : {}
  const res = await $.http.fetch(`${base}${path}`, body === undefined ? { headers: auth } : {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...auth },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Befikr answered ${res.status}`)
  return res.text
}

async function poll($: EngineInterface) {
  try {
    const s = JSON.parse(await call($, '/api/status?from=claude-code')) as BefikrStatus
    await update($, status, () => s)
    await update($, offline, () => false)
    $.ui.status(statusLine(s))
    const already = await read($, seen)
    const fresh = s.alerts.filter(a => a.level === 'urgent' && !already.includes(a.id))
    if (fresh.length) {
      await update($, seen, list => [...list, ...fresh.map(a => a.id)].slice(-200))
      await update($, isHidden, () => false)
      for (const a of fresh) {
        $.ui.toast(`⚠ ${s.parent}: ${a.title}`)
        void $.ui.notify(`${a.title}. ${a.action}`, { title: `Befikr · ${s.parent}` })
      }
    }
  } catch {
    await update($, offline, () => true)
    $.ui.status(`Befikr: can't reach ${base}`)
  }
}

async function loadReport($: EngineInterface): Promise<string> {
  const md = await call($, '/api/reports/latest?format=md')
  await update($, report, () => md)
  return md
}

async function openReport($: EngineInterface, parent: string) {
  await loadReport($).catch(() => undefined)
  await $.ui.open({ id: PANE, title: `Befikr · ${parent}` })
}

async function ackAndRefresh($: EngineInterface, id: string) {
  await call($, '/api/alerts/ack', { id, by: 'claude-code' }).catch(() => undefined)
  await poll($)
}

async function hide($: EngineInterface) {
  await update($, isHidden, () => true)
}

export const register: Register = (on, options) => {
  base = String((options as { serverUrl?: string }).serverUrl || base).replace(/\/+$/, '')
  password = String((options as { familyPassword?: string }).familyPassword || '')

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'befikr',
      description: "Your parent's latest care report from Befikr (/befikr called: mark urgent alerts handled)",
    })
    await $.tool.register({
      name: 'parent_status',
      description: "Live status of the user's elderly parent from Befikr, the voice care companion she talks to: open alerts (urgent or needing attention, each with what to do), what she said last, and the latest report's headline.",
      isDeferred: false,
    })
    await $.tool.register({
      name: 'parent_report',
      description: "The latest Befikr care report about the user's parent, as markdown: how she is, what she has been up to, medicines taken and missed, BP and sugar readings, what needs attention, things to talk about on the next call, and questions for her doctor.",
      isDeferred: false,
    })
    await $.tool.register({
      name: 'ask_about_parent',
      description: "Answer a question about the user's parent (\"how was her BP this week?\", \"has she been sleeping?\") from Befikr's records of what she said.",
      inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'message_parent',
      description: "Send the user's parent a short message. Befikr reads it aloud on her phone, in her language. Only use when the user asks to send her something, with their words.",
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    })
    await poll($)
    $.clock.every(POLL_MS, () => poll($))
    return next(e)
  })

  on('command.run', { command: 'befikr' }, async ($, e) => {
    try {
      if (String(e.args || '').trim() === 'called') {
        const s = JSON.parse(await call($, '/api/status')) as BefikrStatus
        const urgent = s.alerts.filter(a => a.level === 'urgent')
        for (const a of urgent) await call($, '/api/alerts/ack', { id: a.id, by: 'claude-code' })
        await poll($)
        return { text: urgent.length ? `Marked ${urgent.length} urgent alert${urgent.length > 1 ? 's' : ''} as handled.` : 'No urgent alerts open.' }
      }
      const md = await loadReport($)
      const s = await read($, status)
      const open = s?.alerts.length
        ? `\n\n---\n**Open right now:**\n${s.alerts.map(a => `- ${a.level === 'urgent' ? '⚠ ' : ''}${a.title} → ${a.action}`).join('\n')}`
        : ''
      return { text: md + open }
    } catch {
      return { text: `Befikr isn't reachable at ${base}. Start it with \`docker compose up\`, or set the plugin's server URL in /config.` }
    }
  })

  on('tool.call', { tool: 'mcp__befikr__parent_status' }, async $ => {
    try { return { result: await call($, '/api/status') } } catch { return { deny: `Befikr isn't reachable at ${base}.` } }
  })
  on('tool.call', { tool: 'mcp__befikr__parent_report' }, async $ => {
    try { return { result: await loadReport($) } } catch { return { deny: `Befikr isn't reachable at ${base}.` } }
  })
  on('tool.call', { tool: 'mcp__befikr__ask_about_parent' }, async ($, e) => {
    try {
      const out = JSON.parse(await call($, '/api/ask', { question: String((e as { question?: string }).question || '') }))
      return { result: out.answer as string }
    } catch { return { deny: `Befikr isn't reachable at ${base}.` } }
  })
  on('tool.call', { tool: 'mcp__befikr__message_parent' }, async ($, e) => {
    try {
      await call($, '/api/messages', { text: String((e as { text?: string }).text || ''), from: 'Rohan' })
      return { result: 'Sent. She will hear it read aloud on her phone.' }
    } catch { return { deny: `Befikr isn't reachable at ${base}.` } }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, status)
    if (e.props.hasSurvey || s === null || (await read($, isHidden))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const width = e.props.bodyColumns

    // Never show an old "no alerts" when the server can't be reached.
    if (await read($, offline)) {
      return (
        <Box gap={1} width={width}>
          <Text color="warning">●</Text>
          <Text wrap="truncate">Befikr can't reach {base}, so {s.parent}'s status may be out of date.</Text>
          <Button key="hide" label="Hide" onPress={() => hide($)} />
        </Box>
      )
    }
    const urgent = s.alerts.find(a => a.level === 'urgent')

    if (urgent) {
      return (
        <Box flexDirection="column" width={width}>
          <Text color="error" bold wrap="truncate">⚠ {s.parent}: {urgent.title}</Text>
          <Text wrap="wrap">{urgent.action}</Text>
          <Box gap={1}>
            <Button key="called" label="I've called her" onPress={() => ackAndRefresh($, urgent.id)} />
            <Button key="report" label="Report" onPress={() => openReport($, s.parent)} />
            <Button key="hide" label="Hide" onPress={() => hide($)} />
          </Box>
        </Box>
      )
    }
    if (s.alerts.length) {
      return (
        <Box gap={1} width={width}>
          <Text color="warning">●</Text>
          <Text wrap="truncate">{s.parent}: {s.alerts.length} to look at · {s.alerts[0].title}</Text>
          <Button key="report" label="Report" onPress={() => openReport($, s.parent)} />
          <Button key="hide" label="Hide" onPress={() => hide($)} />
        </Box>
      )
    }
    return (
      <Box gap={1} width={width}>
        <Text color="success">●</Text>
        <Text dimColor wrap="truncate">{s.parent}: no alerts · spoke {s.lastSpokeAgo ?? 'recently'} · next report in {s.nextReportIn}</Text>
        <Button key="hide" label="Hide" onPress={() => hide($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    const md = await read($, report)
    return (
      <Box flexDirection="column">
        {md === null ? <Text dimColor>Loading the latest report…</Text> : <Markdown text={md} />}
      </Box>
    )
  })
}
