import { App, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, normalizePath, requestUrl, requireApiVersion, type SettingDefinitionItem } from "obsidian"
import type { Request } from "./api.ts"
import { ApiError, revokeToken } from "./api.ts"
import { DEFAULT_SERVER, DEFAULT_SETTINGS, acceptConnection, connectUrl, serverFor, withAudio, type AudioChoice, type Settings } from "./settings.ts"
import { runSync, type Download, type VaultPort } from "./sync.ts"
import { adoptOlderInstall, claimSync, syncsHere } from "./device.ts"

const PROTOCOL = "solid-voice-memos-sync"
const DEVICE_KEY = "solid-voice-memos-sync-device"
const STANDBY_SHOWN_KEY = "solid-voice-memos-sync-standby-shown"

export default class SolidVoiceMemosSync extends Plugin {
  settings: Settings = { ...DEFAULT_SETTINGS }
  deviceId = ""
  private syncing = false
  private timer: number | null = null

  async onload() {
    this.deviceId = this.localDeviceId()
    const loaded = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<Settings> | null) }
    this.settings = adoptOlderInstall(loaded, this.deviceId)
    if (this.settings !== loaded) await this.save()
    this.addSettingTab(new SettingsTab(this.app, this))

    this.registerObsidianProtocolHandler(PROTOCOL, (params) => void this.finishConnect(params))
    this.addCommand({ id: "sync-now", name: "Sync now", callback: () => void this.sync(true) })
    this.addCommand({ id: "connect", name: "Connect to Solid Voice Memos", callback: () => void this.connect() })

    // A random start spreads everyone's syncs out, then one every interval.
    this.app.workspace.onLayoutReady(() => {
      this.explainStandbyOnce()
      window.setTimeout(() => void this.sync(false), Math.random() * 30_000)
      this.schedule()
    })
  }

  get syncsHere(): boolean {
    return syncsHere(this.settings, this.deviceId)
  }

  // Obsidian keeps this per device and per vault, outside the vault's files.
  private localDeviceId(): string {
    const stored: unknown = this.app.loadLocalStorage(DEVICE_KEY)
    if (typeof stored === "string" && stored) return stored
    const id = randomState()
    this.app.saveLocalStorage(DEVICE_KEY, id)
    return id
  }

  private explainStandbyOnce() {
    if (!this.settings.token || this.syncsHere || this.app.loadLocalStorage(STANDBY_SHOWN_KEY)) return
    this.app.saveLocalStorage(STANDBY_SHOWN_KEY, "1")
    new Notice(TEXT.standbyNotice, 15_000)
  }

  async setSyncHere(on: boolean) {
    this.settings = on ? claimSync(this.settings, this.deviceId) : { ...this.settings, syncDevice: null }
    await this.save()
    if (on) await this.sync(true)
  }

  async save() {
    await this.saveData(this.settings)
  }

  schedule() {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = window.setInterval(() => void this.sync(false), this.settings.intervalMinutes * 60_000)
    this.registerInterval(this.timer)
  }

  // Opens the server's approval page; the token comes back through finishConnect.
  async connect() {
    this.settings.pendingState = randomState()
    await this.save()
    window.open(connectUrl(serverFor(this.settings), deviceName(this.app), this.settings.pendingState))
  }

  async finishConnect(params: Record<string, string | undefined>) {
    const token = acceptConnection(params, this.settings.pendingState)
    if (!token) {
      new Notice("Solid Voice Memos: that link didn't come from this vault's Connect. Try connecting again.")
      return
    }
    this.settings = claimSync({ ...this.settings, token, pendingState: null }, this.deviceId)
    await this.save()
    new Notice("Connected to Solid Voice Memos. Syncing your memos…")
    await this.sync(true)
  }

  // Ends the connection on the server as well, so no live token is left behind.
  async disconnect() {
    const ended = await revokeToken({ server: serverFor(this.settings), token: this.settings.token, request: obsidianRequest })
    await this.forgetToken()
    if (!ended) new Notice("Disconnected here, but Solid Voice Memos couldn't be reached. Remove this vault on its Devices page.", 15_000)
  }

  private async forgetToken() {
    this.settings.token = ""
    await this.save()
  }

  async sync(manual: boolean) {
    if (this.syncing) return
    if (!this.settings.token) {
      if (manual) new Notice("Connect to Solid Voice Memos first, in this plugin's settings.")
      return
    }
    if (!this.syncsHere) {
      if (manual) new Notice(TEXT.standbyNotice, 15_000)
      return
    }

    this.syncing = true
    try {
      const result = await runSync({
        settings: this.settings,
        vault: new ObsidianVault(this.app),
        request: obsidianRequest,
        download: obsidianDownload,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        now: new Date(),
      })
      this.settings.syncedAt = result.syncedAt
      this.settings.syncedIds = result.syncedIds
      await this.save()

      const { created, updated } = result.counts
      if (manual || created > 0) new Notice(`Solid Voice Memos: ${created} new, ${updated} updated.`)
    } catch (error) {
      if (error instanceof ApiError && error.signedOut) {
        await this.forgetToken()
        new Notice("Solid Voice Memos disconnected this vault. Connect again in the plugin's settings.")
      } else {
        console.error("Solid Voice Memos sync failed", error)
        if (manual) new Notice(`Solid Voice Memos sync failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    } finally {
      this.syncing = false
    }
  }
}

class ObsidianVault implements VaultPort {
  private app: App

  constructor(app: App) {
    this.app = app
  }

  // Obsidian indexes notes in the background, so a note made moments ago, or
  // any note while Obsidian is still starting, may not be indexed yet. Those
  // are read directly: a note missed here would count as deleted by the user.
  async notesById(): Promise<Map<string, string>> {
    const found = new Map<string, string>()
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file)
      const id: unknown = cache ? cache.frontmatter?.svm_id : idInText(await this.app.vault.cachedRead(file))
      if (typeof id === "string" && id) found.set(id, file.path)
    }
    return found
  }

  exists = (path: string): boolean => this.app.vault.getAbstractFileByPath(normalizePath(path)) !== null

  async read(path: string): Promise<string> {
    return this.app.vault.read(this.file(path))
  }

  async write(path: string, text: string): Promise<void> {
    if (this.exists(path)) await this.app.vault.modify(this.file(path), text)
    else await this.app.vault.create(normalizePath(path), text)
  }

  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    await this.app.vault.createBinary(normalizePath(path), data)
  }

  // Through the file manager, so links to the note elsewhere in the vault follow it.
  async rename(from: string, to: string): Promise<void> {
    await this.app.fileManager.renameFile(this.file(from), normalizePath(to))
  }

  async ensureFolder(folder: string): Promise<void> {
    let path = ""
    for (const part of folder.split("/").filter(Boolean)) {
      path = path ? `${path}/${part}` : part
      if (!this.exists(path)) await this.app.vault.createFolder(path)
    }
  }

  private file(path: string): TFile {
    const file = this.app.vault.getAbstractFileByPath(normalizePath(path))
    if (!(file instanceof TFile)) throw new Error(`${path} isn't a file`)
    return file
  }
}

function idInText(text: string): string | undefined {
  return /^---\n[\s\S]*?^svm_id: *(\S+)[\s\S]*?^---$/m.exec(text)?.[1]
}

const obsidianRequest: Request = async ({ url, method, headers }) => {
  const response = await requestUrl({ url, method, headers, throw: false })
  let json: unknown = null
  try {
    json = response.json
  } catch {
    json = null
  }
  return { status: response.status, json }
}

const obsidianDownload: Download = async (url) => {
  const response = await requestUrl({ url, throw: false })
  if (response.status !== 200) throw new Error(`The audio download answered ${response.status}`)
  return response.arrayBuffer
}

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

// Shown on the approval page and the Devices page, e.g. "Mac · Notes".
function deviceName(app: App): string {
  const platform = Platform.isIosApp ? (Platform.isTablet ? "iPad" : "iPhone")
    : Platform.isAndroidApp ? "Android"
    : Platform.isMacOS ? "Mac"
    : Platform.isWin ? "Windows"
    : Platform.isLinux ? "Linux"
    : "Obsidian"
  return `${platform} · ${app.vault.getName()}`
}

const TEXT = {
  folder: "Where memo notes go. Notes you move elsewhere keep syncing.",
  audio: "Save audio in the vault and play it in the note. Otherwise the note links to the memo on Solid Voice Memos. Audio already saved stays in the vault.",
  interval: "While Obsidian is open. It also syncs when Obsidian starts.",
  server: "Leave empty unless you were given another address.",
  syncHere: "Turn this on for one device only. If this vault syncs between your devices (Obsidian Sync, iCloud, Syncthing, LiveSync or similar), your memo notes reach the others on their own. Two devices syncing memos would create duplicate notes.",
  standbyNotice: "Solid Voice Memos: another device syncs your memos into this vault, so this one stands by. To sync here instead, turn on \"Sync on this device\" in the plugin's settings.",
}
const AUDIO_CHOICES: Record<AudioChoice, string> = { off: "Don't download", new: "New memos only", all: "All memos, past ones too" }
const INTERVALS = { "5": "5 minutes", "15": "15 minutes", "30": "30 minutes", "60": "Hour" }

function accountDesc(plugin: SolidVoiceMemosSync): string {
  if (!plugin.settings.token) return "Not connected. Connect opens Solid Voice Memos in your browser to approve this vault."
  return plugin.syncsHere
    ? "Connected. This device syncs your memos into this vault. To disconnect everywhere, remove it on the Devices page."
    : "Connected, on standby: another device syncs your memos into this vault."
}

class SettingsTab extends PluginSettingTab {
  private plugin: SolidVoiceMemosSync

  constructor(app: App, plugin: SolidVoiceMemosSync) {
    super(app, plugin)
    this.plugin = plugin
  }

  // Obsidian 1.13+: declarative, so the settings show up in settings search.
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      { name: "Account", desc: accountDesc(this.plugin), render: (setting) => this.accountButtons(setting, () => this.refresh()) },
      { name: "Sync on this device", desc: TEXT.syncHere, visible: () => Boolean(this.plugin.settings.token), control: { type: "toggle", key: "syncHere" } },
      { name: "Folder", desc: TEXT.folder, control: { type: "folder", key: "folder", placeholder: DEFAULT_SETTINGS.folder } },
      { name: "Download audio", desc: TEXT.audio, control: { type: "dropdown", key: "audio", options: AUDIO_CHOICES } },
      {
        name: "Audio folder", visible: () => this.plugin.settings.audio !== "off",
        control: { type: "folder", key: "audioFolder", placeholder: DEFAULT_SETTINGS.audioFolder },
      },
      { name: "Sync every", desc: TEXT.interval, control: { type: "dropdown", key: "intervalMinutes", options: INTERVALS } },
      {
        type: "group", heading: "Advanced",
        items: [{ name: "Server address", desc: TEXT.server, control: { type: "text", key: "serverOverride", placeholder: DEFAULT_SERVER } }],
      },
    ]
  }

  getControlValue(key: string): unknown {
    if (key === "syncHere") return this.plugin.syncsHere
    const value = this.plugin.settings[key as keyof Settings]
    return key === "intervalMinutes" ? String(value) : value
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "syncHere") {
      await this.plugin.setSyncHere(value === true)
      this.refresh()
      return
    }
    await this.apply(key, value)
    if (key === "audio") this.refresh()
  }

  private refresh() {
    if (requireApiVersion("1.13.0")) this.update()
    else this.display()
  }

  private async apply(key: string, value: unknown): Promise<void> {
    const settings = this.plugin.settings
    if (key === "folder") settings.folder = String(value).trim() || DEFAULT_SETTINGS.folder
    if (key === "audioFolder") settings.audioFolder = String(value).trim() || DEFAULT_SETTINGS.audioFolder
    if (key === "audio" && String(value) in AUDIO_CHOICES) this.plugin.settings = withAudio(settings, value as AudioChoice, new Date())
    if (key === "serverOverride") settings.serverOverride = String(value).trim()
    if (key === "intervalMinutes") settings.intervalMinutes = Number(value) || DEFAULT_SETTINGS.intervalMinutes
    await this.plugin.save()
    if (key === "intervalMinutes") this.plugin.schedule()
    // Applies the choice now, rather than at the next timed sync.
    if (key === "audio" && this.plugin.settings.token) void this.plugin.sync(true)
  }

  private accountButtons(setting: Setting, refresh: () => void) {
    if (this.plugin.settings.token) {
      if (this.plugin.syncsHere) setting.addButton((button) => button.setButtonText("Sync now").setCta().onClick(() => void this.plugin.sync(true)))
      setting.addButton((button) => button.setButtonText("Disconnect").onClick(async () => {
        await this.plugin.disconnect()
        refresh()
      }))
    } else {
      setting.addButton((button) => button.setButtonText("Connect").setCta().onClick(() => void this.plugin.connect()))
    }
  }

  // Obsidian before 1.13.
  display(): void {
    const { containerEl } = this
    const settings = this.plugin.settings
    containerEl.empty()

    this.accountButtons(new Setting(containerEl).setName("Account").setDesc(accountDesc(this.plugin)), () => this.display())
    if (settings.token) {
      new Setting(containerEl).setName("Sync on this device").setDesc(TEXT.syncHere)
        .addToggle((toggle) => toggle.setValue(this.plugin.syncsHere)
          .onChange(async (value) => {
            await this.plugin.setSyncHere(value)
            this.display()
          }))
    }
    new Setting(containerEl).setName("Folder").setDesc(TEXT.folder)
      .addText((text) => text.setPlaceholder(DEFAULT_SETTINGS.folder).setValue(settings.folder)
        .onChange((value) => void this.apply("folder", value)))
    new Setting(containerEl).setName("Download audio").setDesc(TEXT.audio)
      .addDropdown((dropdown) => dropdown.addOptions(AUDIO_CHOICES).setValue(settings.audio)
        .onChange(async (value) => {
          await this.apply("audio", value)
          this.display()
        }))
    if (settings.audio !== "off") {
      new Setting(containerEl).setName("Audio folder")
        .addText((text) => text.setPlaceholder(DEFAULT_SETTINGS.audioFolder).setValue(settings.audioFolder)
          .onChange((value) => void this.apply("audioFolder", value)))
    }
    new Setting(containerEl).setName("Sync every").setDesc(TEXT.interval)
      .addDropdown((dropdown) => dropdown.addOptions(INTERVALS).setValue(String(settings.intervalMinutes))
        .onChange((value) => void this.apply("intervalMinutes", value)))
    new Setting(containerEl).setName("Advanced").setHeading()
    new Setting(containerEl).setName("Server address").setDesc(TEXT.server)
      .addText((text) => text.setPlaceholder(DEFAULT_SERVER).setValue(settings.serverOverride)
        .onChange((value) => void this.apply("serverOverride", value)))
  }
}
