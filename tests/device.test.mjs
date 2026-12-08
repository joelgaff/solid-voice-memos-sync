import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_SETTINGS } from "../src/settings.ts"
import { syncsHere, claimSync, adoptOlderInstall } from "../src/device.ts"

// Each device keeps its own id outside the plugin's settings, which a vault
// sync service may copy to other devices along with the token.
const connected = claimSync({ ...DEFAULT_SETTINGS, token: "tok" }, "beelink")

test("the device that connected syncs; a copy of its settings on another device stands by", () => {
  assert.equal(syncsHere(connected, "beelink"), true)
  assert.equal(syncsHere(connected, "iphone"), false)
})

test("nothing syncs without a connection", () => {
  assert.equal(syncsHere({ ...connected, token: "" }, "beelink"), false)
})

test("taking over moves the sync to this device, and the other stops", () => {
  const moved = claimSync(connected, "iphone")
  assert.equal(syncsHere(moved, "iphone"), true)
  assert.equal(syncsHere(moved, "beelink"), false)
})

test("an install from before standby keeps syncing where it is", () => {
  const older = { ...DEFAULT_SETTINGS, token: "tok" }
  assert.equal(syncsHere(adoptOlderInstall(older, "beelink"), "beelink"), true)
  assert.equal(adoptOlderInstall(connected, "iphone"), connected)
  assert.equal(adoptOlderInstall(DEFAULT_SETTINGS, "iphone"), DEFAULT_SETTINGS)
})
