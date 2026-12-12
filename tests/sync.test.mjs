import { test } from "node:test"
import assert from "node:assert/strict"
import { runSync } from "../src/sync.ts"
import { DEFAULT_SETTINGS } from "../src/settings.ts"
import { renderNote, memoIdIn } from "../src/note.ts"

const NOW = new Date("2026-12-08T18:00:00Z")

function memo(overrides = {}) {
  return {
    id: 14, client_uuid: "UUID-14", recorded_at: "2026-12-08T16:18:42Z", updated_at: "2026-12-08T16:21:05Z",
    created_at: "2026-12-08T16:20:00Z", duration: 17, source: "watch", title: "Gift list", discarded_at: null,
    transcript: { status: "completed", body: "Buy a guitar." }, web_url: "https://svm.test/memos/14",
    audio_url: "https://svm.test/memos/14/audio", ...overrides,
  }
}

function fakeVault(files = {}) {
  const store = new Map(Object.entries(files))
  return {
    store,
    writes: [],
    async notesById() {
      const found = new Map()
      for (const [path, text] of store) {
        const id = typeof text === "string" && memoIdIn(text)
        if (id) found.set(id, path)
      }
      return found
    },
    exists: (path) => store.has(path),
    read: async (path) => store.get(path),
    async write(path, text) { this.writes.push(path); store.set(path, text) },
    async writeBinary(path, data) { store.set(path, data) },
    async rename(from, to) { store.set(to, store.get(from)); store.delete(from) },
    async ensureFolder() {},
  }
}

function server(memos, audio = {}, page = {}) {
  const calls = []
  const request = async ({ url, headers }) => {
    calls.push({ url, headers })
    if (url.endsWith("/audio.json")) return { status: 200, json: { url: "https://r2.test/signed", filename: "x.m4a" } }
    return { status: 200, json: { memos, synced_at: "2026-12-08T18:00:00.000000Z", next: null, ...page } }
  }
  const download = async (url, headers) => { calls.push({ url, headers }); return audio[url] ?? new ArrayBuffer(4) }
  return { request, download, calls }
}

const settings = (overrides = {}) => ({ ...DEFAULT_SETTINGS, token: "tok", serverOverride: "https://svm.test", ...overrides })
const run = (vault, srv, s = settings()) => runSync({ settings: s, vault, request: srv.request, download: srv.download, timeZone: "America/Los_Angeles", now: NOW })

test("new memos become notes in the folder, and the sync remembers where it got to", async () => {
  const vault = fakeVault()
  const result = await run(vault, server([memo()]))

  assert.match(vault.store.get("Solid Voice Memos/2026-12-08 Gift list.md"), /Buy a guitar\./)
  assert.equal(result.syncedAt, "2026-12-08T18:00:00.000000Z")
  assert.deepEqual(result.syncedIds, ["UUID-14"])
  assert.equal(result.counts.created, 1)
})

test("a note the Beelink sync wrote is adopted wherever it lives, not duplicated", async () => {
  const old = renderNote(memo({ title: "Old title" }), { timeZone: "America/Los_Angeles" })
  const vault = fakeVault({ "voice/solid-voice-memos/2026-12-08 Old title.md": old })

  await run(vault, server([memo()]))

  assert.equal(vault.store.size, 1)
  assert.match(vault.store.get("voice/solid-voice-memos/2026-12-08 Old title.md"), /^# Gift list$/m)
})

test("a note the user deleted isn't brought back", async () => {
  const vault = fakeVault()
  await run(vault, server([memo()]), settings({ syncedIds: ["UUID-14"] }))
  assert.equal(vault.store.size, 0)
})

test("a note that's already current isn't rewritten", async () => {
  const vault = fakeVault({ "a.md": renderNote(memo(), { timeZone: "America/Los_Angeles" }) })
  await run(vault, server([memo()]))
  assert.deepEqual(vault.writes, [])
})

test("with audio download on, the audio is saved and embedded, fetched without the token", async () => {
  const vault = fakeVault()
  const srv = server([memo()])
  await run(vault, srv, settings({ audio: "all" }))

  assert.ok(vault.store.get("Solid Voice Memos/audio/2026-12-08 Gift list.m4a") instanceof ArrayBuffer)
  assert.match(vault.store.get("Solid Voice Memos/2026-12-08 Gift list.md"), /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Gift list\.m4a\]\]$/m)
  const storage = srv.calls.find((c) => c.url === "https://r2.test/signed")
  assert.equal(storage.headers?.Authorization, undefined)
})

