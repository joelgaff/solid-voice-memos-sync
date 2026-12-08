// Run: npm test
import { test } from "node:test"
import assert from "node:assert/strict"
import { formatDuration, noteFileName, renderNote, mergeNote, memoIdIn } from "../src/note.ts"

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

test("renderNote embeds downloaded audio, with the web link under it for devices without the file", () => {
  const note = renderNote(memo, { timeZone: "America/Los_Angeles", audioPath: "Solid Voice Memos/audio/2026-12-08 Christmas list.m4a" })
  assert.match(note, /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Christmas list\.m4a\]\]\n\[Open in Solid Voice Memos\]\(https:\/\/solidvoicememos\.com\/memos\/14\)$/m)
  assert.doesNotMatch(note, /Listen/)
})

test("renderNote titles an untitled memo by its time", () => {
  assert.match(renderNote({ ...memo, title: null }, { timeZone: "America/Los_Angeles" }), /^# Voice memo, 2026-12-08 08:18$/m)
})

test("mergeNote refreshes the block and its own frontmatter, keeping everything the user added", () => {
  const before = renderNote(memo, { timeZone: "America/Los_Angeles" })
    .replace("source: watch\n", "source: watch\ntags: [family]\n")
    .replace(/$/, "\nMy own thoughts.\n")
  const changed = { ...memo, title: "Gift list", updated_at: "2026-12-09T10:00:00Z", transcript: { status: "completed", body: "Better words." } }

  const after = mergeNote(before, renderNote(changed, { timeZone: "America/Los_Angeles" }))

  assert.match(after, /^# Gift list$/m)
  assert.match(after, /^Better words\.$/m)
  assert.match(after, /^updated_at: 2026-12-09T02:00:00-08:00$/m)
  assert.match(after, /^tags: \[family\]$/m)
  assert.match(after, /^My own thoughts\.$/m)
  assert.doesNotMatch(after, /Christmas/)
})

test("mergeNote adds frontmatter fields an older note lacks", () => {
  const old = renderNote(memo, { timeZone: "America/Los_Angeles" }).replace(/^updated_at: .*\n/m, "")
  const after = mergeNote(old, renderNote(memo, { timeZone: "America/Los_Angeles" }))
  assert.match(after, /^updated_at: 2026-12-08T08:21:05-08:00\n---$/m)
})

test("mergeNote leaves a note without the managed block alone", () => {
  const mine = "---\nsvm_id: 6362A066-BDE2-4B01-A613-2E19F868E18C\n---\nI rewrote this myself.\n"
  assert.equal(mergeNote(mine, renderNote(memo, { timeZone: "America/Los_Angeles" })), mine)
})

test("memoIdIn reads the memo id from a note's frontmatter, and nowhere else", () => {
  assert.equal(memoIdIn(renderNote(memo, { timeZone: "America/Los_Angeles" })), memo.client_uuid)
  assert.equal(memoIdIn("# A note\n\nsvm_id: not-frontmatter\n"), undefined)
  assert.equal(memoIdIn("---\ntags: x\n---\nsvm_id: below\n"), undefined)
})
