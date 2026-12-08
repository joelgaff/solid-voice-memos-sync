// Vault paths, without Obsidian's API so they can be tested.

export function normalizeFolder(folder: string): string {
  return folder.trim().replace(/^\/+|\/+$/g, "")
}

function join(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name
}

export function splitPath(path: string): { folder: string; name: string } {
  const slash = path.lastIndexOf("/")
  return { folder: slash < 0 ? "" : path.slice(0, slash), name: path.slice(slash + 1) }
}

export function audioPathFor(audioFolder: string, noteName: string): string {
  return join(audioFolder, noteName.replace(/\.md$/, ".m4a"))
}

export function freePath(folder: string, name: string, exists: (path: string) => boolean): string {
  const dot = name.lastIndexOf(".")
  const base = name.slice(0, dot)
  const ext = name.slice(dot)
  let candidate = join(folder, name)
  for (let n = 2; exists(candidate); n++) candidate = join(folder, `${base} ${n}${ext}`)
  return candidate
}
