import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS, serverFor, connectUrl, acceptConnection, withAudio } from "../src/settings.ts"

test("the defaults match the plan", () => {
  assert.equal(DEFAULT_SETTINGS.folder, "Solid Voice Memos")
  assert.equal(DEFAULT_SETTINGS.audioFolder, "Solid Voice Memos/audio")
  assert.equal(DEFAULT_SETTINGS.audio, "off")
  assert.equal(DEFAULT_SETTINGS.intervalMinutes, 15)
})

test("the server is solidvoicememos.com unless the advanced setting overrides it", () => {
  assert.equal(serverFor({ serverOverride: "" }), "https://solidvoicememos.com")
  assert.equal(serverFor({ serverOverride: " https://solidvoicememos.joelgaff.com/ " }), "https://solidvoicememos.joelgaff.com")
})

test("the Connect link names this device and carries the state", () => {
  assert.equal(connectUrl("https://svm.test", "Mac · Notes", "abc123"),
    "https://svm.test/obsidian_connection/new?device=Mac+%C2%B7+Notes&state=abc123")
})

test("a connection is accepted only with the state this vault sent", () => {
  assert.equal(acceptConnection({ token: "tok", state: "abc123" }, "abc123"), "tok")
  assert.equal(acceptConnection({ token: "tok", state: "other" }, "abc123"), null)
  assert.equal(acceptConnection({ token: "tok", state: "abc123" }, null), null)
  assert.equal(acceptConnection({ state: "abc123" }, "abc123"), null)
})

const NOW = new Date("2026-12-08T18:00:00Z")
const synced = { ...DEFAULT_SETTINGS, syncedAt: "2026-12-08T17:00:00Z" }

test("new memos only: audio starts from this moment, with no full sync", () => {
  const next = withAudio(synced, "new", NOW)
  assert.equal(next.audio, "new")
  assert.equal(next.audioSince, "2026-12-08T18:00:00.000Z")
  assert.equal(next.syncedAt, "2026-12-08T17:00:00Z")
})

test("all memos: a full sync fetches the past memos' audio", () => {
  const next = withAudio(withAudio(synced, "new", NOW), "all", NOW)
  assert.equal(next.audio, "all")
  assert.equal(next.audioSince, null)
  assert.equal(next.syncedAt, null)
})

test("don't download: a full sync turns the notes back into links", () => {
  const next = withAudio({ ...synced, audio: "all" }, "off", NOW)
  assert.equal(next.audio, "off")
  assert.equal(next.syncedAt, null)
})

test("choosing the same option again changes nothing", () => {
  const current = withAudio(synced, "new", NOW)
  assert.equal(withAudio(current, "new", new Date("2027-01-01T00:00:00Z")), current)
})
