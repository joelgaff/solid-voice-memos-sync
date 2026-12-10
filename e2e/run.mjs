// End-to-end check in a real (headless) Obsidian on a fresh vault, against a
// fake Solid Voice Memos server. Exits 1 on any failed check.
//   npm run e2e
// Needs Obsidian's app.asar and an Electron to run it; defaults fit the Arch "obsidian" package.
//   OBSIDIAN_ELECTRON=/usr/lib/electron43/electron OBSIDIAN_ASAR=/usr/lib/obsidian/app.asar
import { spawn, execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import puppeteer from "puppeteer-core"
import { startFakeServer, memo } from "./fake-server.mjs"

const ID = "solid-voice-memos-sync"
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const ELECTRON = process.env.OBSIDIAN_ELECTRON || "/usr/lib/electron43/electron"
const ASAR = process.env.OBSIDIAN_ASAR || "/usr/lib/obsidian/app.asar"
const PORT = 9334
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${extra}`)
  if (!ok) failed++
}

const fake = await startFakeServer()

// A fresh vault with only this plugin, pointed at the fake server, and a profile that opens it.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "svm-sync-e2e-"))
const vault = path.join(tmp, "Test vault")
const pluginDir = path.join(vault, ".obsidian/plugins", ID)
execFileSync("node", [path.join(repo, "build.mjs"), "--install", pluginDir])
fs.writeFileSync(path.join(pluginDir, "data.json"), JSON.stringify({ serverOverride: fake.url }))
fs.writeFileSync(path.join(vault, ".obsidian/community-plugins.json"), JSON.stringify([ID]))
fs.mkdirSync(path.join(tmp, "profile"))
fs.writeFileSync(path.join(tmp, "profile/obsidian.json"), JSON.stringify({ vaults: { test: { path: vault, ts: 1, open: true } } }))

const app = spawn(
  ELECTRON,
  [ASAR, `--user-data-dir=${path.join(tmp, "profile")}`, "--ozone-platform=headless", `--remote-debugging-port=${PORT}`, "--window-size=1280,900"],
  { stdio: "ignore", detached: true },
)
const cleanup = () => {
  // Electron starts helper processes: end the whole group, so no Obsidian is left running.
  try { process.kill(-app.pid, "SIGKILL") } catch {}
  fake.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null })
      const page = (await browser.pages()).find((p) => p.url().startsWith("app://obsidian.md/index.html"))
      if (page) return { browser, page }
      await browser.disconnect()
    } catch {}
    await sleep(500)
  }
  throw new Error("Obsidian did not start")
}

// Connect opens the browser: record the address instead. Again after anything that reloads Obsidian.
// Notices also go in a list as they appear, since one can be gone before a check looks.
const stubBrowser = () => {
  window.opened = []
  window.open = (url) => { window.opened.push(String(url)); return null }
  window.noticesSeen ??= []
  new MutationObserver((changes) => {
    for (const change of changes) for (const node of change.addedNodes) {
      if (node.nodeType !== 1) continue
      for (const notice of node.matches(".notice") ? [node] : node.querySelectorAll(".notice")) window.noticesSeen.push(notice.textContent)
    }
  }).observe(document.body, { childList: true, subtree: true })
}
const files = (folder) => fs.existsSync(path.join(vault, folder)) ? fs.readdirSync(path.join(vault, folder)).sort() : []
const read = (file) => fs.readFileSync(path.join(vault, file), "utf8")
const waitFor = async (fn, ms = 10000) => {
  for (let t = 0; t < ms; t += 200) {
    if (await fn()) return true
    await sleep(200)
  }
  return false
}

try {
  const { browser, page } = await connect()
  // Headless Electron can ignore --window-size and keep a tiny page: set the page size itself.
  await page.setViewport({ width: 1280, height: 900 })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  await page.waitForFunction(() => window.app?.workspace?.layoutReady, { timeout: 30000 })
  await page.evaluate(async (id) => {
    await app.plugins.setEnable(true)
    await app.plugins.enablePluginAndSave(id)
  }, ID)
  await page.waitForFunction((id) => !!app.plugins.plugins[id], {}, ID)
  await page.evaluate(() => {
    for (const b of document.querySelectorAll(".modal-container button")) if (b.textContent.startsWith("Trust author")) b.click()
  })
  await page.evaluate(stubBrowser)
  const plugin = (fn, ...args) => page.evaluate((id, src, a) => new Function("plugin", `return (${src})(plugin, ...arguments[1])`)(app.plugins.plugins[id], a), ID, fn.toString(), args)
  // In headless Obsidian the first open of the settings sometimes shows nothing: try again.
  const openSettings = async () => {
    for (let attempt = 1; ; attempt++) {
      await page.evaluate((id) => { app.setting.open(); app.setting.openTabById(id) }, ID)
      const shown = await page.waitForSelector(".vertical-tab-content .setting-item", { timeout: 3000 }).catch(() => null)
      if (shown || attempt === 3) return
      await page.evaluate(() => app.setting.close())
    }
  }
  // Switching layouts reloads Obsidian: wait until it and the plugin are back.
  const reloaded = async () => {
    await sleep(1000)
    await page.waitForFunction((id) => window.app?.workspace?.layoutReady && !!app.plugins.plugins[id]?.deviceId, { timeout: 30000 }, ID)
    await page.evaluate(stubBrowser)
  }
  const notices = () => page.evaluate(() => window.noticesSeen)

  // Connect
  await plugin(async (p) => p.connect())
  const opened = await page.evaluate(() => window.opened.find((u) => u.includes("obsidian_connection")) ?? "")
  check("Connect opens the approval page with this device and a state", opened.startsWith(`${fake.url}/obsidian_connection/new?device=`) && opened.includes("state="), opened)
  const state = new URL(opened).searchParams.get("state")

  await plugin(async (p) => p.finishConnect({ token: "tok-1", state: "someone-else" }))
  check("a reply with another state is refused", (await plugin((p) => p.settings.token)) === "")

  fake.state.memos.push(memo({ title: "Gift list" }), memo({ title: null }))
  await page.evaluate((s) => {
    // Obsidian hands obsidian:// links to the registered handler.
    const handler = app.workspace.protocolHandlers?.get?.("solid-voice-memos-sync")
    return handler ? handler({ action: "solid-voice-memos-sync", token: "tok-1", state: s }) : app.plugins.plugins["solid-voice-memos-sync"].finishConnect({ token: "tok-1", state: s })
  }, state)
  check("connecting syncs the memos into the folder", await waitFor(() => files("Solid Voice Memos").length === 2), JSON.stringify(files("Solid Voice Memos")))
  check("this device syncs", await plugin((p) => p.syncsHere))
  const untitled = files("Solid Voice Memos").find((f) => f.endsWith("Voice memo.md"))
  check("a memo without a title yet gets the time as its name", !!untitled, untitled)

  // The title arrives
  fake.state.memos[1].title = "Late title"
  fake.state.memos[1].updated_at = new Date().toISOString()
  await plugin(async (p) => p.sync(true))
  check("the note is renamed when its title arrives", files("Solid Voice Memos").some((f) => f.endsWith("Late title.md")) && !files("Solid Voice Memos").includes(untitled), JSON.stringify(files("Solid Voice Memos")))

  // Audio: new memos only
  await page.evaluate((id) => app.setting.pluginTabs.find((t) => t.id === id).setControlValue("audio", "new"), ID)
  fake.state.memos.push(memo({ title: "With audio" }))
  await plugin(async (p) => p.sync(true))
  check("new memos only: the new memo's audio is saved", await waitFor(() => files("Solid Voice Memos/audio").some((f) => f.endsWith("With audio.m4a"))), JSON.stringify(files("Solid Voice Memos/audio")))
  check("and the old memos' is not", files("Solid Voice Memos/audio").length === 1)
  const withAudio = files("Solid Voice Memos").find((f) => f.endsWith("With audio.md"))
  check("the note plays it and keeps the web link", /!\[\[.*With audio\.m4a\]\]\n\[Open in Solid Voice Memos\]/.test(read(`Solid Voice Memos/${withAudio}`)))

  // Set aside: a tag and a property, alongside the user's own
  const giftPath = `Solid Voice Memos/${files("Solid Voice Memos").find((f) => f.endsWith("Gift list.md"))}`
  await page.evaluate(async (p) => {
    await app.fileManager.processFrontMatter(app.vault.getFileByPath(p), (fm) => { fm.tags = ["family"]; fm.mood = "happy" })
  }, giftPath)
  check("the user tags a note in Obsidian", await waitFor(() => /^ {2}- family$/m.test(read(giftPath))), read(giftPath))
  Object.assign(fake.state.memos[0], { set_aside: true, set_aside_at: new Date().toISOString(), updated_at: new Date().toISOString() })
  await plugin(async (p) => p.sync(true))
  const cachedTags = () => page.evaluate((p) => {
    const cache = app.metadataCache.getCache(p)
    return { tags: cache?.frontmatter?.tags ?? null, setAside: cache?.frontmatter?.svm_set_aside ?? null, mood: cache?.frontmatter?.mood ?? null }
  }, giftPath)
  check("a set-aside memo's note gets the set-aside tag and property", await waitFor(async () => {
    const c = await cachedTags()
    return JSON.stringify(c.tags) === JSON.stringify(["family", "set-aside"]) && c.setAside === true
  }), JSON.stringify(await cachedTags()))
  check("and keeps its transcript", /Words of memo 1\./.test(read(giftPath)))
  check("and the user's own tags and properties", (await cachedTags()).mood === "happy")
  const asideText = read(giftPath)
  await plugin(async (p) => p.sync(true))
  check("syncing again doesn't add the tag twice", read(giftPath) === asideText && read(giftPath).match(/set-aside/g).length === 1, read(giftPath))
  Object.assign(fake.state.memos[0], { set_aside: false, set_aside_at: null, updated_at: new Date().toISOString() })
  await plugin(async (p) => p.sync(true))
  check("put back takes out the tag and the property", await waitFor(async () => {
    const c = await cachedTags()
    return JSON.stringify(c.tags) === JSON.stringify(["family"]) && c.setAside === null
  }), JSON.stringify(await cachedTags()))
  check("and the user's own tags and properties survive", (await cachedTags()).mood === "happy" && !/set.aside/.test(read(giftPath)), read(giftPath))

  // The settings screen
  await openSettings()
  const settingsText = await page.$eval(".vertical-tab-content", (e) => e.textContent)
  check("settings don't offer a server address", !settingsText.includes("Server address") && !(await page.evaluate((id) => app.setting.pluginTabs.find((t) => t.id === id).getSettingDefinitions().some((d) => JSON.stringify(d).includes("serverOverride")), ID)))
  check("settings show the account, this device's role and the audio choice", ["Connected. This device syncs", "Sync on this device", "New memos only"].every((t) => settingsText.includes(t)))
  await page.evaluate(() => app.setting.close())

  // Standby: the same settings on another device
  await page.evaluate((id) => app.saveLocalStorage(`${id}-device`, "another-device"), ID)
  await page.evaluate(async (id) => { await app.plugins.disablePlugin(id); await app.plugins.enablePlugin(id) }, ID)
  await page.waitForFunction((id) => !!app.plugins.plugins[id]?.deviceId, {}, ID)
  check("a copy of the settings on another device stands by", !(await plugin((p) => p.syncsHere)))
  fake.state.memos.push(memo({ title: "While on standby" }))
  const before = files("Solid Voice Memos").length
  await plugin(async (p) => p.sync(true))
  check("on standby nothing syncs", files("Solid Voice Memos").length === before)
  check("and it says why", (await notices()).some((n) => n.includes("another device syncs your memos")))
  await openSettings()
  check("settings show standby", (await page.$eval(".vertical-tab-content", (e) => e.textContent)).includes("on standby"))
  await page.evaluate((id) => app.setting.pluginTabs.find((t) => t.id === id).setControlValue("syncHere", true), ID)
  await page.evaluate(() => app.setting.close())
  check("taking over syncs here again", await waitFor(() => files("Solid Voice Memos").some((f) => f.endsWith("While on standby.md"))))

  // Phone layout
  await page.evaluate(() => app.emulateMobile(true))
  await reloaded()
  await openSettings()
  check("settings work in the phone layout", ((await page.$eval(".vertical-tab-content", (e) => e.textContent).catch(() => "")) || "").includes("Sync on this device"))
  await page.evaluate(() => { app.setting.close(); app.emulateMobile(false) })
  await reloaded()

  // Disconnect
  await plugin(async (p) => p.disconnect())
  check("Disconnect revokes the token on the server", fake.state.requests.some((r) => r.method === "DELETE" && r.path === "/current_device" && r.token === "tok-1"))
  check("and forgets it here", (await plugin((p) => p.settings.token)) === "")

  // A token the server refuses
  await plugin(async (p) => { p.settings.token = "revoked-token"; await p.save(); await p.sync(true) })
  check("a refused token is forgotten", (await plugin((p) => p.settings.token)) === "")
  check("and the user is told to connect again", (await notices()).some((n) => n.includes("Connect again")))

  // Connecting while the settings are open
  await openSettings()
  const buttons = await page.$$eval(".vertical-tab-content button", (b) => b.map((e) => e.textContent))
  check("disconnected, the account row offers Connect", buttons.includes("Connect"), JSON.stringify(buttons))
  fake.state.memos.push(memo({ title: "While disconnected" }))
  await plugin(async (p) => p.connect())
  const again = new URL(await page.evaluate(() => window.opened.find((u) => u.includes("obsidian_connection")))).searchParams.get("state")
  await plugin(async (p, s) => p.finishConnect({ token: "tok-2", state: s }), again)
  const badge = () => page.$eval(".vertical-tab-content .svm-connected", (e) => ({ text: e.textContent, color: getComputedStyle(e).color })).catch(() => null)
  check("the open settings show a green ✓ Connected as soon as it connects", await waitFor(async () => (await badge())?.text === "✓ Connected"), JSON.stringify(await badge()))
  const green = await page.evaluate(() => { const e = document.createElement("span"); e.style.color = "var(--color-green)"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c })
  check("in green", (await badge())?.color === green, `${(await badge())?.color} vs ${green}`)
  check("the connected notice says how many memos arrived", await waitFor(async () => (await notices()).includes("Connected to Solid Voice Memos: 1 new memo.")), JSON.stringify(await notices()))
  await page.evaluate(() => app.setting.close())

  check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "))
  await browser.disconnect()
} catch (e) {
  console.log("FAIL", e.message)
  failed++
} finally {
  cleanup()
}
process.exit(failed ? 1 : 0)
