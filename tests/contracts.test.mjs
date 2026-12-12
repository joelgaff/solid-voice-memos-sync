// The server's real answers, saved by its own tests, read the way the plugin
// reads them. Solid Voice Memos' CI points SVM_CONTRACTS at those samples;
// elsewhere (they live in the app's repo) these tests are skipped.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fetchChanges } from "../src/api.ts"
import { renderNote, memoIdIn } from "../src/note.ts"

const dir = process.env.SVM_CONTRACTS
const skip = dir ? false : "set SVM_CONTRACTS to the app repo's contracts folder"
const sample = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"))

test("the server's sync page becomes notes", { skip }, async () => {
  const page = sample("memos_page.json")
  const request = async () => ({ status: 200, json: page })
  const { memos, syncedAt } = await fetchChanges({ server: "https://svm.test", token: "tok", since: null, request })

  assert.equal(syncedAt, page.synced_at)
  assert.equal(typeof page.time_zone, "string", "the feed says the account's time zone")
  const memo = memos[0]
  const note = renderNote(memo, { timeZone: "America/Los_Angeles" })
  assert.equal(memoIdIn(note), memo.client_uuid, "notes are keyed by the memo's UUID")
  assert.ok(note.includes(memo.transcript.body), "the transcript is in the note")
  assert.ok(note.includes(memo.web_url), "the note links to the memo's page")
  assert.match(memo.web_url, /\/memos\/[0-9a-f]{32}$/, "memo pages are addressed by UUID")
})

test("a set-aside memo from the server is tagged", { skip }, () => {
  const memo = sample("memos_page.json").memos[0]
  assert.equal(memo.set_aside, true)
  assert.match(renderNote(memo, { timeZone: "UTC" }), /set-aside/)
})
