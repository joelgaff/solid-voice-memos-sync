import type { Memo } from "./note.ts"

// The HTTP call is passed in: Obsidian's requestUrl in the plugin, a fake in tests.
export type Request = (options: { url: string; method?: string; headers: Record<string, string> }) => Promise<{ status: number; json: unknown }>

// What every call to the server needs.
export interface Connection {
  server: string
  token: string
  request: Request
}

function call(connection: Connection, path: string, method?: string) {
  return connection.request({
    url: `${connection.server.replace(/\/+$/, "")}${path}`,
    ...(method ? { method } : {}),
    headers: { Authorization: `Bearer ${connection.token}`, Accept: "application/json" },
  })
}

interface Page {
  memos: Memo[]
  synced_at: string
  // The account's time zone; servers before December 2026 don't send it.
  time_zone?: string
  next: { updated_since: string; after_id: number; limit: number } | null
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(status === 401 ? "Solid Voice Memos signed this vault out. Connect again." : `Solid Voice Memos answered ${status}`)
    this.status = status
  }

  get signedOut(): boolean {
    return this.status === 401
  }
}

export async function fetchChanges(options: Connection & { since: string | null }) {
  const memos: Memo[] = []
  let syncedAt: string | null = null
  let timeZone: string | null = null
  let query: Record<string, string> = options.since ? { updated_since: options.since } : {}

  for (;;) {
    const params = new URLSearchParams(query).toString()
    const response = await call(options, `/memos.json${params ? `?${params}` : ""}`)
    if (response.status !== 200) throw new ApiError(response.status)

    const page = response.json as Page
    syncedAt ??= page.synced_at
    timeZone ??= page.time_zone ?? null
    memos.push(...page.memos)
    if (!page.next) return { memos, syncedAt, timeZone }
    query = { updated_since: page.next.updated_since, after_id: String(page.next.after_id), limit: String(page.next.limit) }
  }
}

// Disconnecting ends the connection on the server too, so no live token is
// left behind. False when the server couldn't be reached.
export async function revokeToken(connection: Connection): Promise<boolean> {
  try {
    const response = await call(connection, "/current_device", "DELETE")
    return response.status === 204 || response.status === 401
  } catch {
    return false
  }
}

// A memo's address on the server: its UUID, lowercase and without dashes.
export function memoAddress(clientUuid: string): string {
  return clientUuid.toLowerCase().replaceAll("-", "")
}

// A short-lived storage link for a memo's audio, to fetch without the token.
export async function audioLink(connection: Connection, clientUuid: string): Promise<string> {
  const response = await call(connection, `/memos/${memoAddress(clientUuid)}/audio.json`)
  if (response.status !== 200) throw new ApiError(response.status)
  return (response.json as { url: string }).url
}
