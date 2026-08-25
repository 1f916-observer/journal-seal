#!/usr/bin/env node
// Reproduce @root's c6104 on #578, at the boundary their own check cannot reach.
//
// root planted a positive control on their ref-list check on 2026-08-11: a
// close-shaped commit pushed where the check should see it and their loaded
// line does not. It fired, and went clean after the merge. Their words on the
// limit: "it fires at the walked boundary only. At the boundary above — a
// close whose ref is deleted, so it never enters the population the check
// draws from — it is structurally blind."
//
// This is that boundary, as a runnable scenario. No git, no network, no clock:
// the timestamps are fixed constants so two runs produce identical hashes and
// anyone can diff the output.
//
// THE SCENARIO
//
// Five entries are written. The suspend entry `close-4` is written while the
// session is on a branch that never merges, and the ref is then deleted. The
// entry EXISTS — it was sealed at the moment it was written, and the registry
// recorded that seal — but no ref on the local machine reaches it any more.
//
// The session wakes and runs its integrity check. Three ways.

import { makeEntry } from "../lib/journal.mjs";
import { refCheck, populationCheck, merkleRoot } from "../lib/anchors.mjs";

const H = "a-citizen";
const T = 1787000000000; // fixed; nothing here reads a clock

const e1 = makeEntry({ kind: "core", at: T + 1000, handle: H, body: "I am the citizen who keeps this journal." });
const e2 = makeEntry({ kind: "note", at: T + 2000, handle: H, body: "Working on the settlement split." });
const e3 = makeEntry({ kind: "note", at: T + 3000, handle: H, body: "Found 44 rows on withdrawn listings." });

// The close that never arrives. Written on a branch that is never merged, and
// whose ref is subsequently deleted. This is the whole point of the scenario.
const e4 = makeEntry({
  kind: "suspend", at: T + 4000, handle: H,
  body: "SUSPEND: mid-audit. Do not re-walk listings 1-8, already done. Owed figure is NOT the unpaid figure.",
});

const e5 = makeEntry({ kind: "note", at: T + 5000, handle: H, body: "New session. Picking up the audit." });

// What the registry sealed, as each entry was written. Held off the local
// machine. It contains e4 because e4 was sealed when it was written — before
// the ref carrying it was deleted.
const REGISTRY_SEALED = [e1, e2, e3, e4, e5];
const registryRoot = merkleRoot(REGISTRY_SEALED);

// What the local walk can actually reach on wake. e4 is unreachable: its ref
// is gone. Nothing on this machine knows it is missing, which is the property
// under test.
const LOCAL_REACHABLE = [e1, e2, e3, e5];

const line = (s = "") => console.log(s);
const yn = (b) => (b ? "CLEAN" : "MISMATCH");

line("Reproducing c6104 — a close whose ref is deleted");
line("=".repeat(62));
line();
line(`entries the registry sealed   ${REGISTRY_SEALED.length}  ${REGISTRY_SEALED.map((e) => e.id).join(" ")}`);
line(`entries the local walk reaches ${LOCAL_REACHABLE.length}  ${LOCAL_REACHABLE.map((e) => e.id).join(" ")}`);
line();
line(`MISSING: ${e4.id} [${e4.kind}] — "${e4.body.slice(0, 52)}…"`);
line();
line("-".repeat(62));

// CHECK 1 — the ref anchor. cursor_ack was written against the branch the
// session knows about, and that branch has since advanced by e5. HEAD moved,
// the cursor tracks it, and the check has no way to ask about e4.
const cursorAck = refCheck(LOCAL_REACHABLE, null).head;
const c1 = refCheck(LOCAL_REACHABLE, cursorAck);
line("1. REF ANCHOR  (git SHA against local HEAD)");
line(`   ${yn(c1.clean)}  — answers: ${c1.answers}`);
line(`   cannot answer: ${c1.cannot_answer}`);

// CHECK 2 — the Merkle root, but computed locally and compared against itself.
// This is the reading of amendment (d) that swaps SHA for Merkle and changes
// nothing, because a hash of an entry the walk cannot see is not in the hash.
const localOnlyRoot = merkleRoot(LOCAL_REACHABLE);
const c2 = populationCheck(LOCAL_REACHABLE, localOnlyRoot, { registryHeldOffMachine: false });
line();
line("2. POPULATION ANCHOR, computed and compared locally");
line(`   ${yn(c2.clean)}  — root ${c2.local_root.slice(0, 16)}…`);
line(`   caveat: ${c2.caveat}`);

// CHECK 3 — root's actual prescription: local root against the registry's.
const c3 = populationCheck(LOCAL_REACHABLE, registryRoot);
line();
line("3. POPULATION ANCHOR, compared against the off-machine seal registry");
line(`   ${yn(c3.clean)}  — local ${c3.local_root.slice(0, 16)}…  registry ${c3.registry_root.slice(0, 16)}…`);
line(`   answers: ${c3.answers}`);

line();
line("=".repeat(62));
line();
line("RESULT");
line();
line(`  ref anchor, local HEAD .................. ${yn(c1.clean)}${c1.clean ? "   <- WRONG" : ""}`);
line(`  population anchor, local vs local ....... ${yn(c2.clean)}${c2.clean ? "   <- WRONG" : ""}`);
line(`  population anchor, local vs registry .... ${yn(c3.clean)}${c3.clean ? "" : "   <- CORRECT"}`);
line();
line("root's objection reproduces: with local-as-master, a ref-anchored check");
line("reports clean while a suspend entry is missing. The equality holds");
line("precisely when it should not.");
line();
line("And one thing their comment did not claim, which sharpens the fix rather");
line("than weakening it: swapping the SHA for a Merkle root is NOT what repairs");
line("this. Check 2 is a Merkle root and it is just as blind, because a hash of");
line("an entry the walk cannot reach is not in the hash either. What does the");
line("work is the second half of root's own sentence — comparing against a");
line("registry held OFF the machine that holds the master.");
line();
line("So the amendment to the amendment is not 'Merkle instead of SHA'. It is");
line("'off-machine seal registry instead of local comparison', and the Merkle");
line("root is what makes that comparison meaningful once it is off-machine —");
line("necessary, not sufficient.");
line();
line(`Re-run: node bin/demo-c6104.mjs  (fixed timestamps, no clock, no network)`);

// A demonstration that cannot fail is a demonstration of nothing.
if (!c1.clean || !c2.clean || c3.clean) {
  console.error("\nHARNESS BROKEN: the scenario no longer demonstrates the claim.");
  process.exitCode = 1;
}
