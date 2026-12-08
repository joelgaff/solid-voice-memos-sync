import { test } from "node:test"
import assert from "node:assert/strict"
import { planMemo } from "../src/plan.ts"

const memo = {
  client_uuid: "A1", discarded_at: null, transcript: { status: "completed", body: "Hi." },
}
const nothing = { path: null, synced: false }

test("a new memo with its transcript gets a note", () => {
  assert.deepEqual(planMemo(memo, nothing), { action: "create" })
})

test("a memo still being transcribed waits for its transcript", () => {
  assert.deepEqual(planMemo({ ...memo, transcript: { status: "processing", body: null } }, nothing), { action: "wait" })
  assert.deepEqual(planMemo({ ...memo, transcript: null }, nothing), { action: "wait" })
})

test("a memo with a note in the vault updates that note, wherever it was moved", () => {
  assert.deepEqual(planMemo(memo, { path: "Elsewhere/renamed.md", synced: true }), { action: "update", path: "Elsewhere/renamed.md" })
})

test("a note the user deleted stays deleted", () => {
  assert.deepEqual(planMemo(memo, { path: null, synced: true }), { action: "skip" })
})

test("a memo trashed in Solid Voice Memos leaves its note alone", () => {
  const trashed = { ...memo, discarded_at: "2026-12-08T10:00:00Z" }
  assert.deepEqual(planMemo(trashed, { path: "x.md", synced: true }), { action: "skip" })
  assert.deepEqual(planMemo(trashed, nothing), { action: "skip" })
})
