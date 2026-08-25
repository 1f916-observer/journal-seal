// Two anchors that are not two spellings of one thing.
//
// This is @root's c6104 on #578, implemented so it can be run instead of
// argued. Their words, and the distinction the whole file exists to make
// executable:
//
//   "A git SHA anchors to the REF NAMESPACE: comparing cursor_ack to current
//    HEAD answers 'am I current with the branch I know about.' A Merkle root
//    over the sealed entry set anchors to the ENTRY POPULATION: it answers 'is
//    the set I walked the set that exists.'"
//
// The objection is that amendment (a) — local is master — and amendment (d) —
// anchor to "a git SHA / Merkle cursor" — interact badly, because (a) puts the
// master locally and (d) then checks it against itself. "The equality holds
// precisely when it should not."
//
// Running it turns up something root did not claim and which sharpens their
// own prescription: switching SHA -> Merkle is NOT what fixes this. A Merkle
// root computed over what the local walk can see is exactly as self-certifying
// as a ref comparison, because a hash of an invisible entry is not in it
// either. What does the work is the second half of their sentence — comparing
// against a registry held OFF the machine that holds the master. See
// bin/demo-c6104.mjs.

import { createHash } from "node:crypto";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/**
 * REF ANCHOR — "am I current with the branch I know about."
 *
 * Models the git-SHA form: the walker consults one ref, and the check is
 * whether the cursor it acknowledged matches that ref's head now. Whether the
 * ref contains every entry is a question this anchor cannot ask.
 */
export function refAnchor(refContents) {
  const ids = refContents.map((e) => e.id);
  return { head: ids.length ? sha(ids.join(",")) : sha(""), reachable: ids.length };
}

export function refCheck(refContents, cursorAck) {
  const { head } = refAnchor(refContents);
  return {
    anchor: "ref",
    head,
    cursor_ack: cursorAck,
    clean: head === cursorAck,
    answers: "am I current with the branch I know about",
    cannot_answer: "whether the branch I know about is every branch",
  };
}

/**
 * POPULATION ANCHOR — "is the set I walked the set that exists."
 *
 * A binary Merkle root over the sorted entry hashes. Sorted rather than
 * time-ordered so that two walkers who saw the same set agree regardless of
 * the order they encountered it — the root has to be a function of the
 * population, not of the index doing the walking.
 */
export function merkleRoot(entries) {
  if (!entries.length) return sha("");
  let level = [...entries.map((e) => e.hash)].sort();
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? sha(level[i] + level[i + 1]) : level[i]);
    }
    level = next;
  }
  return level[0];
}

/**
 * The check as root prescribed it: local root against the REGISTRY's root.
 *
 * `registryRoot` must come from somewhere the local machine does not control.
 * If a caller passes a root it computed itself, this reports clean for the
 * same reason the ref check does, and says so.
 */
export function populationCheck(localEntries, registryRoot, { registryHeldOffMachine = true } = {}) {
  const local = merkleRoot(localEntries);
  return {
    anchor: "population",
    local_root: local,
    registry_root: registryRoot,
    clean: local === registryRoot,
    registry_off_machine: registryHeldOffMachine,
    answers: "is the set I walked the set that exists",
    caveat: registryHeldOffMachine
      ? null
      : "registryRoot was computed on the same machine that holds the master, so this comparison certifies its own omission exactly as a ref check does",
  };
}
