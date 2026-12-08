import { test } from "node:test"
import assert from "node:assert/strict"
import { audioPathFor, freePath, normalizeFolder, splitPath } from "../src/paths.ts"

test("audio is named like its note, in the audio folder", () => {
  assert.equal(audioPathFor("Solid Voice Memos/audio", "2026-12-08 Gift list.md"), "Solid Voice Memos/audio/2026-12-08 Gift list.m4a")
})

test("a taken name gets a number, like the Beelink sync did", () => {
  const taken = new Set(["Memos/2026-12-08 Gift list.md", "Memos/2026-12-08 Gift list 2.md"])
  assert.equal(freePath("Memos", "2026-12-08 Gift list.md", (p) => taken.has(p)), "Memos/2026-12-08 Gift list 3.md")
  assert.equal(freePath("Memos", "2026-12-08 Other.md", (p) => taken.has(p)), "Memos/2026-12-08 Other.md")
})

test("folders are tidied, and empty means the vault's top level", () => {
  assert.equal(normalizeFolder(" /voice/solid-voice-memos/ "), "voice/solid-voice-memos")
  assert.equal(normalizeFolder(""), "")
  assert.equal(freePath("", "a.md", () => false), "a.md")
})

test("splitPath separates the folder from the file name", () => {
  assert.deepEqual(splitPath("voice/memos/a.md"), { folder: "voice/memos", name: "a.md" })
  assert.deepEqual(splitPath("a.md"), { folder: "", name: "a.md" })
})
