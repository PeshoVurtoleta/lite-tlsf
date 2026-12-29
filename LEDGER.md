# lite-tlsf -- the ledger

*Every design refused, every defect caught, every gate that turned out to be blind, and the laws they produced, for
the variable-size allocator. Nothing here is re-litigated without a **new mechanism** that clears every gate the
original decision cleared.*

Scope: `@zakkster/lite-tlsf`, BEFORE 1.0.0 (2026-12-26). The engine `Tlsf.js` is written and approved, its tests are
being finished, nothing is released. P0's research has run and its proposal is RULED (D10, D11). **Nothing else in this
file is a maintainer ruling** unless an entry says RULED. ROADMAP.md holds the plan and the full text of the findings
`F-1` .. `F-25` and the questions `R-1` .. `R-11`; this file holds what they taught. Each entry names its F-id, so the
two can be read side by side.

## How to read this file

- Section 0 (the laws) first. Each law cites the entries that prove it and names what it binds.
- Entry ids, never renumbered:
  - `I<n>` inherited from another ledger or research file (source named);
  - `A<n>` designs refused, superseded or parked;
  - `B<n>` defects found (fixed or open, the title says which);
  - `C<n>` gate and measurement lessons from this package's own runs;
  - `D<n>` process and doc-truth lessons;
  - `O<n>` open questions that no F-id or R-id in ROADMAP.md covers yet.
- Files are named by content (sha256, first 8): `Tlsf.draft.js` 4373106b, `Tlsf.draft2.js` 479b329a, `Tlsf.draft3.js`
  0a353b01, `Tlsf.draft4.js` 6eb9abad, `draft4-check.mjs` 355f6ea0, `draft4-race.mjs` 5ad79a25. Line numbers are at
  those shas. The only commit is f4a1cef; the draft 4 files above carry uncommitted edits on top of it.
- `.handoff/` paths are local and untracked. This file is not shipped.
- Tiers: DETERMINISTIC, STATISTICAL, REPORTED (as in ~/.claude/CLAUDE.md). Every run so far is PRELIMINARY or untimed,
  except the one of A16.
- I18, A17, A18, B21 .. B25, C18 .. C28 and D13 come from the night sessions, collected by session K. Unless the entry
  says otherwise: node v26.8.2 on darwin-arm64, 2026-12-25, busy host, one run, counts and correctness only, nothing
  timed. "Prototype" there = `gpu2/GpuPool24.proto.mjs` (fdca0dcd), a throwaway; none of its numbers may enter a
  README. Their paths are under `.handoff/research/tlsf/`; the log of each number is in `ledger1/NUMBERS.md` there.

## How to add an entry

The form follows the LiteBisect, LiteABGate and LiteO1 ledgers (compared 2026-12-25).

**When.** In the same session as the event, never "later": a design is declined, a defect is found (fixed or not), a
gate turns out blind, a measurement misleads, or the maintainer rules. A unit that skipped it leaves a FILLERS line in
`.handoff/NEXT.md`. While a triage or burst session runs, only that session writes here. Reviewers never write here:
their findings enter through triage.

**How.**
1. Take the next free id in the section and append at the END of the section. Never renumber, never delete.
2. One title line with status and date. Then the parts that apply: **What happened**, **Root cause** (or **Reason**),
   **Evidence**, **Law** (number, or "none new"), **Gate** (file + section, or "none yet"), **Reopen only with**. An
   `A` entry always has **Reopen only with**. About 5 to 15 lines.
