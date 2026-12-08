import type { Memo } from "./note.ts"

// What the vault knows about a memo: the note carrying its svm_id, if any,
// and whether this plugin has ever written one (so a missing note means the
// user deleted it).
export interface Known {
  path: string | null
  synced: boolean
}

export type Plan = { action: "create" } | { action: "update"; path: string } | { action: "wait" } | { action: "skip" }

export function planMemo(memo: Pick<Memo, "discarded_at" | "transcript">, known: Known): Plan {
  if (memo.discarded_at) return { action: "skip" }
  if (memo.transcript?.status !== "completed") return { action: "wait" }
  if (known.path) return { action: "update", path: known.path }
  if (known.synced) return { action: "skip" }
  return { action: "create" }
}
