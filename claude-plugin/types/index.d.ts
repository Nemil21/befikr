export type BefikrAlert = {
  id: string
  level: 'urgent' | 'attention'
  title: string
  detail: string
  action: string
  when: string
}

export type BefikrStatus = {
  parent: string
  name: string
  city: string
  status: 'green' | 'amber' | 'red'
  lastSpokeAgo: string | null
  lastSaid: { english: string; original: string; when: string } | null
  alerts: BefikrAlert[]
  latestReport: { id: string; headline: string; when: string } | null
  nextReportIn: string
}

declare module 'claude-code' {
  interface PluginState {
    befikr: {
      status: BefikrStatus | null
      offline: boolean
      seen: string[]
      isHidden: boolean
      report: string | null
    }
  }
}
