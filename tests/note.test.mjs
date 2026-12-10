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

// Set aside: a tag and a property, written from the server's value every time.
const setAside = { ...memo, set_aside: true, set_aside_at: "2026-12-09T10:00:00Z" }
const LA = { timeZone: "America/Los_Angeles" }
const frontmatter = (note) => /^---\n([\s\S]*?)\n---\n/.exec(note)[1]

test("renderNote tags a set-aside memo and marks it with a property", () => {
  assert.equal(frontmatter(renderNote(setAside, LA)), `svm_id: 6362A066-BDE2-4B01-A613-2E19F868E18C
recorded_at: 2026-12-08T08:18:42-08:00
updated_at: 2026-12-08T08:21:05-08:00
duration: 17s
source: watch
svm_set_aside: true
tags:
  - set-aside`)
})

test("renderNote writes neither for a memo that isn't set aside", () => {
  const note = renderNote({ ...memo, set_aside: false }, LA)
  assert.doesNotMatch(note, /set.aside/)
  assert.doesNotMatch(note, /^tags:/m)
})

test("mergeNote adds the tag to the user's block list of tags, keeping theirs", () => {
  const before = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags:\n  - family\n  - kids\nmood: happy\n")
  const after = mergeNote(before, renderNote(setAside, LA))
  assert.match(frontmatter(after), /^tags:\n {2}- family\n {2}- kids\n {2}- set-aside\nmood: happy$/m)
  assert.match(frontmatter(after), /^svm_set_aside: true$/m)
})

test("mergeNote adds the tag to the user's inline list of tags", () => {
  const before = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags: [family, kids]\n")
  const after = mergeNote(before, renderNote(setAside, LA))
  assert.match(frontmatter(after), /^tags: \[family, kids, set-aside\]$/m)
})

test("mergeNote adds the tag to a single tag the user typed", () => {
  const before = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags: family\n")
  const after = mergeNote(before, renderNote(setAside, LA))
  assert.match(frontmatter(after), /^tags:\n {2}- family\n {2}- set-aside$/m)
})

test("mergeNote adds tags to a note that had none", () => {
  const after = mergeNote(renderNote(memo, LA), renderNote(setAside, LA))
  assert.equal(frontmatter(after), frontmatter(renderNote(setAside, LA)))
})

test("mergeNote doesn't add the tag twice, however the user wrote it", () => {
  const once = mergeNote(renderNote(memo, LA), renderNote(setAside, LA))
  assert.equal(mergeNote(once, renderNote(setAside, LA)), once)

  const quoted = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags:\n  - \"#set-aside\"\n")
  assert.equal((mergeNote(quoted, renderNote(setAside, LA)).match(/set-aside/g) ?? []).length, 1)
})

test("mergeNote puts back: takes out the tag and the property, keeping the user's tags", () => {
  const block = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags:\n  - family\nmood: happy\n")
  const blockAside = mergeNote(block, renderNote(setAside, LA))
  assert.equal(mergeNote(blockAside, renderNote(memo, LA)), block)

  const inline = renderNote(memo, LA).replace("source: watch\n", "source: watch\ntags: [family]\n")
  const inlineAside = mergeNote(inline, renderNote(setAside, LA))
  assert.equal(mergeNote(inlineAside, renderNote(memo, LA)), inline)
})

test("mergeNote puts back a note whose only tag was set-aside to no tags at all", () => {
  const aside = mergeNote(renderNote(memo, LA), renderNote(setAside, LA))
  assert.equal(mergeNote(aside, renderNote(memo, LA)), renderNote(memo, LA))
})

test("the server's value wins over edits in Obsidian", () => {
  const edited = renderNote(setAside, LA).replace("svm_set_aside: true", "svm_set_aside: false").replace("  - set-aside\n", "")
  const after = mergeNote(edited, renderNote(setAside, LA))
  assert.match(frontmatter(after), /^svm_set_aside: true$/m)
  assert.match(frontmatter(after), /^ {2}- set-aside$/m)

  const added = renderNote(memo, LA).replace("source: watch\n", "source: watch\nsvm_set_aside: true\ntags: [set-aside, family]\n")
  assert.match(frontmatter(mergeNote(added, renderNote(memo, LA))), /^tags: \[family\]$/m)
  assert.doesNotMatch(mergeNote(added, renderNote(memo, LA)), /svm_set_aside/)
})
