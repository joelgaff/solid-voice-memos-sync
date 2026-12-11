import { test } from "node:test"
import assert from "node:assert/strict"
import { fetchChanges, revokeToken, audioLink, ApiError } from "../src/api.ts"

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

test("revokeToken ends the connection on the server", async () => {
  const calls = []
  const request = async (options) => { calls.push(options); return { status: 204, json: null } }

  assert.equal(await revokeToken({ server: "https://svm.test/", token: "tok", request }), true)
  assert.deepEqual(calls, [{ url: "https://svm.test/current_device", method: "DELETE", headers: { Authorization: "Bearer tok", Accept: "application/json" } }])
})

test("revokeToken counts a token the server already refuses as ended, and reports anything else", async () => {
  const answering = (status) => async () => ({ status, json: null })
  const offline = async () => { throw new Error("offline") }

  assert.equal(await revokeToken({ server: "https://svm.test", token: "tok", request: answering(401) }), true)
  assert.equal(await revokeToken({ server: "https://svm.test", token: "tok", request: answering(500) }), false)
  assert.equal(await revokeToken({ server: "https://svm.test", token: "tok", request: offline }), false)
})

test("audioLink asks for a memo's audio by its address, never its number", async () => {
  const { request, calls } = fakeServer([{ url: "https://r2.test/signed" }])
  const url = await audioLink({ server: "https://svm.test", token: "tok", request }, "6F1C2A9E-0000-4000-8000-000000000001")

  assert.equal(url, "https://r2.test/signed")
  assert.equal(calls[0].url, "https://svm.test/memos/6f1c2a9e000040008000000000000001/audio.json")
})
