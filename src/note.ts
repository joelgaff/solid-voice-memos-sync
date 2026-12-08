// One memo as an Obsidian note. Pure functions, no Obsidian API, so they run
// under `node --test`.

export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours}h`)
  if (hours > 0 || minutes > 0) parts.push(`${minutes}m`)
  parts.push(`${secs}s`)
  return parts.join(" ")
}

export interface Memo {
  id: number
  client_uuid: string
  recorded_at: string
  updated_at: string
  duration: number
  source: string
  title: string | null
  discarded_at: string | null
  transcript: { status: string; body: string | null } | null
  web_url: string
}

export function noteFileName(memo: Memo, timeZone: string): string {
  const local = localParts(memo.recorded_at, timeZone)
  const title = (memo.title ?? "").replace(/[\\/:*?"<>|]/g, "-").replace(/ +/g, " ").trim().slice(0, 80).trim()
  return title ? `${local.date} ${title}.md` : `${local.date} ${local.hour}${local.minute} Voice memo.md`
}

function localParts(iso: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: parts.hour, minute: parts.minute }
}
