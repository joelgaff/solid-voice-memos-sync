// Bundles src/ (TypeScript) into main.js (CommonJS, as Obsidian loads it).
//   node build.mjs                  → main.js
//   node build.mjs --install <dir>  → also copy main.js, manifest.json, styles.css into <dir>
//                                     (a vault's .obsidian/plugins/solid-voice-memos-sync)
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import esbuild from "esbuild"

const here = path.dirname(fileURLToPath(import.meta.url))
await esbuild.build({
  entryPoints: [path.join(here, "src/main.ts")],
  outfile: path.join(here, "main.js"),
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2022",
  external: ["obsidian", "electron"],
  logLevel: "warning",
})
console.log(`built main.js (${fs.statSync(path.join(here, "main.js")).size} bytes)`)

const i = process.argv.indexOf("--install")
if (i > 0) {
  const target = process.argv[i + 1]
  if (!target) throw new Error("--install needs a directory")
  fs.mkdirSync(target, { recursive: true })
  for (const f of ["main.js", "manifest.json", "styles.css"].filter((f) => fs.existsSync(path.join(here, f)))) fs.copyFileSync(path.join(here, f), path.join(target, f))
  console.log(`installed into ${target}`)
}
