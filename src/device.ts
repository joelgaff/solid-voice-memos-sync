import type { Settings } from "./settings.ts"

// Only one device may sync memos into a vault: two would both create each new
// note before the vault's own sync carried either across. The settings name
// that device, and each device knows its own id from storage that vault sync
// services don't copy. A copy of the settings elsewhere therefore stands by.
export function syncsHere(settings: Settings, deviceId: string): boolean {
  return Boolean(settings.token) && settings.syncDevice === deviceId
}

export function claimSync(settings: Settings, deviceId: string): Settings {
  return { ...settings, syncDevice: deviceId }
}

// Installs from before standby existed name no device; the one that has them keeps syncing.
export function adoptOlderInstall(settings: Settings, deviceId: string): Settings {
  return settings.token && !settings.syncDevice ? claimSync(settings, deviceId) : settings
}
