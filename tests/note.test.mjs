// Run: npm test
import { test } from "node:test"
import assert from "node:assert/strict"
import { formatDuration } from "../src/note.ts"

test("formatDuration matches the notes the Beelink sync already wrote", () => {
  assert.equal(formatDuration(17.4), "17s")
  assert.equal(formatDuration(65), "1m 5s")
  assert.equal(formatDuration(3603), "1h 0m 3s")
  assert.equal(formatDuration(0), "0s")
})
