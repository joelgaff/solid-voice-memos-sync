export const DEFAULT_SERVER = "https://solidvoicememos.com"

// Whose audio is saved in the vault: none, memos uploaded since audioSince, or all.
export type AudioChoice = "off" | "new" | "all"

export interface Settings {
  token: string
  folder: string
  audio: AudioChoice
  audioSince: string | null
  audioFolder: string
  intervalMinutes: number
  // Temporary, for development against the staging server. Removed before release.
  serverOverride: string
  // Sync state
  syncedAt: string | null
  syncedIds: string[]
  pendingState: string | null
  // The device that syncs memos into this vault (see device.ts).
  syncDevice: string | null
}

export const DEFAULT_SETTINGS: Settings = {
  token: "",
  folder: "Solid Voice Memos",
  audio: "off",
  audioSince: null,
  audioFolder: "Solid Voice Memos/audio",
  intervalMinutes: 15,
  serverOverride: "",
  syncedAt: null,
  syncedIds: [],
  pendingState: null,
  syncDevice: null,
}

export function serverFor(settings: Pick<Settings, "serverOverride">): string {
  return (settings.serverOverride.trim() || DEFAULT_SERVER).replace(/\/+$/, "")
}

export function connectUrl(server: string, device: string, state: string): string {
  return `${server}/obsidian_connection/new?${new URLSearchParams({ device, state }).toString()}`
}

// The token arrives through an obsidian:// link, which anything could open,
// so it's taken only when it answers this vault's own Connect.
export function acceptConnection(params: Record<string, string | undefined>, pendingState: string | null): string | null {
  if (!pendingState || params.state !== pendingState || !params.token) return null
  return params.token
}

// A normal sync only sees memos changed since the last one, so a choice that
// reaches back (all memos, or none) starts a full sync. "New memos only" needs
// no full sync: it counts from now.
export function withAudio(settings: Settings, choice: AudioChoice, now: Date): Settings {
  if (settings.audio === choice) return settings
  if (choice === "new") return { ...settings, audio: choice, audioSince: now.toISOString() }
  return { ...settings, audio: choice, audioSince: null, syncedAt: null }
}
