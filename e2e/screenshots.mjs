// Screenshots for the README and the community directory, from a real
// (headless) Obsidian on a fresh vault, synced from a fake server with
// sample memos. Writes images/note.png and images/settings.png.
//   npm run screenshots
import { spawn, execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import crypto from "node:crypto"
import puppeteer from "puppeteer-core"
import { startFakeServer, memo } from "./fake-server.mjs"

const ID = "solid-voice-memos-sync"
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const ELECTRON = process.env.OBSIDIAN_ELECTRON || "/usr/lib/electron43/electron"
const ASAR = process.env.OBSIDIAN_ASAR || "/usr/lib/obsidian/app.asar"
const PORT = 9335
const out = path.join(repo, "images")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const fake = await startFakeServer()
const at = (day, time) => new Date(`2026-12-${day}T${time}-08:00`).toISOString()
const uuid = () => crypto.randomUUID().toUpperCase()
fake.state.memos.push(
  memo({ client_uuid: uuid(), title: "Long run thoughts on pacing", recorded_at: at("08", "06:42:00"), duration: 214,
    transcript: { status: "completed", body: "Negative split felt easy today. Keep the first five miles conversational and let the last three come to me. Fuelling every forty minutes worked; try the same on Sunday's long run, and check the shoes have another two hundred miles in them before the race." } }),
  memo({ client_uuid: uuid(), title: "Gift ideas for the holidays", recorded_at: at("09", "18:30:00"), duration: 48,
    transcript: { status: "completed", body: "Book for Dad, the cast iron pan for Sam, and new running socks for me." } }),
  memo({ client_uuid: uuid(), title: "Podcast episode outline", recorded_at: at("07", "12:05:00"), duration: 305, source: "iphone",
    transcript: { status: "completed", body: "Open with the story about the watch dying mid-interview. Then the three rules: record first, sort later, never trust one copy." } }),
  memo({ client_uuid: uuid(), title: "Grocery list", recorded_at: at("08", "17:30:00"), duration: 22,
    transcript: { status: "completed", body: "Oats, bananas, coffee beans, olive oil, lemons." } }),
)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "svm-sync-shots-"))
const vault = path.join(tmp, "My vault")
const pluginDir = path.join(vault, ".obsidian/plugins", ID)
execFileSync("node", [path.join(repo, "build.mjs"), "--install", pluginDir])
fs.writeFileSync(path.join(pluginDir, "data.json"), JSON.stringify({ serverOverride: fake.url }))
fs.writeFileSync(path.join(vault, ".obsidian/community-plugins.json"), JSON.stringify([ID]))
fs.writeFileSync(path.join(vault, ".obsidian/appearance.json"), JSON.stringify({ theme: process.env.THEME || "obsidian" }))
fs.mkdirSync(path.join(tmp, "profile"))
fs.writeFileSync(path.join(tmp, "profile/obsidian.json"), JSON.stringify({ vaults: { v: { path: vault, ts: 1, open: true } } }))

const app = spawn(ELECTRON, [ASAR, `--user-data-dir=${path.join(tmp, "profile")}`, "--ozone-platform=headless",
  `--remote-debugging-port=${PORT}`, "--window-size=1400,860"], { stdio: "ignore", detached: true })
const cleanup = () => {
  try { process.kill(-app.pid, "SIGKILL") } catch {}
  fake.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}

try {
  let page
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null })
      page = (await browser.pages()).find((p) => p.url().startsWith("app://obsidian.md/index.html"))
    } catch {}
    if (!page) await sleep(500)
  }
  if (!page) throw new Error("Obsidian did not start")
  await page.setViewport({ width: 1400, height: 860, deviceScaleFactor: 2 })
  await page.waitForFunction(() => window.app?.workspace?.layoutReady, { timeout: 30000 })
  await page.evaluate(async (id) => { await app.plugins.setEnable(true); await app.plugins.enablePluginAndSave(id) }, ID)
  await page.waitForFunction((id) => !!app.plugins.plugins[id], {}, ID)
  await page.evaluate(() => {
    for (const b of document.querySelectorAll(".modal-container button")) if (b.textContent.startsWith("Trust author")) b.click()
    window.open = () => null
  })
  await page.evaluate(async (id) => {
    const p = app.plugins.plugins[id]
    let url = ""
    const open = window.open
    window.open = (u) => { url = String(u); return null }
    await p.connect()
    window.open = open
    await p.finishConnect({ token: "tok-1", state: new URL(url).searchParams.get("state") })
  }, ID)
  await page.waitForFunction(() => app.vault.getMarkdownFiles().length >= 4, { timeout: 15000 })
  await sleep(1000)

  // A memo's note, with the folder open beside it.
  await page.evaluate(async () => {
    for (const n of document.querySelectorAll(".notice")) n.remove()
    const file = app.vault.getMarkdownFiles().find((f) => f.basename.endsWith("Long run thoughts on pacing"))
    await app.workspace.getLeaf().openFile(file, { state: { mode: "preview" } })
    const explorer = app.workspace.getLeavesOfType("file-explorer")[0]
    explorer?.view.revealInFolder?.(file)
  })
  await sleep(1500)
  await page.evaluate(() => { for (const n of document.querySelectorAll(".notice")) n.remove() })
  await page.screenshot({ path: path.join(out, "note.png") })

  // The plugin's settings.
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.evaluate((id) => { app.setting.open(); app.setting.openTabById(id) }, ID)
    if (await page.waitForSelector(".vertical-tab-content .setting-item", { timeout: 3000 }).catch(() => null)) break
    await page.evaluate(() => app.setting.close())
  }
  await sleep(800)
  const modal = await page.$(".modal.mod-settings")
  await modal.screenshot({ path: path.join(out, "settings.png") })
  console.log("wrote images/note.png and images/settings.png")
} finally {
  cleanup()
}