test("a past memo's note gets its audio once download is on", async () => {
  const vault = fakeVault({ "voice/2026-12-08 Gift list.md": renderNote(memo(), { timeZone: "America/Los_Angeles" }) })
  await run(vault, server([memo()]), settings({ audio: "all", syncedIds: ["UUID-14"] }))

  assert.ok(vault.store.get("Solid Voice Memos/audio/2026-12-08 Gift list.m4a") instanceof ArrayBuffer)
  assert.match(vault.store.get("voice/2026-12-08 Gift list.md"), /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Gift list\.m4a\]\]$/m)
})

test("new memos only: a memo uploaded before the choice keeps its link, even in a full sync", async () => {
  const before = memo({ id: 13, client_uuid: "UUID-13", title: "Old one", created_at: "2026-12-01T10:00:00Z" })
  const vault = fakeVault()
  const srv = server([before, memo()])
  await run(vault, srv, settings({ audio: "new", audioSince: "2026-12-05T00:00:00Z" }))

  assert.match(vault.store.get("Solid Voice Memos/2026-12-08 Old one.md"), /\[Listen\]\(https:\/\/svm\.test\/memos\/14\)/)
  assert.equal(vault.store.has("Solid Voice Memos/audio/2026-12-08 Old one.m4a"), false)
  assert.ok(vault.store.get("Solid Voice Memos/audio/2026-12-08 Gift list.m4a") instanceof ArrayBuffer)
  assert.equal(srv.calls.filter((c) => c.url.endsWith("/audio.json")).length, 1)
})

test("audio already in the vault stays in its note, even for a memo before the choice", async () => {
  const vault = fakeVault({ "Solid Voice Memos/audio/2026-12-08 Gift list.m4a": new ArrayBuffer(4) })
  const srv = server([memo()])
  await run(vault, srv, settings({ audio: "new", audioSince: "2026-12-09T00:00:00Z" }))

  assert.match(vault.store.get("Solid Voice Memos/2026-12-08 Gift list.md"), /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Gift list\.m4a\]\]$/m)
  assert.equal(srv.calls.filter((c) => c.url.endsWith("/audio.json")).length, 0)
})

test("a note made before its memo had a title is renamed once the title arrives", async () => {
  const untitled = renderNote(memo({ title: null }), { timeZone: "America/Los_Angeles" })
  const vault = fakeVault({ "voice/2026-12-08 0818 Voice memo.md": untitled })
  await run(vault, server([memo()]))

  assert.equal(vault.store.has("voice/2026-12-08 0818 Voice memo.md"), false)
  assert.match(vault.store.get("voice/2026-12-08 Gift list.md"), /^# Gift list$/m)
})

test("a note the user renamed keeps its name", async () => {
  const untitled = renderNote(memo({ title: null }), { timeZone: "America/Los_Angeles" })
  const vault = fakeVault({ "voice/Guitar.md": untitled })
  await run(vault, server([memo()]))

  assert.deepEqual([...vault.store.keys()], ["voice/Guitar.md"])
})

test("downloaded audio is renamed with its note, not fetched again", async () => {
  const untitled = renderNote(memo({ title: null }), { timeZone: "America/Los_Angeles", audioPath: "Solid Voice Memos/audio/2026-12-08 0818 Voice memo.m4a" })
  const vault = fakeVault({
    "voice/2026-12-08 0818 Voice memo.md": untitled,
    "Solid Voice Memos/audio/2026-12-08 0818 Voice memo.m4a": new ArrayBuffer(4),
  })
  const srv = server([memo()])
  await run(vault, srv, settings({ audio: "all" }))

  assert.ok(vault.store.get("Solid Voice Memos/audio/2026-12-08 Gift list.m4a") instanceof ArrayBuffer)
  assert.equal(vault.store.has("Solid Voice Memos/audio/2026-12-08 0818 Voice memo.m4a"), false)
  assert.match(vault.store.get("voice/2026-12-08 Gift list.md"), /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Gift list\.m4a\]\]$/m)
  assert.equal(srv.calls.filter((c) => c.url.endsWith("/audio.json")).length, 0)
})

