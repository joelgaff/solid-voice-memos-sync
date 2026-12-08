// Run: npm test
import { test } from "node:test"
import assert from "node:assert/strict"
import { formatDuration, noteFileName, renderNote } from "../src/note.ts"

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

test("renderNote writes frontmatter and a managed block, linking to the memo's page", () => {
  assert.equal(renderNote(memo, { timeZone: "America/Los_Angeles" }), `---
svm_id: 6362A066-BDE2-4B01-A613-2E19F868E18C
recorded_at: 2026-12-08T08:18:42-08:00
updated_at: 2026-12-08T08:21:05-08:00
duration: 17s
source: watch
---
<!-- solid-voice-memos:start -->
# Christmas list: items/ideas

Date: 2026-12-08 08:18

## Transcript

Christmas list items to buy.

[Listen](https://solidvoicememos.com/memos/14)
<!-- solid-voice-memos:end -->
`)
})

test("renderNote embeds downloaded audio instead of linking to the web", () => {
  const note = renderNote(memo, { timeZone: "America/Los_Angeles", audioPath: "Solid Voice Memos/audio/2026-12-08 Christmas list.m4a" })
  assert.match(note, /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Christmas list\.m4a\]\]$/m)
  assert.doesNotMatch(note, /Listen/)
})

test("renderNote titles an untitled memo by its time", () => {
  assert.match(renderNote({ ...memo, title: null }, { timeZone: "America/Los_Angeles" }), /^# Voice memo, 2026-12-08 08:18$/m)
})
