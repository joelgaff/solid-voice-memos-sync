import { ApiError, fetchChanges, type Request } from "./api.ts"
import { mergeNote, noteFileName, renderNote, type Memo } from "./note.ts"
import { audioPathFor, freePath, normalizeFolder } from "./paths.ts"
import { planMemo } from "./plan.ts"
import { serverFor, type Settings } from "./settings.ts"

const FULL_RESYNC_AFTER_MS = 30 * 24 * 60 * 60 * 1000

// The vault as the sync sees it: Obsidian's Vault in the plugin, a Map in tests.
export interface VaultPort {
  notesById(): Map<string, string>
  exists(path: string): boolean
  read(path: string): Promise<string>
  write(path: string, text: string): Promise<void>
  writeBinary(path: string, data: ArrayBuffer): Promise<void>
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
  const { settings, vault, request, download, timeZone, now } = options
  const server = serverFor(settings)
  const fresh = !settings.syncedAt || now.getTime() - Date.parse(settings.syncedAt) > FULL_RESYNC_AFTER_MS
  const changes = await fetchChanges({ server, token: settings.token, since: fresh ? null : settings.syncedAt, request })

  const folder = normalizeFolder(settings.folder)
  const audioFolder = normalizeFolder(settings.audioFolder)
  const notes = vault.notesById()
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
        const name = noteFileName(memo, timeZone)
        const note = renderNote(memo, { timeZone, audioPath: await audioFor(memo, name) })
        await vault.ensureFolder(folder)
        await vault.write(freePath(folder, name, (path) => vault.exists(path)), note)
        synced.add(memo.client_uuid)
        counts.created++
        break
      }
      case "update": {
        const name = plan.path.split("/").pop() ?? noteFileName(memo, timeZone)
        const current = await vault.read(plan.path)
        const merged = mergeNote(current, renderNote(memo, { timeZone, audioPath: await audioFor(memo, name) }))
        if (merged !== current) await vault.write(plan.path, merged)
        synced.add(memo.client_uuid)
        counts[merged === current ? "unchanged" : "updated"]++
        break
      }
    }
  }

  return { counts, syncedAt: changes.syncedAt, syncedIds: [...synced] }

  // Audio already in the vault always stays in its note. Otherwise it's
  // fetched if the choice covers the memo: all memos, or those uploaded since
  // "new memos only" was chosen. The server hands out a short-lived storage
  // link, fetched without the token, which is only for the server.
  async function audioFor(memo: Memo, noteName: string): Promise<string | undefined> {
    if (settings.audio === "off") return undefined
    const path = audioPathFor(audioFolder, noteName)
    if (vault.exists(path)) return path
    if (settings.audio === "new" && Date.parse(memo.created_at) < Date.parse(settings.audioSince ?? "")) return undefined

    const response = await request({
      url: `${server}/memos/${memo.id}/audio.json`,
      headers: { Authorization: `Bearer ${settings.token}`, Accept: "application/json" },
    })
    if (response.status !== 200) throw new ApiError(response.status)
    const link = response.json as { url: string }
    await vault.ensureFolder(audioFolder)
    await vault.writeBinary(path, await download(link.url))
    return path
  }
}
