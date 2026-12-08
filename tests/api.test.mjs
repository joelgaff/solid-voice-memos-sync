import { test } from "node:test"
import assert from "node:assert/strict"
import { fetchChanges, ApiError } from "../src/api.ts"

function fakeServer(pages) {
  const calls = []
  const request = async ({ url, headers }) => {
    calls.push({ url, headers })
    const page = pages.shift()
    return { status: page.status ?? 200, json: page }
  }
  return { request, calls }
}

test("fetchChanges asks for everything since the last sync, following pages", async () => {
  const { request, calls } = fakeServer([
    { memos: [{ id: 1 }], synced_at: "2026-12-08T10:00:00.000000Z", next: { updated_since: "2026-12-08T09:00:00.123456Z", after_id: 1, limit: 200 } },
    { memos: [{ id: 2 }], synced_at: "2026-12-08T10:00:01.000000Z", next: null },
  ])

  const result = await fetchChanges({ server: "https://svm.test", token: "tok", since: "2026-12-07T00:00:00Z", request })

  assert.deepEqual(result.memos.map((m) => m.id), [1, 2])
  assert.equal(result.syncedAt, "2026-12-08T10:00:00.000000Z", "the first page's time, so nothing changed mid-sync is missed")
  assert.equal(calls[0].url, "https://svm.test/memos.json?updated_since=2026-12-07T00%3A00%3A00Z")
  assert.equal(calls[1].url, "https://svm.test/memos.json?updated_since=2026-12-08T09%3A00%3A00.123456Z&after_id=1&limit=200")
  assert.equal(calls[0].headers.Authorization, "Bearer tok")
})

test("fetchChanges asks for everything on a first sync", async () => {
  const { request, calls } = fakeServer([{ memos: [], synced_at: "2026-12-08T10:00:00Z", next: null }])
  await fetchChanges({ server: "https://svm.test/", token: "tok", since: null, request })
  assert.equal(calls[0].url, "https://svm.test/memos.json")
})

test("fetchChanges reports a revoked token so the plugin can ask to reconnect", async () => {
  const { request } = fakeServer([{ status: 401 }])
  await assert.rejects(fetchChanges({ server: "https://svm.test", token: "old", since: null, request }),
    (error) => error instanceof ApiError && error.signedOut)
})
