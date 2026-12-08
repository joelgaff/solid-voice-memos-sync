import { fetchChanges, type Request } from "./api.ts"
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
    if (plan.action === "wait") counts.waiting++
    if (plan.action === "skip") counts.skipped++
    if (plan.action === "create") {
      const name = noteFileName(memo, timeZone)
      const audioPath = settings.downloadAudio ? await saveAudio(memo, audioPathFor(audioFolder, name)) : undefined
      await vault.ensureFolder(folder)
      await vault.write(freePath(folder, name, vault.exists), renderNote(memo, { timeZone, audioPath }))
      counts.created++
    }
    if (plan.action === "update") {
      const current = await vault.read(plan.path)
      const name = plan.path.split("/").pop() ?? noteFileName(memo, timeZone)
      const audioPath = settings.downloadAudio ? await saveAudio(memo, audioPathFor(audioFolder, name)) : undefined
      const merged = mergeNote(current, renderNote(memo, { timeZone, audioPath }))
      if (merged === current) counts.unchanged++
      else {
        await vault.write(plan.path, merged)
        counts.updated++
      }
    }
    if (plan.action === "create" || plan.action === "update") synced.add(memo.client_uuid)
  }

  return { counts, syncedAt: changes.syncedAt, syncedIds: [...synced] }

  // The server hands out a short-lived storage link; it's fetched without the
  // token, which is only for the server.
  async function saveAudio(memo: Memo, path: string): Promise<string> {
    if (!vault.exists(path)) {
      const response = await request({
        url: `${server}/memos/${memo.id}/audio.json`,
        headers: { Authorization: `Bearer ${settings.token}`, Accept: "application/json" },
      })
      const link = response.json as { url: string }
      await vault.ensureFolder(audioFolder)
      await vault.writeBinary(path, await download(link.url))
    }
    return path
  }
}
