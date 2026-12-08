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
  created_at: string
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

// The memo a note belongs to, from its frontmatter.
export function memoIdIn(text: string): string | undefined {
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? ""
  return /^svm_id: *(\S+)/m.exec(frontmatter)?.[1]
}

export const BLOCK_START = "<!-- solid-voice-memos:start -->"
export const BLOCK_END = "<!-- solid-voice-memos:end -->"

export function renderNote(memo: Memo, options: { timeZone: string; audioPath?: string }): string {
  const recorded = localParts(memo.recorded_at, options.timeZone)
  const updated = localParts(memo.updated_at, options.timeZone)
  const time = `${recorded.date} ${recorded.hour}:${recorded.minute}`
  const title = memo.title?.trim() || `Voice memo, ${time}`
  // The web link stays under downloaded audio for devices that don't have the file,
  // such as phones whose vault sync leaves audio out.
  const audio = options.audioPath
    ? `![[${options.audioPath}]]\n[Open in Solid Voice Memos](${memo.web_url})`
    : `[Listen](${memo.web_url})`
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

// The fresh note's block replaces the old one, and the fields this plugin
// writes are refreshed in the frontmatter. Everything else the user wrote,
// including their own frontmatter, stays. A note without the block isn't
// ours to change.
export function mergeNote(existing: string, fresh: string): string {
  const start = existing.indexOf(BLOCK_START)
  const end = existing.indexOf(BLOCK_END)
  if (start < 0 || end < start) return existing

  const block = fresh.slice(fresh.indexOf(BLOCK_START), fresh.indexOf(BLOCK_END) + BLOCK_END.length)
  const merged = existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length)
  return mergeFrontmatter(merged, frontmatterFields(fresh))
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/

function frontmatterLines(note: string): string[] | null {
  return note.match(FRONTMATTER)?.[1].split("\n") ?? null
}

function frontmatterFields(note: string): [string, string][] {
  return (frontmatterLines(note) ?? []).map((line) => [line.slice(0, line.indexOf(":")), line])
}

function mergeFrontmatter(note: string, fields: [string, string][]): string {
  const lines = frontmatterLines(note)
  if (!lines) return note
  for (const [key, line] of fields) {
    const i = lines.findIndex((l) => l.startsWith(`${key}:`))
    if (i >= 0) lines[i] = line
    else lines.push(line)
  }
  return note.replace(FRONTMATTER, () => `---\n${lines.join("\n")}\n---\n`)
}
