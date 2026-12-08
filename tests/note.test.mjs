// Run: npm test
import { test } from "node:test"
import assert from "node:assert/strict"
import { formatDuration, noteFileName } from "../src/note.ts"

test("formatDuration matches the notes the Beelink sync already wrote", () => {
  assert.equal(formatDuration(17.4), "17s")
  assert.equal(formatDuration(65), "1m 5s")
  assert.equal(formatDuration(3603), "1h 0m 3s")
  assert.equal(formatDuration(0), "0s")
})

const memo = {
  id: 14,
  client_uuid: "6362A066-BDE2-4B01-A613-2E19F868E18C",
  recorded_at: "2026-12-08T16:18:42Z",
  updated_at: "2026-12-08T16:21:05Z",
  duration: 17.4,
  source: "watch",
  title: "Christmas list: items/ideas",
  discarded_at: null,
  transcript: { status: "completed", body: "Christmas list items to buy." },
  web_url: "https://solidvoicememos.com/memos/14",
}

test("noteFileName is the local date and the title, made safe for any file system", () => {
  assert.equal(noteFileName(memo, "America/Los_Angeles"), "2026-12-08 Christmas list- items-ideas.md")
  assert.equal(noteFileName(memo, "Asia/Tokyo"), "2026-12-09 Christmas list- items-ideas.md")
})

test("noteFileName falls back to the time when there's no title yet", () => {
  assert.equal(noteFileName({ ...memo, title: "  " }, "America/Los_Angeles"), "2026-12-08 0818 Voice memo.md")
})

test("noteFileName keeps long titles to 80 characters", () => {
  const name = noteFileName({ ...memo, title: "word ".repeat(40) }, "America/Los_Angeles")
  assert.equal(name.length, "2026-12-08 ".length + 80 + ".md".length - 1)
})
