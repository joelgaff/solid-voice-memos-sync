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
  // Set aside on the server: not the user's own thoughts. Older servers leave it out.
  set_aside?: boolean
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

// A set-aside memo's note gets this tag and this property. Both follow the
// server every time the note is written; edits in Obsidian don't flow back.
export const SET_ASIDE_TAG = "set-aside"
export const SET_ASIDE_PROPERTY = "svm_set_aside"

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
${memo.set_aside ? `${SET_ASIDE_PROPERTY}: true\ntags:\n  - ${SET_ASIDE_TAG}\n` : ""}---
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
  return markSetAside(mergeFrontmatter(merged, frontmatterFields(fresh)), isSetAside(fresh))
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/

function frontmatterLines(note: string): string[] | null {
  return note.match(FRONTMATTER)?.[1].split("\n") ?? null
}

function withFrontmatter(note: string, lines: string[]): string {
  return note.replace(FRONTMATTER, () => `---\n${lines.join("\n")}\n---\n`)
}

// The plain one-line fields. Set aside is merged on its own, since tags are
// shared with the user.
function frontmatterFields(note: string): [string, string][] {
  return (frontmatterLines(note) ?? [])
    .map((line): [string, string] => [line.slice(0, line.indexOf(":")), line])
    .filter(([key]) => /^\w+$/.test(key) && key !== "tags" && key !== SET_ASIDE_PROPERTY)
}

function mergeFrontmatter(note: string, fields: [string, string][]): string {
  const lines = frontmatterLines(note)
  if (!lines) return note
  for (const [key, line] of fields) {
    const i = lines.findIndex((l) => l.startsWith(`${key}:`))
    if (i >= 0) lines[i] = line
    else lines.push(line)
  }
  return withFrontmatter(note, lines)
}

function isSetAside(note: string): boolean {
  return (frontmatterLines(note) ?? []).includes(`${SET_ASIDE_PROPERTY}: true`)
}

// Adds or takes out only the set-aside tag and property. The user's other
// tags stay, in the form they wrote them; a note left with no tags loses the
// empty key.
function markSetAside(note: string, on: boolean): string {
  const lines = frontmatterLines(note)
  if (!lines) return note

  const property = lines.findIndex((l) => l.startsWith(`${SET_ASIDE_PROPERTY}:`))
  if (property >= 0) lines.splice(property, 1, ...(on ? [`${SET_ASIDE_PROPERTY}: true`] : []))
  else if (on) lines.push(`${SET_ASIDE_PROPERTY}: true`)

  setTag(lines, on)
  return withFrontmatter(note, lines)
}

const isOurTag = (value: string) =>
  value.trim().replace(/^(["'])(.*)\1$/, "$2").replace(/^#/, "").toLowerCase() === SET_ASIDE_TAG

function setTag(lines: string[], on: boolean) {
  const at = lines.findIndex((l) => /^tags:/.test(l))
  if (at < 0) {
    if (on) lines.push("tags:", `  - ${SET_ASIDE_TAG}`)
    return
  }

  const value = lines[at].slice("tags:".length).trim()
  if (value === "") {
    // A block list: "tags:" then "  - family" lines.
    let end = at + 1
    while (end < lines.length && /^\s*-(\s|$)/.test(lines[end])) end++
    const items = lines.slice(at + 1, end)
    const ours = items.filter((l) => isOurTag(l.replace(/^\s*-\s*/, "")))
    if (on && ours.length === 0) {
      lines.splice(end, 0, `${/^\s*/.exec(items[0] ?? "  ")![0]}- ${SET_ASIDE_TAG}`)
    } else if (!on && ours.length > 0) {
      const kept = items.filter((l) => !ours.includes(l))
      lines.splice(at, end - at, ...(kept.length ? ["tags:", ...kept] : []))
    }
    return
  }

  // An inline list, "tags: [family, kids]", or what the user typed, "tags: family".
  const inline = /^\[(.*)\]$/.exec(value)
  const items = (inline ? inline[1].split(",") : value.split(/[,\s]+/)).map((t) => t.trim()).filter(Boolean)
  const has = items.some(isOurTag)
  if (on === has) return

  const tags = on ? [...items, SET_ASIDE_TAG] : items.filter((t) => !isOurTag(t))
  const replacement = tags.length === 0 ? [] : inline ? [`tags: [${tags.join(", ")}]`] : ["tags:", ...tags.map((t) => `  - ${t}`)]
  lines.splice(at, 1, ...replacement)
}
