import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS, serverFor, connectUrl, acceptConnection } from "../src/settings.ts"

test("the defaults match the plan", () => {
  assert.equal(DEFAULT_SETTINGS.folder, "Solid Voice Memos")
  assert.equal(DEFAULT_SETTINGS.audioFolder, "Solid Voice Memos/audio")
  assert.equal(DEFAULT_SETTINGS.downloadAudio, false)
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
