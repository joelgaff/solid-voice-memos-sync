// A stand-in for Solid Voice Memos with just what the plugin calls: the
// changes feed, audio links, the audio itself and revoking a token.
import http from "node:http"

export function startFakeServer() {
  const state = {
    memos: [],
    revoked: new Set(["revoked-token"]),
    requests: [],
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost")
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "")
    state.requests.push({ method: req.method, path: url.pathname, token })
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" })
      res.end(body === undefined ? "" : JSON.stringify(body))
    }

    if (url.pathname.startsWith("/storage/")) {
      res.writeHead(200, { "Content-Type": "audio/mp4" })
      return res.end(Buffer.from("fake audio"))
    }
    if (!token || state.revoked.has(token)) return json(401, { error: "unauthorized" })

    if (req.method === "GET" && url.pathname === "/memos.json") {
      return json(200, { memos: state.memos, synced_at: new Date().toISOString(), next: null, full_resync_after: 2592000 })
    }
    const audio = url.pathname.match(/^\/memos\/(\d+)\/audio\.json$/)
    if (req.method === "GET" && audio) {
      return json(200, { url: `${base()}/storage/${audio[1]}.m4a`, filename: `${audio[1]}.m4a`, content_type: "audio/mp4" })
    }
    if (req.method === "DELETE" && url.pathname === "/current_device") {
      state.revoked.add(token)
      return json(204)
    }
    json(404, { error: "not found" })
  })

  const base = () => `http://127.0.0.1:${server.address().port}`
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ state, url: base(), close: () => server.close() })))
}

let nextId = 1
export function memo(overrides = {}) {
  const id = nextId++
  const now = new Date().toISOString()
  return {
    id, client_uuid: `E2E-${id}`, source: "watch", recorded_at: "2026-12-08T16:18:42Z", created_at: now, updated_at: now,
    duration: 17, title: `Memo ${id}`, discarded_at: null, set_aside: false, set_aside_at: null,
    transcript: { status: "completed", body: `Words of memo ${id}.` },
    web_url: `https://svm.test/memos/${id}`, audio_url: `https://svm.test/memos/${id}/audio`, ...overrides,
  }
}
