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

export const BLOCK_START = "<!-- solid-voice-memos:start -->"
export const BLOCK_END = "<!-- solid-voice-memos:end -->"

export function renderNote(memo: Memo, options: { timeZone: string; audioPath?: string }): string {
  const recorded = localParts(memo.recorded_at, options.timeZone)
  const updated = localParts(memo.updated_at, options.timeZone)
  const time = `${recorded.date} ${recorded.hour}:${recorded.minute}`
  const title = memo.title?.trim() || `Voice memo, ${time}`
  const audio = options.audioPath ? `![[${options.audioPath}]]` : `[Listen](${memo.web_url})`
  return `---
svm_id: ${memo.client_uuid}
recorded_at: ${recorded.iso}
updated_at: ${updated.iso}
duration: ${formatDuration(memo.duration)}
source: ${memo.source}
---
${BLOCK_START}
# ${title}

Date: ${time}

## Transcript

${(memo.transcript?.body ?? "").trim()}

${audio}
${BLOCK_END}
`
}

function localParts(iso: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
    }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  )
  const date = `${parts.year}-${parts.month}-${parts.day}`
  const offset = parts.timeZoneName === "GMT" ? "+00:00" : parts.timeZoneName.replace("GMT", "")
  return { date, hour: parts.hour, minute: parts.minute, iso: `${date}T${parts.hour}:${parts.minute}:${parts.second}${offset}` }
}