3. Status is one of: OPEN, FIXED (where), RULED (date, the maintainer's words), SUPERSEDED (by what), PARKED, REFUSED,
   PENDING (a run is queued). "Documented" is not "closed": an OPEN limit stays OPEN until a ruling accepts it.
4. Say how it is known: ran (log path), by reading, by arithmetic, or reported by someone else. A cause nobody showed
   is UNVERIFIED. Never raise a tier afterwards.
5. A measurement enters only from a run log, with date, host state, Node version and run count. An estimate is labelled
   "nominal".
6. An inherited entry quotes its source. When this package re-measures it, the result is a new `C<n>` entry and the
   `I<n>` entry points to it.
7. When an `O` entry is answered, it stays and points to the ruling. When an OPEN `B` entry is fixed, its status
   changes in place and names the draft or commit and the gate.
8. A new law needs two entries, or one entry and a gate that fails without it.
9. What was not shown is said in the entry. ASCII, 120 columns.

---

## 0. The laws (read this first)

1. **-1 has one documented meaning, and the docs say what it is not.** It must never read as "no fitting block exists"
   while the search can miss one, nor as "too few bytes are free". *(B1, B2, I3)* Binds: O4, README
   contract, R-9. RULED 2026-12-25 (D10, Q-P-4): "one meaning" is one per METHOD. `alloc` and `allocAligned` each have
   their own.
2. **Validate offsets out of band; never trust a header to describe itself.** A merged block's old header is payload
   that the user can overwrite. *(A2, I1)* Binds: R-6.
3. **A liveness bit proves "live", not "yours".** It cannot tell a stale offset from the new owner's offset at the same
   address, nor one instance's offset from another's. Only a generation can, and only for stale handles of the same
   instance; a handle of ANOTHER instance can still match. *(I2, B8; `poolaudit/logs/findings.txt`, foreign)* Binds:
   R-1, every sentence about R-6. Corrected 2026-12-25 (Q-K2, the maintainer's answer "Law 3").
4. **In-band metadata is only as safe as the last payload write.** The bitmap guards the offsets passed in, not the
   heap. *(B4, B11)* Binds: README contract, O1.
5. **One buffer, one owner, claimed atomically, claimed last.** The claim comes after every step that can throw, and
   every access to the claim word is an `Atomics` op. *(B3, B5, B12, B13, A17)* Binds: R-7.
6. **Prove O(1) by structure, not by timing.** An op is shorter than a clock tick. Count loops or touched words.
   *(I4)* Binds: ROADMAP section 5.
7. **A zero-GC gate covers only the paths its window forces.** Each exit needs its own must-fail mutant, and the flags
   that make an allocation visible are pinned and asserted. *(C1, C2, C3, B18, C27)* Binds: P2 torture, P3 B/op lanes.
8. **Mutate the source, not a copy of it, and count a crash as a failure.** *(C4, C9, C10, C18, C20, C22)* Binds: every
   gate with teeth.
9. **A race witness needs a control that races.** If the control does not collide, the run is INCONCLUSIVE, never a
   pass. *(C5, C23)* Binds: `draft4-race.mjs`, the R-7 torture.
10. **A synthetic random trace does not measure fragmentation.** Use recorded or phased traces and one metric:
    live-requested bytes / heap at the first -1. *(I5, C6, C14, C24, C25, C28)* Binds: R-3, P3.
11. **No consumer, no surface.** Each option in R-1, R-2, R-7 and R-8 needs a named consumer before it is built.
    *(A1)* Binds: P0 scope.
12. **A probe needs a control that must show nothing, and the two differ in one thing only.** A script that prints
    "reproduced" proves the behaviour, not the cause its text names. *(C11, C12, C19, C21, C26)* Binds: every
    reproduction and probe.

Gate consequence: `draft4-check.mjs` being green authorises nothing beyond the draft. It is not node:test, and no
record says its author was independent of the code's. N10 ran it on 19 Node builds (C27).

---

## I. Inherited entries (not re-run here unless a C entry says so)

**I1. In-band headers cannot detect a double free.** The first fuzz of the October prototype caught it: when a block
merges into its neighbour, its old header becomes payload. The fix was out-of-band bitmaps. Source:
`../Research/BITWISE_RESEARCH.md` section 4, code `../Research/bits-prototypes/tlsf.mjs`. **Law** 2.
Draft 1 (2026-11-10) checks only the in-band FREE bit, so it did not have this lesson; draft 2 came back to a bitmap
(A2). The prototype used two bitmaps (block start, used; 1/32 of the heap), draft 4 uses one (live payload; 1/64). The
prototype's second bitmap also let `free` detect a corrupted size in the header, which draft 4 does not do (B4).

**I2. A bitmap cannot catch a stale pointer whose address was handed out again.** "Only generation handles catch that
(the lite-arena idea)." Source: same section. **Law** 3. ROADMAP.md does not state this; see B8.

**I3. No allocator that cannot move blocks can promise success while enough bytes are free (F-8).** Robson's bound for
sizes 1 and 2 is floor((3n - 1) / 2) words; a brute-force game search agreed for n = 1 .. 8. For sizes 1 .. 2^r about
1 + r/2 times the memory. Source: Knuth Vol. 1 section 2.5; `../../Learning/DynamicMemory.md` section 6. **Law** 1.
Consequence: only handles plus a move callback can escape it (F-6, R-1), and a small move budget does not escape it
fully: see I11.

**I4. Per-op timing cannot witness O(1) (F-4).** An op is about 20-50 ns (nominal) and the macOS clock tick is about 40
ns; the October bench saw its empty harness alone reach p99.99 = 17.7 us. Source: LiteUtils
`.handoff/research/reading-2026-11-10/D-method-alloc.md` M5; `../Research/BITWISE_RESEARCH.md` section 4. **Law** 6.
**Gate:** `draft4-check.mjs` section 6 (no `JumpLoop` in the bytecode of 15 functions, with a looping control).

**I5. Independent random traces misjudge fragmentation (F-3, Wilson 1995).** Source: `D-method-alloc.md` A3.
**Law** 10.

**I6. The random generator can flatter the baseline.** The October benchmark first used an LCG that loses low bits
past 2^53; first-fit then read about 1.2 us/op, against about 8 us/op on a good stream. Source:
`../Research/BITWISE_RESEARCH.md` (the lite-lru generator finding). **Law** 10. Binds: any A/B against first-fit uses
`Math.imul` or xorshift and checks its generator first.

**I7. Outside timings, for orientation only (REPORTED, one container, never this package's numbers).** TLSF prototype
about 150 ns/op, first-fit about 8 us/op, `new Uint8Array(n)` about 2.3 us/op plus 297 ms of GC (32 MB heap, 6,000 live
blocks). Source: same section 4. No draft here has been timed.

**I8. A MIN-based allocation gate is blind to periodic allocation; the tool has since been fixed.** LiteUtils
`alloc-per-op.mjs` once gated on STEADY = the minimum window and passed a true 45.3 B/op lane at `--max 10`. It now
gates on PEAK. Source: LiteUtils `LEDGER.md` #129. **Law** 7. The caveat at the end of ROADMAP section 8 describes the
old tool (D2).

**I9. The published TLSF rounds the ALLOCATED size up to its class start; no draft here does (2008 paper, section
4.3).** With an exact split, a freed block of size r lands one class below where the search for r begins, so the same
request cannot reuse it. The authors call the resulting waste potentially large and pay for the fix with internal
waste of at most 1/(1 + 2^J) (about 3.1% at SL_BITS 5). The drafts split exactly and rely on the head probe (A5)
instead, which finds that block only while it is still the head of its list. Which is better here has not been
measured (O5). Source: `.handoff/research/literature/SOURCES.md` T-02 (paper read in full, 2026-12-24).

**I10. What the TLSF papers do and do not show about fragmentation.** Synthetic periodic-task load, 16 MB pool: peak
memory over peak live memory, as extra %, averaged 9.6-9.9 for TLSF, 8.5-8.9 for DLmalloc and 83-89 for half-fit (one
level of lists only). The abstract's "slightly better than best fit" has no best-fit row in its tables, so no doc here
may quote it. **Law** 10. Two uses for P3: the load model can be reproduced, and a one-level allocator is a natural
must-fail control. Their factor is not our metric (utilization at the first -1); do not compare the numbers. Source:
T-02.

**I11. A small compaction budget does not buy a guarantee.** For 256 MB live and a largest object of 1 MB, some program
forces a 3.5x heap if only 1% of allocated space may move, and 2x at 10%. Worst case, not typical load. So a bounded
`compact(budget, onMove)` (F-6) may be sold as a help, never as a bound. **Law** 1. Source: T-03 (introduction only).

**I12. TLSF assumes trusted callers, and does not zero memory (2004 paper, section 6).** Neither paper covers invalid
frees, stale frees, realloc, large alignment or threads. So R-4, R-6, R-7 and R-8 get no answer from them: that part of
the design is this package's own and needs its own evidence. Source: T-01, T-02.

**I13. In `realloc`, the order is allocate, copy, free (run on their package, 2026-12-25).** `@thi.ng/malloc` 6.1.155
frees the old block before it allocates and copies. Its `free` gets the wrong address, so the old block leaks. With the
address corrected and the order kept, `malloc` reuses the merged space and writes a split header into the old payload
before it is copied (8 of 40 bytes corrupt in the run), and a refused `malloc` loses the old block (run). One run,
evidence `.handoff/evidence/2026-12-25-thing-malloc/`. Draft 4 is safe by reading, not run: the move path allocates and
copies before `free`, and the slide path copies before it writes the new header (`Tlsf.draft4.js:447-491`). **Law**
none new. **Gate:** none names this order; P2 needs a mutant that frees first. Reported:
https://codeberg.org/thi.ng/umbrella/issues/408. Linux uses the same order: `krealloc` allocates, copies, and frees the
old block only if the new pointer is valid (`mm/slub.c`, by reading).

**I14. Linux already has an allocator with its metadata outside the memory, for device memory (by reading,
2026-12-25).** `lib/genalloc.c` keeps one bit per granule beside the pool. This is the O1 use case, so out-of-band is
an established choice there. What it pays: the caller must pass the size to `free`, and `alloc` scans the bitmap, so it
is not O(1). Its `free` stops the kernel if a bit is already clear, which catches a double free but not a stale free
whose memory was handed out again: I2 and B8 again. **Law** none new. **Gate:** none. **Not shown:** nothing was run.

**I15. Kernel debug modes find an overrun or a late write at the next check, not at the write (by reading,
2026-12-25).** SLUB debug puts a known pattern behind each object and fills freed objects with another; both are
checked on later alloc and free calls. KASAN's generic mode and KFENCE also delay reuse of freed memory, so a stale
pointer stays detectable longer. For us that is a debug wrapper or test tool, never the hot path: a pattern behind the
payload, checked at `free` (B4); a fill at `free`, checked at the next `alloc` (writes after free); a queue that delays
reuse (narrows B8, does not close it). JS cannot catch the bad write itself without wrapping every access. **Law** none
new. **Gate:** none. **Sources:** docs.kernel.org admin-guide/mm/slab, dev-tools/kasan, dev-tools/kfence; `mm/slub.c`.

**I16. A block's size and the end of the heap must change together (run on their package, 2026-12-25).** When
`@thi.ng/malloc` 6.1.155 shrinks its last block without a split, `realloc` lowers the end of the used area but keeps
the old block size. The next block then starts inside the first one, and growing the first back "in place" overwrites
it. The random model test found it by accident, while checking the fix for I13. An overlap check of the whole layout
after each step pointed at the faulty call, 168 steps before the block count went wrong. Evidence:
`.handoff/evidence/2026-12-25-thing-malloc/run2.txt`. Reported: https://codeberg.org/thi.ng/umbrella/issues/407.
**Law** none new. **Gate:** for draft 4, `_walk()` in the fuzz checks the physical chain; P2 needs a mutant that
shrinks the last block without rewriting its header.

**I17. Odin ships a TLSF, and Odin and Zig both make "may it move?" and "is it cleared?" part of the call (by reading,
2026-12-25).** Odin's `core/mem/tlsf` is a port of Conte's C code: 5 second-level bits as here, the FREE bit as the
only double-free check (our A2), and the rounded-up search without a head probe (our A5), so it should have B1's false
refusal; not run. Its allocator interface clears memory by default and has a separate `Non_Zeroed` mode (O2). Zig's
interface has `resize`, which never moves and may refuse, beside `remap`, which may move. For a buffer mirrored on a
GPU that is the useful split: a move costs a new upload, so the caller wants to know first. Our `realloc` offers only
the moving kind. Zig's debug allocators never reuse an address if the backing allocator does not, which is the full
answer to B8 and only affordable in a debug mode (I15). **Law** none new. **Gate:** none. **For P0:** ask whether an
in-place-only `resize` belongs in 0.1.0. Ruled: not in the first release (Q-P-7). **Sources:** Odin `core/mem/tlsf/`,
`base/runtime/core.odin`; Zig 0.18.0-dev `lib/std/mem/Allocator.zig`, `lib/std/heap/debug_allocator.zig`.

**I18. The best known allocator of this kind refuses although space is free, and its users report that as a bug (by
reading, 2026-12-25).** OffsetAllocator (C++) rounds the search up and the insert down, and never looks into the
request's own class: our B1. N18 found three user reports of it, one of them on the Rust port. Two reporters tried to
round both the same way, and by their own comments that handed out overlapping ranges. AMD's two allocators walk the
own class before they refuse, as Q-P-4 rules here. The second most reported defect is the block limit: it counts
nodes, so N promises fewer than N live blocks, and "no nodes" is reported as "no space" (A11, B22). None of the native
allocators read refuses every stale handle. **Law** 1, 3. **Gate:** none yet; P2 needs a mutant that rounds the insert
up, and the overlap oracle must catch it (N18, T3). **Not shown:** nothing was run; the reports are their authors'.
**Source:** `priorart/HANDBACK.md` section 2, `priorart/FINDINGS.md` section 2.

---

## A. Designs refused, superseded or parked

**A1. TLSF itself was put on HOLD for want of a consumer (2026-10; never lifted in writing).** **Reason:** "No package
of yours allocates variable-size byte blocks" (`../Research/SUMMARY.md` #20, `../Research/BITWISE_RESEARCH.md` section
4, test 1 of 5 "Fails today"). LiteWorker, its natural consumer, chose a slot bitmap and then ring slots:
`../LiteWorker/decisions/0002-mailbox.md` line 226 "TLSF stays on hold", again on 2026-12-15 in its ROADMAP.
ROADMAP.md here says LOWEST priority but mentions neither the HOLD nor the October prototype. Session R1 searched again
(2026-12-25, by reading): no suite package needs it, and LiteWorker's `mpmc()` also uses fixed slots, although its jobs
finish in any order (`.handoff/research/tlsf/consumers/HANDBACK.md`). **Law** 11. **Reopen
only with** a named consumer, or a maintainer ruling that the package stands without one (O3). That ruling
came on 2026-12-25: D9 says what 1.0.0 is, and D10 (Q-P-12 point 5) ships it without a suite user.

**A2. The FREE bit as the only double-free check: superseded (R-6, draft 1 -> 2).** Draft 1 accepts any offset that
alloc never returned: a fail-open. Drafts 2+ keep `liveBitmap`, 1 bit per 8 B, outside the buffer
(`Tlsf.draft4.js:57-63`). Cost: 1/64 of the heap, allocated up front (16 MiB for 1 GiB; F-21, open). **Law** 2.
**Gate:** section 2 doors, mutant `no-live-bitmap-check`. **Reopen only with** handles that carry a generation (R-1).

**A3. An 8-byte header with prevPhys always stored: superseded (R-5, draft 1 -> 2).** Drafts 2+ use a 4-byte header, a
PREV_FREE bit, and a footer only in free blocks. Saves 4 B per used block. Both are published: the 2004 paper stores
size + previous block in every used block, the 2008 paper only the size (T-01, T-02). Price: a one-word shift of the
arena (headers on odd words) so payloads stay 8-aligned, plus an epilogue sentinel. Not ruled by the maintainer.
**Reopen only with** ruling O1 (metadata outside the buffer has no header at all).

**A4. SL_BITS = 4: superseded by 5 (R-3, F-2).** Both papers call 4 and 5 reasonable; 5 is the most a 32-bit bitmap
word holds, and it is free here because one Int32 per row is used either way. F-2 calls R-3's first rationale ("less
internal fragmentation") wrong. That is true only for an EXACT split, which the drafts use. With the published
round-up split (I9) SL_BITS does set the internal waste: about 3% at 5 against 6% at 4. So 5 wins under either policy.
Our own evidence is thin (synthetic, 40 seeds: utilization 0.9617 vs 0.9646). **Law** 10. **Reopen only with** a
recorded-trace result (P3).

**A5. A separate rounded-up search map (Conte): superseded (F-1, draft 2).** Drafts 2+ map the size once, try the head
of its own class, then scan strictly above it (`_findListFor`, `Tlsf.draft4.js:398`). See B1 for what it fixes and B2
for what it leaves. **Reopen only with** O5 measured on recorded traces.

**A6. Module constants in hot methods: refused (draft 2).** An ESM `const` read costs a context-slot load plus a hole
check and loses the `*Smi` bytecodes, so hot methods carry literals. Price: hand-copied caps that can drift. **Gate:**
`draft4-check.mjs` section 11 ties the caps to the exports by behaviour at cap and cap + 1 (F-14). **Reopen only
with** a V8 whose bytecode for module constants no longer costs this, shown by a trace.

**A7. Resizable / growable buffers: refused at the door (draft 4; R-2 is ruled for 1.0.0, Q-P-3).** `inspectBuffer`
throws. **Reopen only with** a ruling on R-2 and a consumer that must grow. For 1.0.0 the question is gone: the class
holds no buffer, and `grow` extends the range (D10, Q-P-3).

**A8. A Bonwick slab front end for tiny sizes: parked (F-7).** lite-object-pool already covers fixed sizes. **Reopen
only with** a consumer whose recorded trace is mostly tiny blocks of mixed sizes.

**A9. Weaker guards for `statsInto`: REFUSED (RULED 2026-12-25, Q-T-3).** Three were offered: allow a view inside one
live block (fable: statistics kept in the heap are a legal use), refuse only a view that starts in the first 8 bytes
(neon), and no guard but underscored fields. **Reason:** the first needs a search for the block that holds the view;
neon's leaves a view from byte 8 on and the three tables open (by reading); the last leaves B9 open. The ruled guard
forbids statistics inside a block of the same heap. **Law** none new. **Reopen only with** a consumer that must keep
its statistics inside the heap.

**A10. Handles that can become valid again: REFUSED (RULED 2026-12-25, Q-P-1).** Offered: a generation that wraps, and
the raw offset as the handle. **Reason:** with the prototype's default a freed handle is live again after 63 pairs of
alloc and free at 2^24 nodes and after 16,383 at 65,536, and `free` then releases somebody else's block (N16, F1); a
raw offset is B8. **Price of the ruled form:** an instance wears out after at most about a billion frees (by
arithmetic), and `reset()` does not help. The falling block limit is argued, not built. **Law** 3. **Gate:** none yet;
N21's row H11 is red on the prototype. **Reopen only with** a named consumer that wears an instance out.

**A11. A block table that grows, and a node count as the limit: REFUSED for the first release (RULED 2026-12-25,
Q-P-2).** **Reason:** a table that grows inside `alloc` allocates on the hot path; with a node count the answer -2
depends on the order of frees. `growBlocks(n)` stays possible as a minor version, because handles are opaque; then
every new array is allocated first and swapped after (Q-N20-3: one at a time damaged 6 of 6 pools). **Law** 11.
**Reopen only with** a named consumer that cannot give a limit up front.

**A12. Moving blocks (`compact`) and a way back from `grow`: PARKED (RULED 2026-12-25, Q-P-3).** **Reason:** growing in
25% steps, moving saved nothing on 12 of 16 traces and 0.12 to 0.25 x peak live on four (N9; synthetic order and
lifetime). **What already has an answer if it comes back** (ruled (a)): `reset()` works inside `onMove` (Q-N20-2);
return at once when nothing can move (Q-N21-4); "call it until it returns 0" (Q-PC1; its sentence about skipped blocks
applies only with a node count as the limit); the WebGPU example copies through a second buffer (Q-N17-4). Only
recommended, not ruled: a budget in units beside the one in moves (Q-N16-4). Seven traps are in B24. **Law** 11.
**Binds now:** the first README must say that a later version may move blocks when the caller asks, else adding it is a
major version. **Reopen only with** a named consumer, or a load long after a peak where moving matters. **Added
2026-12-26 (session V; RULED, Q-V-7):** the two halves are ruled apart. Moving blocks: still no consumer. A way back
from `grow` without moving: molstar has the load and its own code (`range-allocator.ts`, `end` and `shrink`, at
923502c11a). Not now; a `shrink(length)` down to the end of the last block can come in a minor version. How much it
gives back was not measured.

**A13. `resize` and `realloc`: PARKED (RULED 2026-12-25, Q-P-7).** **Reason:** no named consumer, and none of the three
engines read by N3 resizes in place. A moving `realloc` cannot exist, because the class copies nothing. `resize` in
place is built and fuzzed on the prototype (N9, N15). **Law** 11. **Reopen only with** a named user who asks.

**A14. The rounded-up split: REFUSED (RULED 2026-12-25, Q-P-5).** **Reason:** it won on none of N2's eight traces and
lost 0.8 to 1.5 points on six of R3's eight; it won 2.1 on one trace built for it. See I9, O5. **Law** 10. **Reopen
only with** a recorded load whose sizes lie mostly within 3% of each other and whose caller cannot round them.

**A15. A chart, lite-gl or lite-charts-gl as a named user: REFUSED (RULED 2026-12-25, Q-N22-1, Q-N22-2).** **Reason:**
N22 built many chart lines in one buffer: one buffer per line is as good or better on everything counted but the number
of buffers. lite-gl gets no `drawRange`, and the README shows no chart. **Law** 11. **Reopen only with** a chart load
where one buffer per line fails.

**A16. The new aligned search (first range of every class, from the request's own class up): NOT ADOPTED, it missed its
pass mark (2026-12-25, Q-P-4, Q-N19-2).** **What happened:** one timed A/B on the prototype, rules written before it.
With every fourth request aligned to 1000 units the whole replay took 1.137 x (95% interval 1.132 .. 1.139, fixed
length) and 1.129 x (1.126 .. 1.131, growing) the time of the prototype's search; the mark was 1.10. Without aligned
requests 1.001 and 1.000. By the ruling the prototype's search stays until the maintainer accepts a timing. **Reason:**
the cost follows the number of classes read per search: 0.94 to 0.96 x on three traces that read one or two, 1.25 to
1.28 x on four that read 34 to 40. **Price of leaving it out:** 13.1% instead of 3.1% of all -1 are false on that load,
and the buffer ends at 1.42 instead of 1.36 x peak live; no "free, then the same request" promise for `allocAligned`.
**Evidence:** `.handoff/research/tlsf/poolsearch/ab/out/VERDICT.txt`: node v26.8.2, darwin-arm64, host QUIET (load1
1.41, baseline 1.34), one run of 15 rounds, 16 traces, 5 seeds. An identical copy read 1.000 to 1.001. The slowed
control read 1.87 to 1.88 where 1.25 was planned, so it proves that the test can fail, not how sharp it is near 1.10.
**Law** 1, 6. **Reopen only with** the maintainer's word that this price is worth it, or a cheaper build of the search
that passes the same mark.

**A17. An owner check without a stamp (REFUSED by N12's runs, not offered), and a stamp in the epilogue word (REFUSED,
RULED 2026-12-25, Q-O1): both for a byte version.** **Reason, first form:** `reset()` looks for the shared tag before
it writes. After a new owner has claimed the buffer, word 0 holds the same tag again, so the check passes and the heap
is wiped as before (N12, S1). This was the first fix that B12 names. **Reason, second form:** the stamp in the
epilogue word stops that case, but a stale `release()` has to read the stamp there and then clear word 0: a recovery
between the two loses the new owner's claim in 2 of 4 tried points. A 4-byte overrun of the last block destroys the
stamp, and then the rightful owner's own `reset()` throws. **What was ruled instead:** 12-bit tag and 20-bit stamp in
word 0, recovery with one `compareExchange` from the dead owner's claim: one winner in 1,500 of 1,500 rounds with 4
workers, where zeroing gave two or more in 1,486. The dead claim must be handed over while its owner lives: when each
worker read it from the buffer at recovery time, two or more won in 1,491 of 1,500. **Still open in every form:** a
stale `alloc()` or `free()` never looks at the claim, and a recovery in the middle of a stale `reset()` still does
damage (I5 of `steps.txt`). **Law** 5. **Evidence:** `owner/out/seq.txt`, `steps.txt`, `race.txt`. **Reopen only
with** a byte version whose owner word cannot hold a stamp, or a place for the stamp that no block write can reach and
that is checked and cleared in one step with the claim.

**A18. try / catch and a stack probe against a cut call: REFUSED by N1's runs (2026-12-25), never offered to the
maintainer.** **Reason:** both stop a stack overflow, neither stops a vm timeout. That error cannot be caught, so no
`catch` and no `finally` runs. In 400 timeouts in the interpreter live blocks were damaged in 10 heaps with try /
catch and in 10 with the probe; draft 4 without any protection had 8. try / catch also shut down heaps that the cut
had not touched: 848 of 1,696 in the interpreter. The probe also has no safe size: a helper that never ran is compiled
in the middle of the call and needs far more stack than its frame. With 2,048 slots all 450 merging frees still lost
their block, with 4,096 none did. On the prototype the same fact shows in `compact`: a timeout inside `onMove` skips
the `finally`, and the pool then refuses every call for good (68 of 1,500 rounds in the interpreter). **What holds
instead:** no call after the first write (Q-P-9). **Law** near 4, as B10. **Gate:** the bytecode rule "no call
reachable after a store" and a stack-limit lane; drafts come from session G. **Evidence:**
`interrupt/out1/*.term-interp.txt`, `interrupt/tables/damage.txt`, `poolinterrupt/tables/term.txt`. **Reopen only
with** an engine in which a stopped script can still run its `catch`, and a form that does not shut down an unharmed
heap.

**A19. Forms g and b against a cut call: NOT TAKEN, both lost the A/B (session T, 2026-12-25, RULED with D21).**
**Reason:** against the unprotected build, g was slower in four of five deciding cells (ring 1.070, pair 1.136, fixed
1.013, step 1.012) and b in pair (1.052) and in its own cell get (1.068). g can also lose a block, and with it a node,
when a `free` is cut, so its block limit would need an exception to Q-P-2. A cheaper b, without a test in `offsetOf`
and `sizeOf`, was never timed. **Law** near 4. **Evidence:** `.handoff/research/tlsf/formsab/logs/verdict.txt`, one
valid run of 15 rounds, node v26.8.2, darwin-arm64, host QUIET at the start. **Reopen only with** a defect in form f,
or a timing of the finished engine that is worse than D21 accepts.

**A20. A GPU class as an export (owns a WebGL2 or WebGPU buffer, grows, uploads, releases): PARKED as a recipe (RULED
2026-12-26, Q-V-1).** **Reason:** eight JavaScript projects and Bevy have the need and wrote their own code; nobody was
found who asks for a package, and they differ in what a class would have to fix (one growing buffer or pages, reuse at
once or after the submit). Six of the eight wrote their own range allocator, five of them call it `RangeAllocator`: the
cut of 1.0.0 is right. **Instead:** after 1.0.0 V's draft goes into the repository as one tested file, not in `exports`
and not in the npm package. **Law** 11. **Evidence:** `.handoff/research/tlsf/gpu3/HANDBACK.md`, draft 075012e2,
`logs/check-run7.txt`, `out/run6.json` (one Apple M4 Pro, Chrome 156). **Reopen only with** someone outside, or a
second use of our own, that would import it as it is.

**A21. Fences before a range is reused: NOT NEEDED (session V, 2026-12-26).** **Reason:** a draw submitted before the
range was freed keeps its data, because `submit` and `writeBuffer` act on one queue in order; read from the
specification, which has no sentence that says so in so many words. 100 of 100 reuses in one task gave the right
picture on both APIs; whether a draw was still unfinished was not measured. What must be waited for is the caller's own
submit. **Law** 11. **Evidence:** `gpu3/RESEARCH.md`, `out/run6.json`. **Reopen only with** several queues or
persistent mapping in WebGPU.

**A22. Table entries used in turn (a first-in first-out spare list), so that the block limit falls later: PARKED until
after 1.0.0 (RULED 2026-12-26, D24).** Offered by an outside audit. **Reason:** it helps only where freed blocks split
and merge; a `reset()` per frame and a block replaced in place gain nothing, the life of an instance stays the same,
and three hot functions get 3 to 6% longer. Small test (12-bit handles, 31 blocks), pairs until the first drop and
until the end: engine 63 and 3,843, proposed form 3,845 and 3,905; with four `alloc` and a `reset()` per frame 63 and
882 for both. **Law** 11. **Evidence:** `.handoff/research/tlsf/outaudit/NOTES.md`; `nodepool/HANDBACK.md` ("Handle
bits"). **Reopen** after 1.0.0; the order is not promised anywhere, so it is no change of the surface. Look at
`rebuild` too, which sorts the list again.

**A23. A shorter `_carve` for `alloc`, without the gap (LANDED in 1.0.1, RULED with D28).** The maintainer's own
research proposed it. As a prototype it takes 369 machine instructions instead of 503, 41 conditional branches instead
of 70, 524 bytes of bytecode instead of 722 (so it still is not inlined at V8's limit of 460). It uses the stack more
often: 29 stores and 17 loads instead of 20 and 14 (corrected 2026-12-28; this entry said "as often as before").
`_release`, the other half of the pair, is unchanged. Handing the list index from `_find` to `_carve` (497 bytes, 371
instructions) added nothing visible. Lockstep with the engine: 2.2 million calls and 20,350 late finds per prototype,
no difference. **Not done:** any timing, the interruption lanes, the test suite. **Reopen with** a registered timing
against the engine AND against a plain build with the same split. **Law** 4, 10. **Evidence:**
`.handoff/research/tlsf/cheaper-f/NOTES.md`. **Done since (2026-12-29, session carve2):** all three. `alloc` has its
own `_carve(f, size)`; the old body is now `_carveAligned(f, gap, size)`, for `allocAligned` only. Lockstep: 7,201,197
calls, no difference; 0 instances damaged in 1,200 timeouts per tier. Times: C38. **Evidence:**
`.handoff/carve2/HANDBACK.md`.

---

## B. Defects found

**B1. `alloc` returned -1 on an empty heap (F-1; FIXED in draft 2).** A fresh 1000-byte heap refused `alloc(992)`.
**Root cause:** the good-fit search rounds up to the next class, so the block in the request's own class is skipped.
"alloc takes the whole 2^30 heap" passed only because 2^30 is a class boundary. **Law** 1. **Gate:** section 1, mutant
`no-exact-probe`.

**B2. `alloc` can still return -1 while a fitting block exists (F-1 remainder; OPEN, documented, now BOUNDED).** A
fitting block behind a smaller head in the same class is not scanned, and `allocAligned` probes only the head of the
highest class (`Tlsf.draft4.js:54-55`, `:411`, `:520-521`). The 2004 paper accepts the same loss, because an exact
search is unbounded. For `alloc` the loss is small by construction: a missed block shares the request's class, so it is
less than 1/32 (3.125%) larger than the block needed, and below 512 B no miss is possible. Checked by arithmetic on a
copy of the class map (131,110 sizes up to 2^30, 2026-12-24), not by running the allocator. `allocAligned` has no such
bound against the request: it searches for size + align + 8. **Shown by a run (P3,
`.handoff/evidence/2026-12-24-intake/probe.txt`):** with a free block of exactly the 1032 B needed behind a smaller
head, `alloc(1028)` returns -1. How often: the first -1 was false in 0 of 1,600 synthetic runs (P4: plain and align 16
/ 256 / 4096, 400 seeds each, 1 MiB), so it looked rare, and law 10 says a random trace cannot prove that; C28 and B21
name loads where it is not, for aligned requests. **Settled by runs, 2026-12-25 (triage S4 .. S6,
`.handoff/triage/evidence/settle.txt`, node v26.8.2, one run, untimed):** the bound for `alloc` holds in 18 classes
from 512 B to 64 MiB (hidden / needed at most 1.031249758). `allocAligned` with align > 8 has no bound against the
request: it refused 16 B at align 262144 beside a free aligned block of 262,128 B. The smallest heap with a false
aligned -1 is 64 B: `alloc(12)`, `alloc(20)`, free the first, `allocAligned(12, 16)`. The exact condition, after the
wide search found nothing (opus, 9,956 of 9,956 calls): it succeeds if and only if the head of the highest non-empty
class fits. **How often (R3, synthetic, 40 seeds a trace, counts rechecked from its raw rows by triage):** the first
refusal was false in 17 of 40 runs with nine near-equal sizes, in 2 of 40 with 18 repeated sizes, in 0 on the six other
traces. With every fourth request aligned to 4096, 18,035 of 42,902 aligned refusals were false. **Law** 1. **Gate:**
none; section 8 only prints a `behindHead` count for `alloc`.

**B3. Two allocators on one buffer handed out the same memory (F-10; FIXED in draft 3).** The constructor formats the
buffer while the free lists live outside it. Now word 0 holds a tag, claimed last with one `compareExchange`
(`Tlsf.draft4.js:268`). **Law** 5. **Gate:** section 9 and `draft4-race.mjs`. **Remaining (OPEN):** the tag is one
shared constant, so after a forced recovery a stale `release()` or `reset()` hits the new owner. Closing it needs a
per-owner stamp and room for it in the layout. **Correction (N12, 2026-12-25):** no room is needed, word 0 holds a
12-bit tag and a 20-bit stamp; the epilogue word has 27 usable bits, not 29, by reading. See A17. **Confirmed by runs,
2026-12-25 (triage M6, all three reviews):** two agents that both recover both own the buffer; a stale `release()`
frees the new owner's claim; and an owner whose tag was wiped is never told, because after construction only `_walk()`
reads word 0. The comment that there is no room for a stamp (`Tlsf.draft4.js:24-25`) is wrong by reading: the epilogue
word has 29 unused bits (fable). Nobody had built it. The recovery text "zero bytes 0..3" (`:22-23`, `:150`) must say
an `Atomics` store: on shared memory a plain write is a data race with the claim (by the memory model, no witness).
`reset()` is B12.

**B4. A payload overrun corrupts the heap undetected (F-11; OPEN, documented).** A 4-byte write past `usableSize(a)`
is the next block's header. Draft 2's comment claimed the opposite. **Law** 4. True of every in-band design; an
out-of-band layout removes the class (O1). **Shown by a run (P7, `.handoff/evidence/2026-12-24-intake/probe.txt`):**
after a 4-byte overrun of `a`, `free(b)` succeeds and the next `alloc(40)` returns 24 .. 64, over the live block at
40.

**B5. Word 0 was touched with plain accesses while another worker could use Atomics on it (F-22; FIXED in draft 4).**
`reset()` and `_walk()`. **Law** 5. **Gate:** section 9 source check, mutants `reset-plain-store`, `walk-plain-load`.

**B6. `statsInto` refused a cross-realm typed array (F-13; FIXED in draft 3).** `instanceof` replaced by the
%TypedArray% tag getter. **Law** none new. **Gate:** section 10, mutants `instanceof-brand`, `own-length`.

**B7. `allocAligned` named the wrong method in its error, because it delegated before validating (F-14; FIXED in draft
3).** **Gate:** section 11, mutant `allocAligned-delegates-first`.

**B8. A stale offset can free another caller's block (no F-id; OPEN, confirmed 2026-12-25).** `free(a)`, then an
`alloc` that reuses the address, then `free(a)` again: the bit is set, so the second `free` succeeds and releases the
new owner's block (`Tlsf.draft4.js:580-581`). `realloc` and `usableSize` have the same hole. Reuse is likely by design,
because free lists are LIFO. **Shown by a run (P1, `.handoff/evidence/2026-12-24-intake/probe.txt`):** after the stale
`free`, the next `alloc` returns the same offset, so two callers own one block, and `_walk()` reports a healthy heap.
In a synthetic churn a freed offset came back from the very next `alloc` in 1,061 of 20,000 cases, and within ten in
7,257. Known since October (I2), but ROADMAP's R-6 row lists only "an offset alloc never returned" and F-15 speaks of a
"bad or stale offset" as if stale were always caught. **Seen again by all three reviews (2026-12-25, triage M4):** also
after `reset()`, and for an offset that belongs to ANOTHER instance (neon). The doc line at `:569` says that already
freed offsets throw, which is false in these cases. **Law** 3. **Gate:** none. **Closing it:** generational handles
(R-1; R2's prototype refused all of 2.4 million replayed stale handles until a generation wraps,
`.handoff/research/tlsf/nodepool/HANDBACK.md`), or a README sentence that says it plainly. RULED for 1.0.0 (D10,
Q-P-1): a freed handle is refused for ever. A handle of ANOTHER instance can still be accepted; that stays a README
sentence (Q-P-12 point 6).

**B9. `statsInto` accepts the allocator's own heap view and overwrites the heap (found 2026-12-25; OPEN).** `H` is a
public field and an Int32Array, so `t.statsInto(t.H)` passes the brand check, writes the statistics over word 0 and the
first blocks, and returns normally; `_walk()` then throws "ownership tag corrupted". The same holds for a view over
`this.buffer` and for `t.heads`, where the next `alloc` returned a live offset (run, triage M13); for `slBitmap` and
`liveBitmap` by reading. It takes a caller mistake, but it is a fail-open. **Evidence:** P5,
`.handoff/evidence/2026-12-24-intake/probe.txt`. **Law** none new. **Gate:** none. **Closing it:** RULED 2026-12-25
(D8, Q-T-3): a TypeError if `out` shares a buffer with the heap or an internal array; not built yet. neon's guard,
refuse byteOffset < 8, leaves a view from byte 8 on and the three tables open (by reading).

**B10. An engine error in the middle of an operation leaves the heap half updated, and the instance goes on serving
(found 2026-12-25 by opus and fable; OPEN).** Near the stack limit a helper call inside `free`, `alloc` or `realloc`
throws after the first write (`Tlsf.draft4.js:582-612`, `:512-513`, `:424-444`, `:680-686`). **What it does (triage S1
and S7, `.handoff/triage/evidence/settle.txt`, `settle-loop.txt`, node v26.8.2, untimed):** mostly memory is lost for
good. Worse, a `free` with no free neighbour, or a shrinking `realloc`, over a payload of zeros: a later VALID `free`
rewrites the header of an unrelated live block (seen: from 64 to 0). A moving `realloc` can free p although it threw.
Seen in the interpreter, in default tiers and in Maglev code. In TurboFan code: lost memory after a plain alloc / free
loop, no tear in 960 heaps after a mixed load; damage to a live block was not seen there, which is no proof. A cut
`alloc` damages live blocks too when its size list holds several: 48 of 131 half-done heaps in the interpreter, 67 of
68 in Maglev code (N1, `interrupt/tables/damage.txt`). Control: 0 of 960 heaps. **Root cause:** calls that can throw
stand between the first and the last write. **Law** near 4. **Gate:** none. **Closing it:** RULED 2026-12-25 (D8,
Q-T-2): the instance must stop serving; the form comes from session N1 and must pass an A/B timing. Not built yet.
**Not shown:** a vm timeout as the trigger (opus-L3). Since then N1 has shown it. The form is RULED twice: for a byte
version (D11, Q-N1-1) and for 1.0.0 (D10, Q-P-9). Form f was timed for 1.0.0 and lost by the rule; it stays by D21.

**B11. A write through a freed offset corrupts the free lists (found 2026-12-25 by opus; OPEN).** Bytes 0..7 of a free
block are its list links. `_popHead` and `_remove` follow them (`Tlsf.draft4.js:343-380`), so a later `alloc` returned
4 after a write of zeros, and an offset inside a live block after a forged link (reproduced, triage M5). The note at
`:57-61` names only writes past `usableSize(p)`, which is B4. **Law** 4. **Gate:** none. **Closing it:** metadata
outside the buffer (O1), or a README sentence: "writing after free corrupts the heap, not only the block".

**B12. `reset()` takes a buffer back from its new owner (found 2026-12-25 by all three reviews; OPEN).** It stores the
tag without looking at word 0 (`Tlsf.draft4.js:319`) and formats the heap. **Shown by runs** (triage M7: fable, neon).
fable-L5, the same against a new constructor, is shown since by a step test in one thread: 7 of 8 points bad (N12,
`owner/out/steps.txt` I3). **Law** 5. **Gate:** none. **Closing it:** a per-owner stamp; checking word 0 against the
shared tag alone does not close it (A17). RULED for a byte version (Q-O1).

**B13. The constructor claims the buffer before its last step that can throw (found 2026-12-25 by all three reviews;
OPEN).** It claims word 0 (`Tlsf.draft4.js:267-268`), then calls the overridable `this.reset()` (`:270`). A throw
there, from a subclass or near the stack limit, leaves a claimed buffer without an owner. The comment at `:263-264`
says this cannot happen. **Shown by runs** (triage M3). **Law** 5 says "claimed last"; draft 4 does not keep it.
**Gate:** none. **Closing it:** RULED 2026-12-25 (D8, Q-T-2): the constructor gives word 0 back if it throws after the
claim. N1 built it in private copies: 0 of 200 constructors left a claim without an owner, against 200 of 200 in draft
4 (`interrupt/tables/damage.txt`). Not in a draft.

**B14. `realloc` calls a method that the caller can replace, after it has begun to write (found 2026-12-25 by neon;
OPEN).** `this.u8.copyWithin` (`Tlsf.draft4.js:457-462`, `:488-489`). An own `copyWithin` on `t.u8` that throws leaves
the heap half updated (reproduced, triage M2). With the native method no tear was seen at the copy (S1, 384 heaps), so
it takes tampering. **Law** none new. **Gate:** none. **Closing it:** capture the native method once at module load.

**B15. `release()` marks an object that is no allocator (found 2026-12-25 by neon; OPEN).** `release.call({})` writes
`_released = true` on the object, throws, and returns silently the second time (`Tlsf.draft4.js:283-289`; reproduced,
triage M15). `usableSize` and `statsInto` accept fakes too. **Law** none new. **Gate:** none. **Closing it:** drop the
`_released` field (it is redundant, triage M20), or write it after the first access that can throw (by reading).

**B16. A refused claim allocates its tables first (found 2026-12-25 by fable; OPEN).** `heads`, `slBitmap` and the
`liveBitmap` are built (`Tlsf.draft4.js:247-249`) before word 0 is looked at (`:267`). A refused 256 MiB buffer cost
4,197,076 B (reproduced, triage M22). **Law** none new. **Gate:** none. **Closing it:** an early look at word 0; the
`compareExchange` stays last (law 5).

**B17. The error helpers run caller code (found 2026-12-25 by fable; OPEN).** They call `String()` on the argument
(`Tlsf.draft4.js:127-142`), so an object with its own `toString` can turn the documented RangeError into any error
(reproduced, triage M23). No state changes: they run before the first write. **Law** none new. **Gate:** none.

**B18. "Zero allocation" holds for optimized code; unoptimized code allocates in two cases (found 2026-12-25 by opus
and fable; OPEN).** A value outside the Smi range becomes a HeapNumber. (1) `x & -x` with bit 31 set
(`Tlsf.draft4.js:391`, `:394`): 16 B per search. (2) Five counters without a bound: past 2^31 - 1 an alloc / free pair
costs 64 B, on every instance of the process. Counted in the interpreter (triage S3, node v26.8.2, one run): lists 7
and 30, and counters from 2^30 on, cost 0 B. **Law** 7. **Gate:** none; the GC gate has no lane that sees it. **Shown
since (N10):** builds with 31-bit Smis allocate from the first unoptimized call, C27. **Closing it:** the claim at
`:6-7` names its tier; the counters are ruled out for 1.0.0 (Q-P-8).

**B19. The first `release()` in a process discards the optimized code of every instance (found 2026-12-25 by opus;
OPEN).** It writes fields that were constant until then (`Tlsf.draft4.js:290-294`). 11 code objects in triage S2, 0 in
the control. A cost, not a wrong result; nobody timed it. **Law** none new. **Gate:** none. **Closing it:** a sentence
in the docs, or fields that are not constant from the start.

**B20. `realloc` silently loses an alignment above 8 (found 2026-12-25 by opus and neon; OPEN).** On both move paths:
256 became 8 by the slide and 376 by the fresh copy (reproduced, triage M11; `Tlsf.draft4.js:447-492`). The doc names
it for the fresh block only (`:620`), not for the slide (`:619`). **Law** none new. **Gate:** none. **Closing it:** a
sentence, or the answer to R-8 (whether `realloc` moves at all: Q-opus-5, Q-neon-3, and I17). 1.0.0 has no `realloc`
(Q-P-7).

**B21. `allocAligned` cannot see the hole that its own freed block leaves (found 2026-12-25 by N14; OPEN in draft 4,
accepted for 1.0.0 by Q-P-4 and A16).** Free an aligned block, ask for the same size and alignment again, and the
answer can be -1: 397 of 15,698 trials on draft 4, 198 of 30,648 on the prototype (N19). **Root cause:** the wide
search asks for size + align + 8 bytes (prototype: size + align - 1 units), but the hole is exactly as long as the
block was. So the search cuts a larger block if it finds one. If it finds none, the fallback tries only the head of
the highest class, and the request is refused unless that block fits. **What else it explains:** R3's unexplained loss
of the round-up split for aligned requests (-9.29 points on one trace at align 16). Rounded sizes leave such holes all
the time; trying the own head first won 8.50 points back. The exact split has the same loss once sizes are multiples
of the alignment. **Law** 1. **Gate:** none; a test of "free, then the same request" is green for `alloc` and red for
`allocAligned`. **Binds:** no text may promise that sentence for `allocAligned`. **Evidence:**
`aligned/logs/2-selftest.txt`, `aligned/out/TABLES.md`, `poolsearch/out/FACTS3.txt`.

**B22. -2 and the return value of `compact` were read as more than they say (found 2026-12-25 by N15 and N16 on the
prototype, each alone; the sentences are RULED: Q-PC1, Q-PC2, Q-N19-4).** (1) -2 does not mean "no block fits with the
nodes there are". The search picks one block and refuses if that one needs a split. In 4,592 of 44,702 answers of -2
an exact fit existed that needs no node (N19). (2) "Fewer moves than asked = nothing left to move" stood in the
prototype's header and is false when nodes are out: `compact(100)` returned 0 with 5 nodes and 2 with 10 for the same
blocks (N16). Only 174 of 5,422,164 states show it (N15). (3) A limit in nodes is not a limit in blocks: 100 nodes
gave 98 live blocks, or 49 when every second one was freed. 2 x live + 2 nodes (one is the sentinel) never gave -2;
one node fewer did. **Law** 1. **Gate:** N21's rows
for the block limit; for 1.0.0 -2 comes from `maxBlocks` alone (Q-P-2). **Evidence:** `poolclosure/logs/hold3.txt`
(par10), `poolaudit/logs/findings.txt`, `gpu2/logs/run1/ladder-2.txt`, `poolsearch/out/FACTS3.txt`.

**B23. After a -1, growing by what seems to be missing can add nothing, or not enough (found 2026-12-25 by N9 and N16;
OPEN until the README says it).** (1) The free range at the end can already be long enough and still be missed (B2),
so the missing amount is 0. Two of N9's first eight replays stopped on this. With the exact -1 of Q-P-4 it cannot
happen for `alloc`. (2) For an aligned request even an exact amount fails: a pool grown so that 256..384 is free still
refused 128 units aligned to 128, because the search asks for size + align - 1 and its fallback tries only the head of
the highest class, here another hole of 250. Growing by size + align - 1 works. (3) The order matters: make the larger
buffer first, then call `grow`. A buffer can be thrown away, a range cannot shrink; the other way round, if the larger
buffer then cannot be made, the next `alloc` returns an offset behind the end of the old one (N16, simulated without a
buffer). N17 ran only the recommended order, on WebGL2 and WebGPU: after a refused buffer the pool was unchanged.
**Law** 1. **Gate:** none yet; the sentences are requirement 6 of the proposal's section 7 and Q-N17-1. **Evidence:**
`gpu2/logs/run1/replay-repeat-near.txt`, `poolaudit/logs/findings.txt` (aligned-false-no, grow-no-way-back),
`realgpu/out/run1-singles-*.json`.

**B24. What moving blocks needs, if it ever comes back (found 2026-12-25 by N9, N16, N17 and N20 on the prototype;
PARKED with A12).** (1) A block must carry its alignment, or a move breaks it. (2) A move can overlap its own source:
copy like `memmove` or through a second buffer, and in the reported order. Of 60,000 rounds (N17, in Chrome 156, on
arrays, no GPU) none was damaged that way, 33,125 when each block was copied backward, 35,892 in reverse order. (3)
All copies are finished before anything else is written, because the old ranges are already free. (4) A callback that
copies and then throws ruins that block, and a retry does not repair it. (5) "A few moves per frame" costs a walk each
time: 4,000 blocks, one move per call, 2,009,001 reads in total, against 8,001 in one call. (6) A budget in moves does
not bound the copy: one move was 1,048,576 units. (7) In cut calls moves were reported and never recorded: 487 on the
prototype as it is, 488 with the busy flag (form b), 0 with forms e, f and g (interpreter). The caller has already
copied. **Law** none new. **Gate:** none; N21's K rows wait with A12. **Evidence:** `realgpu/out/run1-contract.json`,
`poolaudit/logs/findings.txt`, `poolinterrupt/tables/hold1.txt`.

**B25. The prototype fails open in places that the engine must not copy (found 2026-12-25 by N16 and N21; OPEN on the
prototype, which is thrown away).** `pool.length = 100` is accepted, and after the next `grow` a block of 10 reads as
100. `{ retire: 1 }` and the misspelt `{ retires: true }` both give a pool without the protection, without a word. An
error message calls the caller's `toString()` (B17 again), and `compact` on a foreign object writes to it before it
throws (B15 again). Seven of N21's ported checks are red on the prototype: E01 and E03 are the last two cases here;
the others are a false -1 (A10), a wrapped handle (H11), a wrong error class (H14, R08) and an idle `compact` that
walks every block (K12). The core held: no overlap, no lost unit and no wrong size in 446,719 allocations and 197,372
moves checked against N16's own model. **Law** none new. **Gate:** N21's rows S03 (`length`) and C06 (options),
neither written yet; E01 (ported, red on the prototype, green with a small edit); requirements 1 to 4 of the
proposal's section 7. The engine is written from the spec, not from the prototype's doors. **Evidence:**
`poolaudit/logs/findings.txt`, `poolaudit/logs/model*.txt`, `pooltests/logs/run4/`.

---

## C. Gate and measurement lessons

**C1. The zero-GC claim had no gate (F-12; FIXED in draft 3).** "0 GCs" was a one-off probe beside a check that never
looked. **Law** 7. **Gate:** section 12 (2 x 10^6 steps, 1 MiB semi-space, a count of `--trace-gc` lines).

**C2. The new gate was blind to every path its workload did not reach (F-18, F-24; FIXED).** `allocAligned`'s fallback
ran 0 times; cross-realm `statsInto` never ran. Review rounds 1 and 2 and the draft 4 audit each found more. The fix
is side heaps that force each exit every step, with a result check, and one allocating mutant per exit. Said to be
uncovered still: the `size < 16` clamps and the aligned fallback with gap 0. **Law** 7.

**C3. V8 pretenuring hides allocation from a scavenge count (F-23; FIXED in draft 4).** Without
`--no-allocation-site-pretenuring` the `pretenured-allocates` mutant shows 0 GCs; with it, 27 (one run). The flag is
asserted inside the child. **Law** 7.

**C4. Mutants written as subclasses tested the subclasses (F-19; FIXED in draft 3).** Now each mutant is one exact
replacement in the source, whose anchor must occur exactly once, and each names the sections that must catch it. A
mutant that does not load, or that crashes with a foreign error, is a FAIL. **Law** 8.

**C5. An atomic claim looked proven by a test that never contended (F-20, F-25; FIXED).** Worker start-up serialized
the claims. `draft4-race.mjs` puts four pooled workers behind a spin gate and alternates with a load-then-store
control. Recorded run: 0 bad rounds of 3000 against 236 for the control (2026-12-15, node v26.8.2, one run,
PRELIMINARY). **Law** 9. Tier: STATISTICAL, once per release.

**C6. Utilization at the first -1 falls as the largest request grows (F-9).** 94.5% at 1/1000 of the heap, 85.3% at
1/10, 76.6% at 1/2 (2026-12-14, 300 seeds per row, 1 MiB, SL_BITS 4, draft 1). A random trace, so it guides the choice
of P3's sweep and is not a result. **Law** 10.

**C7. The intake run on draft 4: its own checks pass on macOS and, for the first time, on Linux (ran 2026-12-24T23:34Z,
one run).** `draft4-check.mjs` ok (4 seeds, 225,236 ops, 0 GCs) on darwin-arm64 and on Ubuntu arm64 through LinuxRepro,
both node v26.8.2. `draft4-race.mjs`: 0 bad rounds of 3,000, control 161 (one run, load 1.67, PRELIMINARY).
`alloc-per-op --max 1`: peak 0.0089 B/op over four lanes, inside the tool's no-verdict band; the allocating control
reads 32 B/op and fails as it must. `inlining-budget-diff` draft 2 against draft 4 for `alloc` and `free`: SAME in
TurboFan and Maglev. `bytecode-budget`: NO VERDICT, because the driver never reached `_findAlignedFallback`; the other
13 sizes are in the log. **Not shown here:** any other Node version, x64, a browser; see C27. **Evidence:**
`.handoff/evidence/2026-12-24-intake/` (`rc.txt`, `provenance.txt`). The probes' results are in B2, B4, B8, B9 and O2.

**C8. "Zero dropped callees" is true inside `alloc`, not for the loop that calls it (REPORTED, 2026-12-24; CORRECTED
2026-12-25 for `free`).** The header of draft 4 says every core callee fits TurboFan's 920-byte budget "in a steady
alloc/free loop". In our driver both methods do inline all their callees (780 and 342 of 920), but the calling loop
inlines neither of them: the tool marks both as dropped, reason "budget?" (its own question mark). An inlining claim
holds for one driver only. **Correction (triage S7, M19):** `free` does not inline all its callees in a plain alloc /
free loop: the `_remove` of the next neighbour (`Tlsf.draft4.js:595`) stays a call. After a mixed load both are inlined
(opus's trace). `allocAligned` drops `_finishAlloc`, and `realloc` refuses `_reallocMove` (482 > 460). **Evidence:**
`.handoff/evidence/2026-12-24-intake/inline-2-4.txt`, `drv4.mjs`, `.handoff/triage/evidence/settle-loop.txt`. **Law**
none new. **Rule:** name the driver and the compile unit in every inlining claim. **Gate:** none.

**C9. The oracle of the check file has no proof that its own checks fire (found 2026-12-25 by all three reviews;
OPEN).** `_walk()` is what the fuzz trusts, yet at least 17 of its checks can be deleted, each alone, and
`draft4-check.mjs` stays green (N8, `checks/logs/full-*.txt`). The reviews' union was 8: live-bit count, previous link,
footer, epilogue, stat drift, listed-free, tag, live mark (triage M27: the union of the three reports; fable deletes
six at once, opus four; neon's two were run by neon only). Three more holes: it ignores flBitmap bits at or above
flCount (M25), its test `(size & 7) !== 0` (`:763`) can never be true, and header bit 2 is never checked (M26). **Law**
8: an oracle needs mutants of its own. **Gate:** none yet. RULED 2026-12-25 (D8, Q-T-4): rows of the package's own
tests, with the two missing checks in `_walk()`.

**C10. Behaviour that can change without a failing check (found 2026-12-25; OPEN).** The worst: without its type test
`allocAligned` accepts NaN and returns an offset, and the check passes (neon). Also: a tail of exactly 16 B that
`realloc` must give back (M28), a `liveBitmap` one word too short when the heap is no multiple of 256 (M29), and about
ten smaller ones (M30). N8 has the full list, 39 spots with 56 mutants, those of C9 included, and a ready check for
each (`checks/blindspots.mjs`). **Law** 8. **Gate:** none yet; as C9.

**C11. A reproduction that prints PASS can still name the wrong cause (2026-12-25).** neon-12 blames the 1 GiB
constructor for discarded code. Its script also calls `release()` before it counts. Four cases that differ in one thing
(triage S2): control 0, 1 GiB heap 0, 1 GiB heap with `release()` 11, small heap with `release()` 11. The cause is B19.
**Law** 12. **Rule:** triage re-runs the CAUSE of a finding, not only its script.

**C12. Our own probe reported damage that was not there (2026-12-25).** The first S1 run compared a freed and reused
offset with the snapshot of the old block, so every reuse looked like a changed live block. It had no control; one in
which no call is cut would have shown the fault. After the repair that control reads 0 of 960 heaps. The bad output is
kept as `.handoff/triage/evidence/settle-run1-S1-INVALID.txt`. **Law** 12.

**C13. Whether optimized code tears depends on what the warm-up made it inline (2026-12-25).** After a mixed load 0 of
960 heaps tore in TurboFan code; after a plain alloc / free loop, `free` with a free next neighbour tore in 48 of 48
depths, in 3 of 3 runs (triage S1, S7). One driver gave the sentence "not in TurboFan code", and it was false. **Law**
none new; the same as C8. **Rule:** a claim about optimized code names its warm-up, and a "never" needs more than one.

**C14. Two of the three traces in `draft4-check.mjs` section 8 stop before they fragment (found by R3, rows rechecked
by triage, 2026-12-25).** In 40 seeds `tracePhase` refuses at op 908 to 1,305, inside its first phase of 3,000 steps.
`traceMesh` refuses with one free block in the heap, before its first unload (R3), so no policy can fail there. **Law**
10. **Gate:** Q-R3-4 proposes six other traces with a half-fit control. **Evidence:**
`.handoff/research/tlsf/traces/out/all.jsonl`. R3's traces are synthetic too.

**C15. A row that answers NO as expected proves nothing without a subject that must say YES (benchmark session 1,
2026-12-25).** Our first adapter for `memory-allocator` answered "space does not come back" as predicted, but it would
have said so whatever the module did: it left a second buffer inside the module. The reviewer found it. After the fix
the same adapter says yes for a repaired copy of the module in 40 of 40 runs and for the published one in 0 of 40.
**Law** 12. **Gate:** control A6 in `.handoff/research/tlsf/bench1/faults.mjs`. **Evidence:** `bench1/logs/faults.log`.

**C16. A false refusal can belong to the adapter, not to the search (benchmark session 1, 2026-12-25).** PlayCanvas
refused wrongly in 0 of 5,788 cases without aligned requests and in 90 of 6,021 with them, because its adapter has to
pad by align - 1. **Law** 1, 12. **Rule:** count refusals with and without aligned requests, and say who pads.
**Evidence:** `bench1/logs/qualify.log`.

**C17. Three of four rivals free the new owner's block through an old handle (benchmark session 1, 2026-12-25).**
thi.ng, PlayCanvas and @humanwhocodes/memory; `memory-allocator` ends the process. A checked double free is no
difference: two of the four have it. So the one safety claim that sets 1.0.0 apart is Q-P-1. All four accept NaN as a
size. **Law** 3. **Evidence:** `bench1/logs/misuse-run1.log`, run twice, identical; each case has a clean twin.

**C18. A check set that catches every fault of its own author still passed 11 of 17 faults planted by somebody else
(2026-12-25, N16).** N9 reported 35 of 35 planted faults. Among the 11 that passed: `reset` leaves old handles valid,
`resize` never grows, one size row skipped for sizes from 128. N16's own model caught 8 of them. N9's lockstep with a
twin would have seen most (by reading, not run), but only because the twin did not have the fault; an engine has no
twin. N8 found the same in `draft4-check.mjs`: 56 mutants, each alone, leave it green, 20 of them in `_walk()`, which
is the fuzz's oracle (C9 lists 8 such checks, C10 about ten more places). **Law** 8. **Rule:** the faults are planted
by someone who did not write the checks. **Gate:** N21's 210 mutants, all caught in run 4, to be moved into `npm test`
(Q-N21-3). **Not shown:** that a chosen list of mutants stands for all defects. **Evidence:**
`poolaudit/logs/gaps.txt`, `checks/logs/matrix.txt`, `full-*.txt`.

**C19. A large count says nothing about a case that the run never reached (2026-12-25; five sessions).** (1) N9 tried
9.2 million stale handles and accepted none. No try came after a generation had wrapped without `retire`; there the
first handle is live again after 63 pairs of alloc and free at 2^24 nodes (N16, A10). (2) N19's planted fault and one
false claim survived its random pools, which hardly ever hide a fit that deep in a class; a built case caught both.
(3) The random part of N21's row A10 never met the situation it was named for. (4) Our own triage probe kept at most
one block in each free list, so it saw "memory lost only" for a cut `alloc`; with several blocks in the list a live
block is damaged (N1: 47 heaps of 131). (5) The first plan for a rival's merge defect could not fail, because the
default buffer always had room at its end (N4, by reading; B1's changed probe shows the defect). **Law** 12, near 7.
**Rule:** count how often the named case was reached, and fail on 0; a case that random input does not reach is built
by hand. **Gate:** requirement 12 of the proposal's section 7. **Evidence:** `poolsearch/logs/hold1/check-faults.txt`,
`poolsearch/logs/hold2/check-faults.txt`, `interrupt/tables/damage.txt`, `gpu2/logs/run1/ladder-*.txt`,
`.handoff/triage/evidence/settle.mjs:38`.

**C20. Every reachable state of a small heap can be visited, and the claim ends at that size (2026-12-25, N11 and
N15).** Draft 4: all 25 heap sizes from 24 to 216 bytes, 20,994,674 states, no violation. Prototype: all pools up to
10 units with every node limit, 5,422,164 states. In both the number of states equals a count made without the
allocator, so nothing well-formed was missed. **What it adds:** two planted faults need 7 calls. The one in the
prototype is invisible at 6 units (the search closes clean) and found at 7. **What it also showed:** `_walk()` cannot
see an unsplit tail, a false -1 or a lost payload word. Those three were caught by the model alone, the model alone,
and the payload check alone. So a walk proves structure, never the promises. **Law** 8, 12. **Gate:** Q-CL1, Q-PC3: a
closed search in `npm test`, with faults that must fail; it holds only for the build it ran on. **Not shown:**
anything about larger heaps, cut calls, threads or generation wrap. The model was written after reading the code.
**Evidence:** `closure/logs/hold2.txt`, `hold3.txt`, `poolclosure/logs/hold3.txt`.

**C21. Our own checkers were wrong four more times, and a clean subject beside them showed it (2026-12-25; C12
again).** N15's first run compared `false + 0` with `false` and reported every refusal: 41,260 violations in 212
states. N20's timeout probe forgot a handle whose `free` or `resize` was cut although it was still live, and called
its correct move an error. N11's package test compared an object without a prototype with `{}`. The first MA-2 runs of
benchmark session 1 gave no verdict, because our own script kept the previous lane's allocator alive (reported by the
coder, no log). Three times the unchanged subject in the same run, or a control, exposed it. **Law** 12. **Rule:**
when a probe is repaired, run the old and the new rule on the same state and count both. N20 did: 6 alarms by the old
rule, 0 by the new. **Gate:** none. **Evidence:** `poolclosure/logs/hold1.txt`,
`poolinterrupt/out1/g.term-interp.txt`, `poolinterrupt/tables/term.txt`, `closure/logs/package-test-run1-TESTBUG.txt`.

**C22. A gate that matches source text or a list of names watches the spelling, not the behaviour (2026-12-25; N8,
N14, N16, N19).** Both ways round. Too quiet: section 9's pattern sees only the literal `H[0]`, so a plain write to
word 0 in another spelling passes (N8, mutant `reset-plain-index`). The "no loop" gate reads only the methods it
lists; a loop in a new helper passes unseen (N14, by reading). Too loud: N14's aligned search broke no behaviour
check, yet `draft4-check.mjs` failed 6 times, because the text that five mutants edit and one method name were gone.
By luck: N9's set noticed a missing aligned fallback only because a method on its list was never compiled. **Law** 8.
**Rule:** observe the access or the count where possible (N8 records plain accesses through a proxy). Where names
stay, the gate fails on a method it does not know. **Gate:** requirement 10 of the proposal's section 7. **Evidence:**
`checks/logs/full-3.txt`, `aligned/logs/4-check-plain.txt`, `poolaudit/logs/gaps.txt`.

**C23. A race control has to be made to collide (2026-12-25, N12).** Four workers recovered one dead buffer. In the
first run all zeroed word 0 at the same moment, and the control had two winners in 5 of 1,500 rounds: INCONCLUSIVE by
the limit of 20 set before. With the starts spread over 0 to 60 us the same control collided in 1,486 of 1,500. The
candidate read 1,500 of 1,500 clean in both, so the first run looked as good as the second. **Law** 9, second witness
after C5. **Rule:** a race test states its collision limit before the run and tunes the timing on the control, never
on the subject. Tier: STATISTICAL. **Gate:** the limit in N12's race driver; for a byte version only. **Evidence:**
`owner/out/run1/race.txt`, `owner/out/race.txt`.

**C24. A lead of half a point at 40 seeds turned round at 400 (2026-12-25, N2's replay).** On the building trace the
round-up split led by 0.56 points and tripped the threshold of 0.5 that was set before the run. The lead was 1.2
standard errors, with 31 of 40 seeds tied. On 400 fresh seeds it was -0.49 (standard error 0.13). The stricter rule,
0.5 points AND 3 standard errors, was written after run 1 and before the fresh seeds; run 1 was not pooled in. The
half-fit control was weak there too: 1.6 standard errors at 40 seeds. So building is no fill gate (Q-N2-4). By that
rule the trace is a tie. At 400 seeds the half-fit control did separate, by 8.4 standard errors. **Law** 10. **Rule:**
a threshold in points comes with its standard error, and a rule changed after a look is tested on new seeds only.
**Gate:** the benchmark's "better" (N23). **Evidence:** `sizes/replay/out/spread.md`, `spread2.md`,
`sizes/replay/INTAKE.md`.

**C25. One file can be the whole statistic (2026-12-25, N2).** "94% of all glTF blocks are under 3 KiB" is true of the
157 Khronos models and says nothing about models: one stress test supplies 19,993 of the 22,394 blocks. Without it the
share is 47.4%, and for the 44 models that are not tagged as tests 25.3%. Without it the mean is 79,797 B instead of
9,673 (133,817 for the 44 models). All three lie above the crossover of O1. The stress test alone, mean 1,252 B, lies
below it on a full heap (1.9 to 3.2 KiB) and inside the band of a half full one (1.1 to 1.6 KiB). Two of N2's
predictions held only through that file. **Law** 10. **Rule:** a table over a collection names its largest contributor
and is printed without it as well. **Gate:** none. **Not shown:** that sample assets look like a product's assets.
**Evidence:** `sizes/out/stats.md`.

**C26. A wrong range on a GPU buffer gives a wrong picture, not an error, and neither bytes nor pixels are enough
alone (2026-12-25, N17 and N22; Chrome 156 on an Apple M4 Pro).** With a wrong or stale offset every byte in the
buffer was right, no error came, and only the pixels differed. Pixels can miss a fault too: a draw that started one
record too far changed the picture in all 6 scenes with crossing lines but in only 2 of 6 without, and the read-back
cannot see that fault, because the buffer is right (N22). After `grow` a WebGL2 vertex array still draws from the
deleted buffer, without an error. So the oracle reads the buffer back AND compares pixels, and a wrong draw start
needs a scene in which it shows. That pixels alone miss a wrong byte is by reading (N17: small triangles hidden under
later ones); no run showed it. `getError()` is no witness for one call: it can report an older mistake, and reading it
swallows that (by reading). **Law** 12. **Gate:** none yet; sessions W and D1 plant a skipped copy and a wrong offset.
**Not shown:** any other GPU, browser or system. **Evidence:** `realgpu/out/run1-mutants-*.json`,
`run1-singles-webgl2.json`, `multiseries/logs/run1.txt`.

**C27. Draft 4 passes its checks on every engine tried, and the zero-GC gate on Node cannot see what Chrome's number
format allocates (2026-12-25, N10).** The unchanged check passed on 19 of 19 Node runs: 22, 24, 26 and a 27 alpha,
macOS and Linux, arm64 and x64 under Rosetta. The sections without Node APIs passed in Chrome 156. But with 31-bit
Smis (d8) unoptimized `alloc` / `free` allocate from the first call: 59 collections in 400,000 steps when the search
ends in list 31, 32 when the live bit is slot 30, 19 for counters from 2^30. Node read 6, 0 and 0 there, and 24 for
counters from 2^31. Every lane reads 0 in default tiers on both; the allocating control reads 6 to 18. This answers
the "not shown" of B18. **Law** 7. **Rule:** a zero-GC claim names the tier AND the number format. **Gate:** the
claim's wording is ruled (Q-E1), and a d8 lane in the release checks (Q-E2); session G drafts it. **Not shown:** real
x86, Firefox, Safari, what the garbage costs. **Evidence:** `engines/evidence/hold1.txt`, `browser.txt`.

**C28. The same aligned search gained space before the fast one and nothing after it, on loads with large alignments
(2026-12-25, N14 and N19).** R3 let an exhaustive aligned search run after the normal one had failed, saw refused
bytes change by less than 2%, and called false refusals nearly free. That holds only for that place. Every fourth
request at align 4096 on draft 4: testing the head of every class after the wide search changed the refused bytes by
about -0.5% and the fill by +0.02 points, in place of it by -19.6% and +3.93 (every block: -0.3% after, about -21%
before). On the prototype, every fourth request at align 1000 units: refused units +0.10% after, -3.10% before; with
every request at strides of 3 to 12 units -0.00% and +0.22%: no refused units are saved there, although 4.9% fewer
requests are refused. **Reason (N14's explanation, not isolated):** the wide search cuts a large block although a
smaller one would do, and later requests need the large one. N14 also expected 32 steps down from the highest class to
remove most false refusals. On the old heap 83% of the missed blocks lay that close, yet 12,277 of 18,035 were left.
**Law** 10. **Rule:** a miss counted on the old heap does not predict what a new policy gains; replay the policy.
**What came of it:** A16, too slow. **Evidence:** `aligned/out/TABLES.md`, `poolsearch/out/FACTS3.txt`.

**C29. V8 throws a stack overflow at a loop's back edge too, not only at a call (found 2026-12-25 by session H,
repeated on the engine by the main session).** The engine's first reviewer ruled that `reset()` cannot be torn by an
overflow, because it calls nothing after its first store, and gave 400 of 400 clean overflows as proof. Those ran in
default tiers. In interpreter-only code, near the stack limit, `Tlsf.js` 9e4d1e78 was left torn in 51 of 60 rounds with
`maxBlocks` 20000 on node 26.8.2 and in 60 of 60 on node 22.23.4; with small tables in 1 to 14 of 300. Default tiers: 0
of 960 here, 1 of 600 in H's run on its reference build. The instance then did what Q-L-1 rules: every method refused,
the next `reset()` repaired it. **Root cause:** the interpreter's check at a back edge can report the overflow; H's
logs name `for` lines. **Law** 7, 12. **Rule:** "no call after the first store" is not enough, "no back edge" belongs
to it (form f has both); a stack-limit result names its tier and table size. **Gate:** I05 and E3's stack lane, with a
large `maxBlocks`. **Evidence:** `.handoff/evidence/2026-12-25-torn-reset/`, `.handoff/h/logs/h5-reset-edge.txt`.

**C30. A rule fixed in advance can ask the wrong question (2026-12-26, V).** V's first rung asked for a named need,
where law 11 asks for a named consumer, and V then read its own rule as "build" without a written answer to the last
rung. Its reviewer caught both. **Law** 11. **Rule:** a decision rule quotes the law it applies, and every rung has its
written answer before the rule is read. **Evidence:** `gpu3/INTAKE.md`, `gpu3/HANDBACK.md`, "Review".

**C31. "No error" from a lost WebGPU device does not mean "it worked" (2026-12-26, V).** `createBuffer` still returns
an object there and `popErrorScope` answers null. **Law** 12. **Rule:** ask for the lost device as well as for the
error. **Evidence:** specification, and Chrome 156 in `gpu3/out/run6.json`.

**C32. A planted fault can make a promise hang, and the check then ends without a red line (2026-12-26, V).** Node
exits with code 13 and the list of faults is just shorter. **Law** 8. **Rule:** every wait in an asynchronous check has
an end, and the number of faults reported is compared with the number planted. **Evidence:** `gpu3/logs/check-run2.txt`
to `check-run4.txt`.

**C33. On Adreno phones a WebGL2 buffer loses what a GPU copy put into it, when a draw and then an upload follow
(2026-12-26, three runs by the maintainer).** Honor ALI-NX1, Android 15, Chrome 159.0.8154.112, ANGLE on OpenGL ES,
Adreno 710, driver 0615.98. Growing by `copyBufferSubData` with a draw between the uploads left 6,721,520 of 33,771,808
bytes zero, in every round, `getError()` 0. **What the numbers show:** one rule gives all 15 stops of page 2, old and
new buffer, to the byte: the first `bufferSubData` behind a draw, into a buffer that was filled by a copy, wipes all
that was in it before; buffers up to 7,812,512 bytes do it, from 9,765,648 on they do not. So the later copy is
innocent, which is why `finish()` before it, smaller pieces, a wait and another framebuffer did not help. Clean: no
draws, one upload and draw per frame, `flush()` behind every draw, a new upload in place of the copy; also one draw and
one copy without an upload behind. Clean on ARM Mali-G52, Apple GPU, Apple M4 Pro. **Seen by others:** oxygen (Adreno
830), textscene-inspector pull request 2938 (Adreno 840, 2026-12-22); both blame the copy out of a buffer in use.
**Then shown in its shortest form** on the same phone (`adreno/repro.html`): copy, one draw, 64 KiB uploaded into the
end; 0.125 to 7.9375 MiB lose all the copied data, 8 MiB and more nothing; 1 KiB instead of 64 KiB is harmless; without
the draw, without the upload, without the copy, or with a `flush()` behind the copy or the draw it is right. **Not
shown:** what the driver does inside, index buffers, WebGPU, other models. **Law** 7, 12. **Rule:** no GPU copy to grow
a WebGL2 buffer; `flush()` was clean on one phone, which is no promise; a check draws between the uploads and reads
back once; a first explanation is held against every number before it is written down (mine, "the copy loses data", did
not explain a damaged OLD buffer). **Evidence:** `.handoff/research/tlsf/adreno/results/`, 091328, 092843 and 094045;
reported to ANGLE as https://issues.angleproject.org/issues/600579754. **Added the same evening (page 4, same phone,
both ANGLE backends):** on Vulkan all 38 lines are right, on OpenGL ES 24 are wrong. ANGLE a7c669049dfa, the phone's
version, hands both calls straight to the driver (`BufferGL.cpp`), so the driver is the likely place; no native run
proves it. A draw sees the loss too; no usage hint and no 100 ms wait helps. "1 KiB is harmless" holds at 4 MiB only
(up to 12 KiB there, 16 KiB loses); at 1 MiB, 1 KiB already loses the data. **Evidence:** `results/20261226-205647`,
`-205835` (Chrome's page translation put part of that text into Bulgarian; the count does not come from the text).

**C34. A row can be right and its test narrower than its text (2026-12-26, session Q).** Faults written from the row
texts, not from the code, showed it: four passed every behaviour file they were run on, among them a wrong -1 from
`allocAligned` for large sizes or alignments, and an error after a cut `reset()` without the method name. The engine
has none of them. All four are caught by checks whose author did not start from the tests, but for two of them only
after the gap was known. **Law** 8. **Rule:** before a release somebody who has not read the tests writes checks from
the spec, and plants faults from the row texts. **Evidence:** `.handoff/qa/HANDBACK.md` sections 3 and 4, `q1a.md`,
`q1b.md`; `test/boundary.test.mjs`, `test/boundary-teeth.mjs`.

**C35. Two builds can be compared fairly in the source and unfairly after inlining (2026-12-27, session M).** The
engine's `_carve` (722 bytes of bytecode) and `_release` (893) are over V8's limit of 460 and stay calls. The plain
twin's `_carve` (390) is under it, is built into `alloc`, and then `alloc` itself is too big for the loop. So 1.028 in
`pair` and 0.847 and 0.845 on the 16 traces compare two shapes of call; neither is the cost of the protection, and the
15% is no speed-up. **Rule:** before a timing, count which calls are left in each build, in several processes; if they
differ, say so beside the number or time a setting at which they are the same (`--max-inlined-bytecode-size=330`).
**Law** 10, 12. **Evidence:** `.handoff/m/HANDBACK.md`, `.handoff/m/logs/inlining.txt`.

**C36. One engine, two speeds: a median of rounds can hide that processes fall into two groups (2026-12-27, session M
and the main session).** At the limit of 330, 52 of 105 engine processes ran at 1.057 of the twin and 47 at 1.113; each
stayed at its level. 1.069 is the median of round medians and no level of its own. The machine code of `_carve` and
`_release` was the same in 48 processes, except for one embedded address; what differs is where the code lies (entry
address 0 or 32 modulo 64). **The cause is NOT known;** nobody has the address and the time of the same process.
**Rule:** print the single processes beside the median, and check before the warm-up is fixed that the time per pass
has settled. **Law** 10. **Evidence:** `.handoff/m/HANDBACK.md`, `.handoff/research/tlsf/cheaper-f/NOTES.md`.

**C37. The fill row of the benchmark on the finished engine (2026-12-27, session M).** X02 passes on 9 of 9 golden
traces, and K2 does not fire: PlayCanvas is clearly better on none of the 9. The single rows `grow` and `khronos-real`
prove nothing about the second level of lists (rule V2), because HalfFit is not clearly worse there. **Law** 10.
**Evidence:** `.handoff/m/HANDBACK.md`.

**C38. The shorter `alloc` path takes 21% less time, and what the protection costs now (2026-12-29, session carve2).**
Registered run on an Apple M4 Pro, Node 26.8.2: 21 rounds, 2,709 processes, builds in shuffled order. New / old for one
`alloc` plus one `free`: 0.789 (0.787 .. 0.792) as shipped, 0.767 (0.765 .. 0.769) at random places in memory; with 64
live blocks 0.899, with half of the calls aligned 0.963. A byte copy of the old engine: 1.000 (0.997 .. 1.003). Each
against its own plain twin, at `--max-inlined-bytecode-size=220`, where all four builds keep the same two calls (at
C35's 330 the new twin's `_carve`, 242 bytes, is built in): old 1.062 (1.059 .. 1.066), new 1.044 (1.042 .. 1.045). At
the default setting new / twin is 0.951 (0.936 .. 0.965), because V8 compiles the twin differently (C35); that says
nothing about the protection, not even the sign. **A flaw of the run:** another session reports about 800 short node
starts during it. The harness looked once per round and saw none. The slowest new process (586 us) is still below the
fastest old one (709 us). **Law** 10, 12. **Evidence:** `.handoff/carve2/time/logs/verdict.txt`, raw data beside it.

**C39. A comparison is only "harder" if both builds can stand in the same place (2026-12-29, session carve2).** Two
builds can lie at different places in every process, only because their code has another length; a byte copy as A/A
control does not show it. The first timing rule took the old engine's fastest OBSERVED place for its fastest possible
one, and said REAL in 20 of 20 made-up runs without a gain. Its own self-test agreed, because the made-up data gave
both builds the same places. **Instead:** junk code of random length in front of the measured code, places compared
like with like, no answer without common places. **Rule:** make up the case that the real data show. Two smaller traps:
V8 logs nothing when optimized code is only thrown away, so ask for the state at the end; and a dry run without a clock
found that the harness read the place in 0 of 80 processes. **Law** 10. An addition to C36, whose cause stays unknown.
**Evidence:** `.handoff/carve2/review/REPORT.md`, `.handoff/carve2/PLAN-timing.md`.

**C40. Splitting a method splits its tests (2026-12-29, session carve2).** Rows that saw the shared `_carve` through
one caller went blind for the other method, in both directions. One planted fault in the new `_carve` (the link back
set after the rest is listed) passed every test file that was run. **Gate:** F06, for both methods. **Rule:** for each
fault that the old suite caught, plant it in each half and see that a row still catches it. The same review found an
older gap: when the check for a worn-out range behind the list head is missing, no package test that was run saw it, in
1.0.0 neither. The code was right; H05 covers it since 1.0.1. **Law** 10. **Evidence:**
`.handoff/carve2/review/REPORT.md`, findings 3 and 6.

---

## D. Process and doc-truth lessons

**D1. A draft started without reading the suite's own prior art.** The October prototype already had out-of-band
validation, model-checked fuzz and the stale-pointer limit. Draft 1 (November) shipped the fail-open that the prototype
had fixed, and drafts 2 to 4 rebuilt the rest. **Rule:** P0's INTAKE lists `../Research/` and `../../Learning/` files
by name before any probe.

**D2. ROADMAP rows that no longer describe the draft (OPEN, found 2026-12-24).** Section 4's "draft position" column is
draft 1's: R-3 (now 5), R-4 (now per-call `allocAligned`), R-5 (now footer + PREV_FREE), R-6 (now a bitmap), R-8 (now a
full `realloc`), R-9 (now `statsInto`), R-10 (`MAX_PAYLOAD` is 1073741812, not 2^30 - 8). Section 8's caveat describes
an `alloc-per-op` that no longer exists (I8). Section 6 promises the failing seed as an artifact, but its sketch has no
upload step. **Rule:** a planner must not take section 4 as the current state.

**D3. Four drafts settled six questions that nobody ruled.** R-3, R-4, R-5, R-6, R-8 and R-9 have code, tests and
mutants, and still count as open. That code is evidence for a PROPOSAL, not a decision. **Rule:** P0 offers each as a
Q-id with the draft's choice as an option, and may refuse it.

**D4. A "blind recall" test that its own prompt gave away (caught before use, 2026-12-25).** The review plan counted
how many reviewers find B2, B8 and O2 unaided, while the prompt asked about stale offsets, what -1 proves and what a
fresh block contains. **Rule:** before counting independent discoveries, search the prompt, and the comments in the
files under review, for the answers.

**D5. RULED 2026-12-25: the three independent reviews run now, on draft 4, before P0** (asked "now, on draft 4" or "at
the 0.1.0 candidate"; the maintainer: "Now."). Opus 5.6, Fable 5.2 and neon, xhigh, on frozen copies of 6eb9abad; then
one triage session, which fixes nothing. Plan: `.handoff/plans/PLAN-review.md`. **Done 2026-12-25:** 45 findings, 15
leads and 21 questions became 34 rows (`.handoff/triage/MERGE.md`): FIX 8, DESIGN 8, DOCS 10, TEST 6, REJECTED 2. All
45 reproductions passed here.

**D6. Three independent reviewers were worth it: 16 of the 34 rows carry an id from one of them only (2026-12-25).** 7
rows by two, 11 by all three. Among the 16: write after free (B11), the replaceable `copyWithin` (B14), the discarded
code (B19), the tail checks (C10). Some of the 16 stand in another report's text without an id. All three got B2, B8
and O2 right, and the same mechanism was graded differently in 12 rows. **Rule:** quote severities, never average them;
a single finder is no reason to drop a row.

**D7. A merge table needs its own review, and so does the fix of that review (2026-12-25).** MERGE.md was rejected
twice: 8 literal blockers, then 3. The common fault was a sentence wider than its run ("none in TurboFan code", "all
callees inlined"), and one of the last three stood in text that the fix round had added. The brief allowed one fix
round, so triage stopped; the reviewer had written that with exactly its three texts the table is approved, and the
maintainer allowed them ("Apply and continue"). **Rule:** a sentence added in a fix round is checked against its
evidence file like a new claim.

**D8. RULED 2026-12-25: the five triage questions (the maintainer's words are the option texts, in
`.handoff/triage/RULINGS.txt`).** Q-T-1: the proposal follows directly, there is no draft 5; the 8 FIX rows become
requirements of the engine plan, each with a test that is red on draft 4. Q-T-2: an instance cut in the middle of an
operation must not go on serving (B10); the cheapest form that N1 shows to work, only if an A/B timing shows no loss,
else documented only; the constructor always gives word 0 back (B13). Q-T-3: B9, A9. Q-T-4: the TEST rows go into the
package's own tests, `draft4-check.mjs` is not changed any more (C9, C10). Q-T-5: cleanup (M20, M21) waits for the
engine plan and needs evidence for a named driver; no timing run is made on draft 4. Read them together with D9, which
came at about the same time.

**D9. RULED 2026-12-25: what 1.0.0 is (Q-U1 .. Q-U3).** Source: the maintainer in session N13, 2026-12-25 09:24:45Z:
"all recommended options" (read in its transcript by the main session and by triage); option texts in
`.handoff/research/tlsf/byteusers/HANDBACK.md`. **Q-U1 (a):** 1.0.0 is one class, built from a length, metadata
outside, sizes in the caller's units, bytes are one of the units; the README shows a WebAssembly region and a GPU
buffer; draft 4 stays in the repository as research. **Q-U2 (a):** a byte version with metadata inside, if it ever
ships, manages a region (buffer, byteOffset, byteLength); it is not part of 1.0.0. **Q-U3 (a):** SuperSonic is not
asked now. **What it does to the FIX rows of D8:** a class that writes nothing into a buffer has no object for M2
(B14), M3 (B13), M7 (B12) and the `H` part of M13 (B9); M1 (B10) changes shape. M15, M22, M23 and the tables part of
M13 are not touched by this argument. By reading; session P or N5 says for each row what carries over. The B entries
stay OPEN: draft 4 still has these defects.

**D10. RULED 2026-12-25: the surface of 1.0.0 (Q-P-1 .. Q-P-12, option (a) each).** Source: the maintainer in session
N17, 16:07:16Z, "yes, all recommended options", to the sentence "if you meant the recommended options for the whole
proposal"; again in session N18, 16:07:44Z, "N5's recommendation now" (both read in the transcripts by the main
session). Binding text: `.handoff/research/tlsf/proposal/PROPOSAL-tlsf.draft.md`, sha256 c2674b69, section 2. In short:
- **Q-P-1:** `alloc` returns an opaque handle above 0. A freed one is refused for ever; nodes wear out, and the block
  limit falls with them; no option turns this off (A10).
- **Q-P-2:** the caller gives `maxBlocks`, the most live blocks. It never rises. -2 at the limit; 2 x maxBlocks + 2
  nodes (A11).
- **Q-P-3:** `grow(newLength)` only. Nothing moves, no way back. README: make the larger buffer first, then call `grow`
  (A12).
- **Q-P-4:** -1 from `alloc`: no free range holds `size` units. -1 from `allocAligned`: no free range is 1/32 or more
  larger than size + align - 1. The new aligned search enters only once its timing is accepted; until then the
  prototype's stays. It has been timed since and missed its mark (A16).
- **Q-P-5:** exact split, 32 lists per power of two (A14). **Q-P-6:** `allocAligned` takes any whole number.
- **Q-P-7:** no `resize` (A13). **Q-P-8:** six read-only numbers, no call counters, no `statsInto`, named exports only.
- **Q-P-9:** every method computes first, then writes without a call. Adopted if an A/B shows no loss beyond the A/A
  spread; otherwise the safe order of writes, then the busy flag, then documented only.
- **Q-P-10:** `RangeAllocator` in `Tlsf.js`. **Q-P-11:** the list of what the first release leaves out.
- **Q-P-12:** all 14 small points, among them: a handle that is not live gives a RangeError (point 2, a departure from
  the suite's "a query returns NaN"); lengths up to 2^30 - 1; `maxBlocks` up to 524,287; first version 1.0.0 (point
  10).

**Still open under it:** two timings (Q-P-8, which names no fallback, and Q-P-9); that of Q-P-4 has run (A16); the
start word for benchmark session 1 (point 14); a last yes before 1.0.0 is published (point 10); SOURCES.md before the
first public push (point 7); the name of the demo's reader (point 13). **Not shown:** the combined class was never
built. The proposal's text was reviewed again after the ruling: all 20 fixes are in, nothing found changes what was
accepted. One wrong wording stays, because the text is pinned by its sha: under Q-P-9 it says that `free` cannot be
inlined on P in either form; right is that the work of `free` stays a call in both forms (N20). The proposal also lists
what it takes to follow from Q-U1, for example that the October HOLD (A1) is over; it asked for objections, and the
maintainer named none.

**D11. RULED 2026-12-25: the questions of the night sessions, recommended option each time.** Said in each session's
own chat, mostly as "all recommended options"; every answer was read in its transcript by the main session. Option
texts: `HANDBACK.md` in the folder named, under `.handoff/research/tlsf/`. Times are UTC.

| Ids | Folder, time | Ruled | Holds for |
|---|---|---|---|
| Q-R1..4, Q-B1, Q-B2; Q-B3 | rivals, 09:22, 09:24; Q-B3 in the main session | benchmark rules; the maintainer reports confirmed defects (Q-B3); npm installs only in `benchmark/`, exact versions; AssemblyScript after the first release | benchmark |
| Q-N2-1..3 | sizes, 09:24 | real traces; the replay; golden rows | tests |
| Q-N2-4 | sizes, 09:41 | "Use nodeperf": the fill gate for small blocks; building only counts overhead | tests |
| Q-E1..3 | engines, 09:36 | zero heap allocation per call ONCE OPTIMIZED; a d8 lane in the release checks; Node >= 22 | 1.0.0 |
| Q-CL1..3 | closure, 09:42 | a closed search is a package test with must-fail controls; its sentence with its condition; rerun after a fix | 1.0.0 |
| Q-N8-1..3 | checks, 09:54 | which block is picked is unspecified; so is the order of two argument errors; bs37, bs38 follow the counters | Q-N8-1: 1.0.0. Q-N8-2: asked for `realloc`; the proposal reads it the same for `allocAligned`. Q-N8-3: no object (Q-P-8) |
| Q-N1-1..3 | interrupt, 16:02 | a cut call never damages a live block, may lose one (build g, after an A/B); a cut moving `realloc` leaks; the constructor un-claims | byte version |
| Q-O1..4 | owner, 16:04 | 12-bit tag 0xF7A and 20-bit stamp; the only DOCUMENTED recovery is `new T(buffer, deadClaim)`; a refused `reset()` drops the views | byte version |
| Q-N14-1..3 | aligned, 16:04 | the aligned search over class heads, after an A/B; "at most one probe per class"; the "free, then the same request" sentence | draft 4; 1.0.0 has Q-P-4 |
| Q-PC1..2 | poolclosure, 16:05 | sentences for an unfinished `compact` and for -2 | only with `compact` / a node count |
| Q-PC3 | poolclosure, 16:05 | closed search: 7 units in `npm test`, four planted faults must fail; 10 units in `npm run verify` | 1.0.0 |
| Q-N17-1..4 | realgpu, 16:05 | larger buffer first, then `grow`; any whole alignment; attribute pointers at draw time; WebGPU moves through a second buffer | 1.0.0; the last only with moves |
| Q-N18-1 | priorart, 16:06 | the four unproven leads in zuballoc and Bevy: nothing is run or reported | - |
| Q-N19-1..4 | poolsearch, 16:06 | as Q-P-4; no second search before -2 | 1.0.0 |
| Q-N20-1..3 | poolinterrupt, 16:06 | form f, else g, else b; `reset()` any time; all arrays first, then swap | the first: 1.0.0 (Q-P-9) |
| Q-N21-1..4 | pooltests, 16:06 | RangeError for every bad argument; -1 or -2 unspecified when both apply; mutants in `npm test`; an idle `compact` returns at once | 1.0.0; the last only with moves |
| Q-N22-1..2 | multiseries, 16:06 | A15 | 1.0.0 |
| Q-N23-1..4, Q-D1..3 | plans2, 16:06 | traces in the repository with SOURCES.md, never shipped; benchmark session 1 before the engine plan; the demo reads the internal arrays; WebGL2 only; two pages; the demo does not hold 1.0.0; an outside reader | demo, benchmark |

Main session, "Yes, pin it": `@zakkster/lite-utils` is a devDependency at an exact version. **How two answers fit
together (the main session's reading, not a ruling):** Q-O1 and Q-N1-1 speak of "the next draft", and Q-T-1 says there
is no draft 5. So both wait for a byte version (Q-U2). Q-N1-1 names form g and Q-P-9 form f; they are for different
classes, and on the pool g's one advantage, an inlined `free`, is gone (N20). **Never asked on their own:** Q-N16-1..5,
Q-N9-1..6, Q-N1..7, Q-C1..6, Q-G1..6, Q-R3-1..4. The proposal's section 8 says which Q-P answer settles each one.
Q-N16-3 has no object: 1.0.0 has no `compact`, and Q-PC1 would exclude its option (a).

**D12. RULED 2026-12-25, evening: three questions of the engine plan.** Asked by the main session in its own chat,
answered in the question dialog, recommended option each time; option texts in `.handoff/spec/HANDBACK.md`, section 4.
**Q-L-0:** session L works in the reviewer's four literal texts and its small notes after a second rejection, and only
those lines are checked once more; another rejection ends the session (precedent: D7). **Q-L-1:** an instance whose
`reset()` was cut throws a plain Error that names `reset()` from every method; `isLive` answers false; the six numbers
can be read but mean nothing until then. **Q-L-3:** `@zakkster/lite-leak` 1.10.0, `@zakkster/lite-gc-profiler` 1.16.0,
`@zakkster/lite-signal` 1.5.2 and `typescript` 7.0.2 are devDependencies at exact versions, and session H may install
them in the package folder; `dependencies` stays empty. Also said there: once the plan is approved and checked,
sessions E and H start side by side. **Open:** Q-L-2, only if session T refuses form f.

**D13. Option letters moved between two versions of the proposal while other sessions were quoting them
(2026-12-25).** N5's update gave Q-P-4, Q-P-7, Q-P-9 and Q-P-10 a new recommendation and moved it to (a). N18 had
already recommended by the old letters: its "(c)" for the name is today's (a). Nothing was ruled wrongly: the
maintainer ruled on one text with a fixed sha (D10), and N5, N18 and N21 each printed how the letters moved. The same
evening showed the second half of the trap: "all recommended options" in one chat covers only the questions asked
there. N17 read it that way and asked back; the answer became D10. **Law** none new. **Rule:** a letter is never
reused; a changed recommendation gets a new letter. A ruling is recorded with its Q-ids and the sha of the text it was
given to. **Gate:** none. **Evidence (by reading):** `proposal/PROPOSAL-tlsf.draft.md` (table at the top),
`priorart/HANDBACK.md` section 4, `pooltests/HANDBACK.md`.

**D14. RULED 2026-12-25, evening: the timing run of Q-P-9 goes ahead after a second rejection (Q-FA-1, option (a)).**
Asked by the main session in the question dialog; answer "Yes, run it (Recommended)". The second review named one exact
fix (a longer warm-up, because V8 still recompiled form f inside the timed passes) and approved the files with it in
advance, by hash; all 14 scripts and 10 builds were compared with those hashes before the question. One run of about 7
to 8 minutes, up to 8 hours of waiting for a quiet host, never repeated to get another answer. **Evidence:**
`.handoff/research/tlsf/formsab/INTAKE.md` (M1 .. M11), `HANDBACK.md` there.

**D15. RULED 2026-12-25, evening: the demo's first half gets a third review round, literal fixes only (Q-D1-1, option
(a)).** Asked by the main session in the question dialog; answer "Yes, one more round (Recommended)". The second
reviewer wrote the code fixes, so a new reviewer reads them, and only what changed. Another rejection ends the session.
**Evidence:** `.handoff/research/tlsf/demo1/HANDBACK.md` sections 8 and 9, `round2-candidate.diff` (d60de1c1) there.

**D16. RULED 2026-12-25, night: one last test fix for the demo after its third rejection (exception to D15).** Asked by
the main session in the question dialog; answer "Yes, apply it (Recommended)". Only the reviewer's exact fix to
`demo/checks.mjs` goes in (result 7e6722fa), the 32 tests run again, and no fourth review reads it; any failing test
ends it. **Why the test was weak:** `Math.abs(x - y) > 1e-6` is false for NaN, so a check written that way passes on a
value that does not exist, and it ignored the colour. **Rule:** a check states what must hold and negates it
(`!(Math.abs(x - y) <= 1e-6)`). **Law** 8. **Evidence:** `.handoff/research/tlsf/demo1/round3-candidate.diff`
(b343b03e), `HANDBACK.md` there.

**D17. RULED 2026-12-25, night: the release gates get one last literal fix, and no lock file (session G's two
questions, option (a) each).** Asked by the main session in the question dialog. (1) "Yes, fix and check": the Maglev
lane of the stack-limit gate was red at random on the good build on Node 24 (36 of 50 runs, by the reviewer), because
the function under test was not always in that tier; the reviewer's fix gave 0 of 50. The same reviewer checks only
those lines; another rejection ends the session. (2) Q-G-1: `package-lock.json` stays out of the repository. The dev
packages are exact, what they pull in can move, so a red night may come from there. **Law** 7, 12. **Evidence:**
`.handoff/research/tlsf/gates/HANDBACK.md`, `round2-fix.patch` there.

**D18. RULED 2026-12-25, night: the benchmark's traces stay as they are (Q-B2-1 .. Q-B2-3, option (a) each).** Asked by
the main session in the question dialog. (1) Sizes taken from seven Khronos models with unusual licences stay, named in
`benchmark/SOURCES.md`. (2) Tile sizes from two repositories without a licence that we could find (`tiles-dingo`,
`tiles-m20`, `tiles-legion`) stay, with "none found". The traces hold sizes only, no part of a model or tile. (3) All
19 traces stay in the repository, 15.8 MB packed, `larson` and `phong` included (as Q-N23-1). Nobody gave legal advice.
**Still the maintainer's:** reading SOURCES.md once before the first public push. **Evidence:**
`.handoff/research/tlsf/bench2a/HANDBACK.md` section 8.

**D19. RULED 2026-12-25, night: the memory tests (session H, batch H4) get the reviewer's fix and one last check after
a second rejection.** Asked by the main session in the question dialog; answer "Yes, fix and check (Recommended)".
Another rejection stops the batch. **Lesson:** the heap check made the same 4,096 allocator lengths in every round, so
a cache with the length as its key stopped growing after the first round and looked like no leak. A growth check needs
inputs that never repeat. **Law** 7, 12. **Gate:** `test/torture.mjs`, with the length-key mutant. **Evidence:**
`.handoff/h/parts/revD-round2-NOT-APPLIED.diff`, `.handoff/h/HANDBACK.md`.

**D20. RULED 2026-12-25, night: a test also checks the upper limit that an error text names (Q-H-1, option (a)).**
Asked by the main session in the question dialog; answer "Yes, add it (Recommended)". The reviewer's exact version goes
in (row E05), without a new review, because the reviewer wrote and tested it: 9 legal texts green, 4 wrong limits red.
No text has to name a limit; one that does has to name the right one. **Evidence:**
`.handoff/h/parts/E05-limit-NOT-APPLIED.diff`, `.handoff/h/HANDBACK.md` section 5.

**D21. RULED 2026-12-26, just after midnight: form f stays in 1.0.0 although it lost the A/B by the rule (Q-FA-2).**
Asked by the main session in the question dialog; answer "Keep it, accept the cost (Recommended)": "The approved engine
stands and all sessions go on. You accept up to about 3% on a bare alloc + free pair in return for never damaging live
blocks. The real engine is still timed later; the result is reported and comes to you only if it is worse than that."
**What the run said:** LOSS for f in one of five deciding cells (pair 1.026, interval 1.015 .. 1.029, mark 1.010; 0.6
ns on 24.3 ns); 0.939 in mix, 0.956 and 0.952 over 16 traces, 1.007 in ring. By the rule of Q-P-9 the result was
"documented only". **This is a new decision made after the numbers, not a pass.** The timed build carried a flag test
that the engine does not have; build Q (that test alone) lost 3.4% in pair, but f without it was never timed. The
question called the 16 traces "recorded or simulated"; none is a recording (sizes measured in some, order assumed in
all). Q-L-2 falls away. The maintainer gave the same answer in session E's own chat: "Keep f, document the cost" (their
first words there, "f, documented only", were asked back). In session T's chat they wrote "a, b" between those two
answers; T read it as "(a), and (b) if the later timing loses". The two explicit answers, the last one included, have
no such fallback, so there is none. **Binds:** session M times the finished engine and reports; no README sentence may
say that the protection costs nothing. **Q-P-8, REPORTED:** getters cost about 1.1 ns per read of all six numbers, at
most 0.4% elsewhere. **Law** 10. **Evidence:** `.handoff/research/tlsf/formsab/HANDBACK.md`, `out/verdict.jsonl`
(b4ee0fbd).

**D22. RULED 2026-12-26: the GPU follow-up (Q-V-1, Q-V-2, Q-V-5 to Q-V-7).** Asked by the main session in the question
dialog; every answer was the recommended one. (1) "Tested recipe": A20. (2) "All five" points go into the README of
1.0.0: on WebGPU wait until the new buffer is confirmed before copying and destroying the old one; after a lost device
the allocator and its handles stay usable, and every live block is uploaded again at its old offset; an odd number of
16-bit indices needs padding on WebGPU; the Adreno report; several allocators with one buffer each are pages. The
README draft's "throw the old handles away" is right only for a reader who builds a new instance, so it stays with that
condition, and the better way comes first. (3) "I test on a phone": the maintainer tests growing by `copyBufferSubData`
on an Android phone with an Adreno GPU, on a page still to be written; until it has run, the README names the report
and shows the way around it (upload again). Source: oxygen, `docs/bugfixes/adreno-arena-grow.md` at 3b14f71410, one
project, one phone, read by the main session, not reproduced. First runs, the same day: no loss on an Android phone
with ARM Mali-G52 (Chrome 159) and in Safari 27.2 on an Apple GPU, planted fault found in both; neither is an Adreno
(`.handoff/research/tlsf/adreno/`). Then an Adreno 710 lost data: C33, D23. (4) "Neither for now": `shrink` (A12) and
`reserve(offset, size)`, a range at a given place (pmndrs/bvh), are only noted. **Open, only for the recipe:** Q-V-3
and Q-V-4. **Law** 11.

**D23. RULED 2026-12-26, after C33: the README's WebGL2 example always uploads again when it grows (Q-V-5).** Asked in
the question dialog; answer "Always upload again (Recommended)": "The example keeps a reference to every block's data
and writes it into the new buffer. [...] The price: the caller keeps the data in memory and must not change it while
the block is live. One sentence says why there is no GPU copy, naming Adreno 710 (our run) and 830 (the outside
report)." Refused: keep the copy with a warning; no growing in the example. **Binds:** session D (README example, and
the fake `gl` in `test/docs.test.mjs` that runs it); the later recipe (A20), whose draft 075012e2 copies in WebGL2
`grow()`. WebGPU is not touched by this. **Law** 12.

**D24. RULED 2026-12-26: the order of the spare list stays as it is in 1.0.0 (Q-O-1).** An outside audit that the
maintainer pasted found no corruption; its three findings reproduce on 688cf094. Two are ruled behaviour (the walk of
`alloc`, Q-P-4; the misses of `allocAligned`, Q-P-4 and A16). The third: with 524,287 blocks, one block allocated and
freed again and again lowers `maxBlocks` after 1,023 rounds. The life of an entry was ruled (Q-P-1), the order of reuse
was not. Answer in chat: "change wait until after 1.0.0". **Binds:** the README says that the limit falls long before
the instance is worn out, and to leave blocks spare (session D); the later change is A22. **Law** 11, 12.

**D25. RULED 2026-12-26, evening: three points of the documents and the audit (Q-D-1, Q-D-2, Q-A-1).** Asked by the
main session in the question dialog; every answer was the recommended one. (1) Q-D-2: the README's first heading is "A
range allocator for memory you own", not the suite's "... the ecosystem was missing", because other range allocators
are on npm. (2) Q-A-1: the README and llms.txt warn against calling the instance through a wrapper that runs code when
a field is written; there code of the caller runs in the middle of a call. No test for re-entry in the engine. (3)
Q-D-1: `test/docs.test.mjs` gets a small stand-in WebGPU device that calls the example `growBuffer`, before 1.0.0, as a
commit of its own. **The audit itself (session A):** no fault found in 688cf094, by about 5.2 million checked calls, a
second attacker who saw only `Tlsf.js` and the typings, and the whole life of three instances. **Not shown there:**
browsers, Linux, x64, speed. **Law** 1, 12. **Evidence:** `.handoff/audit-a/HANDBACK.md`,
`.handoff/docs-d/HANDBACK.md`.

**D26. RULED 2026-12-27: the README names only the places where T01 passed (Q-M-3).** Asked by the main session; answer
"Yes, name those two": Linux and the maintainer's Mac. T01 (`bench/gate/witness.mjs`) was registered to pass if all
four hosted jobs pass. It got 2 PASS (Ubuntu, Node 24.24.0: 1.023, interval 1.013 .. 1.032; Node 26.8.2: 1.012, 0.991
.. 1.026) and 2 NO VERDICT (macOS, Node 24.24.0 and 26.8.2: the twin differed from itself; load1 was 87 and 108 when
the gate started). **So by its own rule T01 is NOT passed as a hosted gate**, and no text may say so. A quiet M4 Pro
gave PASS, 1.011 (1.001 .. 1.022), registered as a first look. The sentence in the README gives the largest median and
the three places. **Lesson:** a hosted macOS machine is overloaded in its first minutes; a gate that measures right
after the start has to wait for the load to fall, or it measures the start. **Law** 10. **Evidence:** GitHub run
52056491231, attempts 1 to 3; `.handoff/m/ab/logs/witness-local.txt`.

**D27. RULED 2026-12-27: form f stays in 1.0.0 at its measured cost; this replaces the limit of about 3% in D21 (Q-M-1,
Q-M-2).** The finished engine was timed twice. First run, default setting, 15 rounds: pair 1.028 (1.020 .. 1.034),
within D21, but the two builds are compiled differently (C35). The maintainer ruled "Time once more". Second run, V8
limit 330, 21 rounds: **1.069 (1.062 .. 1.104)**, 2.4 ns on 34.4 ns; all 21 rounds above 1.030, so by the registered
rule it went to the maintainer. First answer: "I believe keep the protection at the moment sounds the correct choice",
then their own research, which the main session checked (A23). To "Should I go ahead with 1.0.0 as it is and test the
shorter path afterwards, or test it first?" they answered "Yes, release first". **Binds:** the README names both runs
and says that the exact cost at the default setting is not known; no text may call the 15% on the traces a speed-up.
**Law** 4, 10. **Evidence:** `.handoff/m/HANDBACK.md`, `ab/out/verdict.jsonl`, `ab/out/verdict330.jsonl`.

**D28. RULED 2026-12-29: the shorter `alloc` path lands as 1.0.1 (A23, C38).** The maintainer on 2026-12-27: "The
shorter alloc path - definitely yes"; the plan was to land it only if a registered timing shows a gain. After the
review of the first timing rule (C39): "Pad the builds". Told of the 800 short node starts, by which a strict reading
of the plan would say INCONCLUSIVE, and asked whether REAL stands: "Stands", so no second run. On the test for a
worn-out range behind the list head (C40) and a branch of `_carveAligned` that `allocAligned` seems never to use: "Add
the rest, leave for now the unused branch". **Binds:** the README's paragraph on the cost names the run of 2026-12-29
and no longer the two of D27; its sentence on 32,768 blocks says that it was measured with 1.0.0 until the hosted run
of 1.0.1 has passed. **Law** 4, 10. **Evidence:** `.handoff/carve2/HANDBACK.md`.

---

## O. Open here, not covered by an F-id or R-id

**O1. In-band or out-of-band metadata? (RULED for 1.0.0 on 2026-12-25: outside, see D9.)** ROADMAP section 1's first
use case is GPU buffer suballocation. A GPUBuffer or WebGL buffer has no CPU bytes, so an allocator that keeps headers
in an `ArrayBuffer` needs a CPU buffer of the same size just to hold them. An out-of-band node table needs none,
removes B4, makes the owner tag unnecessary for that use, and makes generations (B8) cheap, at the price of a cap on
the block count. All four drafts are in-band and the question was never asked. It decides more than R-1 .. R-11 do, so
P0 asks it first. A precedent and its price: I14. **Evidence since (2026-12-25):** R2 built a node pool and all its
rungs pass (`.handoff/research/tlsf/nodepool/HANDBACK.md`; counts, synthetic, untimed). It costs fewer bytes than draft
4 only above a mean live block of about 1.9 to 3.2 KiB on a full heap and 1.1 to 1.6 KiB on a half full one. Its
strongest drawback: the block count becomes a second limit, safe only at 2 x live + 1 nodes. R1: a GPU buffer forces
"outside", shared-memory records force "inside shared memory". The reviews: opus outside; fable inside for a first
version; neon outside if GPU memory is in scope. In-band also carries B4, B11 and B12. **Ruled (D9, Q-U1):** 1.0.0 is
built from a length, with its metadata outside. Open only for a possible later byte version.

**O2. The contents of a fresh block are not documented.** `alloc` does not clear, so a block can show the previous
owner's bytes; over a SharedArrayBuffer that crosses workers. The 2004 paper does the same on purpose, but only for a
trusted environment (I12). Odin clears by default, with an opt-out (I17). Needs a README sentence, or an option. Shown
by a run (P2, `.handoff/evidence/2026-12-24-intake/probe.txt`): 56 of 64 old bytes were readable in the next block. All
three reviews confirm it (2026-12-25, triage M12), and add: even the first block on a new, zeroed buffer is not zero.
Bytes 0..7 are FF (the list links), and the last word can be a footer. **RULED for 1.0.0 (D10, Q-P-12 point 6):** a
README sentence; the class never touches the memory.

**O3. Who is the first consumer?** (A1.) The answer picks O1, R-1, R-4 and R-7. A lead from outside (found 2026-12-25):
thi-ng/umbrella issue #443 on GitHub, open since 2024-01, asks `@thi.ng/malloc` for alloc and free from several workers
in a multi-threaded game. It is one request, not a consumer, but it is the case R-7 now leaves out. R1's answer
(2026-12-25, by reading): nobody in the suite; outside it, GPU buffer suballocation is real, but the engines that need
it have their own code. Options: Q-C1. **RULED 2026-12-25 (D10, Q-P-12 point 5):** 1.0.0 ships without a named suite
user, and its README says so.

**O4. What does -1 promise?** B2's bound allows an exact sentence for `alloc`: "-1 means no free block is at least 1/32
larger than needed". The alternatives are an opt-in exhaustive retry on a cold path, or the round-up split (O5). A
similar sentence for `allocAligned` has to be worked out. A refusal can also say WHY: Linux's fragmentation index
(`mm/vmstat.c`) is 1 - (1 + free / needed) / freeBlocks, near 0 or below for "not enough memory" and near 1 for
"fragmented". It is defined only when no block fits; if one does fit, our -1 was false (B2). Cold path, idea only.
Exact sentences now exist for both methods (R3, no counterexample in 13,385,727 refusals,
`.handoff/research/tlsf/traces/HANDBACK.md`): `alloc`, "no free block is 1/32 or more larger than the request needs;
for n <= 500, none fits at all"; `allocAligned` with align > 8, "no free block is 1/32 or more larger than need + align
+ 8 bytes; a smaller aligned one may exist and be missed". Options: Q-R3-2, Q-R3-3. **RULED 2026-12-25 (D10, Q-P-4)**
for 1.0.0: `alloc` walks its own size class after the fast search failed, so -1 means that nothing fits. `allocAligned`
keeps its own, weaker sentence.

**O5. Exact split with a head probe, or the published round-up split?** (I9.) The exact split wastes nothing inside a
block but can miss a block that was just freed; the round-up split wastes up to about 3% and makes a repeated size
always reusable (for `alloc`; for aligned requests it makes the loss worse, B21). It is one rounding step in `alloc`,
so P0 can run both on the same traces. A repeated-size load (messages, meshes with few vertex counts) should separate
them. R3 ran both (2026-12-25, 40 seeds a trace, synthetic): the exact split fills 0.8 to 1.5 points more on six of
eight traces, ties on one, and loses 2.09 on nine sizes that differ by less than 3%. A caller can round sizes up alone,
but cannot undo a rounding inside. R3 and all three reviews recommend the exact split. **RULED 2026-12-25 (D10, Q-P-5;
A14):** the exact split.

---

## Not yet covered

- Findings F-1 .. F-25 that have no entry of their own stay in ROADMAP.md sections 8 to 10.2; this file holds only what
  they taught.
- Triage rows without an entry of their own: M20 and M21 (redundant guards, byte trims: cleanup, Q-T-5), M14 (public
  surface; ruled, Q-P-8), M31 (the hand-over of a payload between threads needs an ordering edge both ways; by the
  memory model, no witness), M24 and M34 (rejected). They are in `.handoff/triage/MERGE.md`, with section 7 for loose
  notes.
- neon's three leads outside the table: false sharing, a GC gate lane near its limit, engines other than V8.
- The night sessions N1..N23 are entered here only through their rulings (D9 .. D11, A10 .. A16). Their lessons are
  I18, A17, A18, B21 .. B25, C18 .. C28 and D13; what was left out and why:
  `.handoff/research/tlsf/ledger1/LEFT-OUT.md`.
- Inherited entries were read from their sources on 2026-12-24; later changes there are not tracked.
- A15, B23, B24, C26 and C27 rest at least partly on a run in Chrome 156; only C27 on another Node version or on x64
  (under Rosetta, no real x86). Nothing ran in Firefox or Safari.