test("two memos with the same title and day each keep their own audio", async () => {
  const twin = memo({ id: 15, client_uuid: "UUID-15", created_at: "2026-12-08T17:00:00Z" })
  const vault = fakeVault()
  await run(vault, server([memo(), twin]), settings({ audio: "all" }))
  const again = server([memo(), twin])
  await run(vault, again, settings({ audio: "all" }))

  assert.match(vault.store.get("Solid Voice Memos/2026-12-08 Gift list 2.md"), /^!\[\[Solid Voice Memos\/audio\/2026-12-08 Gift list 2\.m4a\]\]$/m)
  assert.equal(again.calls.filter((c) => c.url.endsWith("/audio.json")).length, 0, "nothing fetched twice")
})

test("a sync older than 30 days starts over, since purged memos drop out of the feed", async () => {
  const srv = server([])
  await run(fakeVault(), srv, settings({ syncedAt: "2026-11-01T00:00:00Z" }))
  assert.equal(srv.calls[0].url, "https://svm.test/memos.json")

  const recent = server([])
  await run(fakeVault(), recent, settings({ syncedAt: "2026-12-08T17:00:00Z" }))
  assert.match(recent.calls[0].url, /updated_since=/)
})

test("a refused audio link stops the sync with the server's answer, and saves nothing broken", async () => {
  const vault = fakeVault()
  const srv = server([memo()])
  const request = async (options) => options.url.endsWith("/audio.json") ? { status: 401, json: null } : srv.request(options)

  await assert.rejects(runSync({ settings: settings({ audio: "all" }), vault, request, download: srv.download, timeZone: "UTC", now: NOW }),
    (error) => error.signedOut === true)
  assert.equal(vault.store.size, 0)
})

test("a memo set aside after its note was written is tagged on the next sync, and untagged when put back", async () => {
  const vault = fakeVault()
  await run(vault, server([memo()]))
  const path = "Solid Voice Memos/2026-12-08 Gift list.md"
  vault.store.set(path, vault.store.get(path).replace("source: watch\n", "source: watch\ntags: [family]\n"))

  await run(vault, server([memo({ set_aside: true, set_aside_at: "2026-12-08T17:00:00Z" })]), settings({ syncedIds: ["UUID-14"] }))
  assert.match(vault.store.get(path), /^tags: \[family, set-aside\]$/m)
  assert.match(vault.store.get(path), /^svm_set_aside: true$/m)
  assert.match(vault.store.get(path), /Buy a guitar\./)

  await run(vault, server([memo({ set_aside: false, set_aside_at: null })]), settings({ syncedIds: ["UUID-14"] }))
  assert.match(vault.store.get(path), /^tags: \[family\]$/m)
  assert.doesNotMatch(vault.store.get(path), /svm_set_aside/)
})

test("notes are dated in the account's time zone when the server says it, not the computer's", async () => {
  const vault = fakeVault()
  await run(vault, server([memo()], {}, { time_zone: "Asia/Tokyo" }))

  assert.ok(vault.store.has("Solid Voice Memos/2026-12-09 Gift list.md"), [...vault.store.keys()].join(", "))
})

test("a server that doesn't say a time zone leaves the computer's", async () => {
  const vault = fakeVault()
  await run(vault, server([memo()]))

  assert.ok(vault.store.has("Solid Voice Memos/2026-12-08 Gift list.md"))
})
