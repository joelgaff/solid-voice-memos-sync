import { audioLink, fetchChanges, type Connection, type Request } from "./api.ts"
import { mergeNote, noteFileName, renderNote, type Memo } from "./note.ts"
import { audioPathFor, freePath, normalizeFolder, splitPath } from "./paths.ts"
import { planMemo } from "./plan.ts"
import { serverFor, type Settings } from "./settings.ts"

const FULL_RESYNC_AFTER_MS = 30 * 24 * 60 * 60 * 1000

// The vault as the sync sees it: Obsidian's Vault in the plugin, a Map in tests.
export interface VaultPort {
  notesById(): Promise<Map<string, string>>
  exists(path: string): boolean
  read(path: string): Promise<string>
  write(path: string, text: string): Promise<void>
  writeBinary(path: string, data: ArrayBuffer): Promise<void>
  rename(from: string, to: string): Promise<void>
  ensureFolder(folder: string): Promise<void>
}

export type Download = (url: string, headers?: Record<string, string>) => Promise<ArrayBuffer>

export async function runSync(options: {
  settings: Settings
  vault: VaultPort
  request: Request
  download: Download
  timeZone: string
  now: Date
}) {
  const { settings, vault, request, download, now } = options
  const connection: Connection = { server: serverFor(settings), token: settings.token, request }
  const fresh = !settings.syncedAt || now.getTime() - Date.parse(settings.syncedAt) > FULL_RESYNC_AFTER_MS
  const changes = await fetchChanges({ ...connection, since: fresh ? null : settings.syncedAt })
  // Notes are dated in the account's days, as in the app; the computer's own
  // time zone only when the server doesn't say.
  const timeZone = changes.timeZone ?? options.timeZone

  const folder = normalizeFolder(settings.folder)
  const audioFolder = normalizeFolder(settings.audioFolder)
  const taken = (path: string) => vault.exists(path)
  const notes = await vault.notesById()
  const synced = new Set(settings.syncedIds)
  const counts = { created: 0, updated: 0, unchanged: 0, waiting: 0, skipped: 0 }

  for (const memo of changes.memos) {
    const plan = planMemo(memo, { path: notes.get(memo.client_uuid) ?? null, synced: synced.has(memo.client_uuid) })
    switch (plan.action) {
      case "wait":
        counts.waiting++
        break
      case "skip":
        counts.skipped++
        break
      case "create": {
        const path = freePath(folder, noteFileName(memo, timeZone), taken)
        const note = renderNote(memo, { timeZone, audioPath: await audioFor(memo, splitPath(path).name) })
        await vault.ensureFolder(folder)
        await vault.write(path, note)
        synced.add(memo.client_uuid)
        counts.created++
        break
      }
      case "update": {
        const path = await retitle(memo, plan.path)
        const { name } = splitPath(path)
        const current = await vault.read(path)
        const merged = mergeNote(current, renderNote(memo, { timeZone, audioPath: await audioFor(memo, name) }))
        if (merged !== current) await vault.write(path, merged)
        synced.add(memo.client_uuid)
        counts[merged === current ? "unchanged" : "updated"]++
        break
      }
    }
  }

  return { counts, syncedAt: changes.syncedAt, syncedIds: [...synced] }

  // A note made before the memo had a title is renamed once, when the title
  // arrives, along with its audio. A note the user renamed keeps its name.
  async function retitle(memo: Memo, path: string): Promise<string> {
    const { folder: noteFolder, name } = splitPath(path)
    const titled = noteFileName(memo, timeZone)
    if (name !== noteFileName({ ...memo, title: null }, timeZone) || titled === name) return path

    const renamed = freePath(noteFolder, titled, taken)
    await vault.rename(path, renamed)
    const audio = audioPathFor(audioFolder, name)
    if (vault.exists(audio)) await vault.rename(audio, audioPathFor(audioFolder, splitPath(renamed).name))
    return renamed
  }

  // Audio already in the vault always stays in its note. Otherwise it's
  // fetched if the choice covers the memo: all memos, or those uploaded since
  // "new memos only" was chosen.
  async function audioFor(memo: Memo, noteName: string): Promise<string | undefined> {
    if (settings.audio === "off") return undefined
    const path = audioPathFor(audioFolder, noteName)
    if (vault.exists(path)) return path
    if (settings.audio === "new" && Date.parse(memo.created_at) < Date.parse(settings.audioSince ?? "")) return undefined

    const link = await audioLink(connection, memo.client_uuid)
    await vault.ensureFolder(audioFolder)
    await vault.writeBinary(path, await download(link))
    return path
  }
}
