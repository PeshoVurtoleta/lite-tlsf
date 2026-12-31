# @zakkster/lite-tlsf -- roadmap (DRAFT STAGE)

> **Status (2026-12-15): a draft only. Nothing here is a package yet.**
> The current draft is `Tlsf.draft4.js`, checked by `draft4-check.mjs` (doors, overlap-oracle fuzz,
> source mutants, a zero-GC gate) and `draft4-race.mjs` (section 10.2). Drafts 1 to 3 are history;
> sections 3, 8, 9 and 10 describe the draft each one names. There is still no package.json, no
> node:test suite, no lite-leak / lite-gc-profiler torture harness and no timing measurement.
> It needs:
> - a research burst;
> - a real implementation through the pipeline (planner, coder + helper, reviewer, qa);
> - hardening;
> - measurement;
> - CI, including nightly runs, before any claim enters a README.
>
> Every property below is **NOMINAL** until a gate of this cycle proves it.
>
> **Priority (maintainer, 2026-11-10):** a new module, LOWEST priority in the suite. P0 does not
> start before the work ahead of it. Findings that P0 must take as input: sections 8, 9 and 10.
> Superseded in part on 2026-12-25: the maintainer started P0's research ahead of this order.
>
> **Ruled 2026-12-25:** what 1.0.0 is. Section 0 is binding; where a later section says something else, it describes
> the drafts.

---

## 0. What 1.0.0 is (RULED 2026-12-25)

One class, `RangeAllocator` in `Tlsf.js`. It hands out ranges of a length and never touches the memory. It is built from a
length, its metadata lives outside, and sizes are in the caller's units; bytes are one of them. Draft 4 stays in the repository as
research. Rulings with their sources: LEDGER.md D8 to D11. Full option texts: `.handoff/research/tlsf/proposal/PROPOSAL-tlsf.draft.md`
(sha256 c2674b69), section 2.

| Id | Ruled |
|---|---|
| Q-U1 | one class, built from a length, metadata outside; the README shows a WebAssembly region and a GPU buffer |
| Q-U2 | a byte version with metadata inside is not part of 1.0.0; if it ever ships, it manages a region |
| Q-P-1 | `alloc` returns an opaque handle above 0; a freed one is refused for ever; an instance wears out after at most about a billion frees |
| Q-P-2 | the caller gives `maxBlocks`, the most live blocks; it never rises; -2 at the limit |
| Q-P-3 | `grow(newLength)` only: it moves nothing and cannot be undone. No `compact` in the first release |
| Q-P-4 | `alloc` -1: nothing fits. `allocAligned` -1: no free range is 1/32 or more larger than size + align - 1 |
| Q-P-5 | exact split, 32 lists per power of two |
| Q-P-6 | `allocAligned(size, align)` with any whole number |
| Q-P-7 | no `resize` in the first release |
| Q-P-8 | six read-only numbers; no call counters, no `statsInto`; named exports only |
| Q-P-9 | every method computes first, then writes without a call |
| Q-P-10 | the name `RangeAllocator` |
| Q-P-11 | left out: moving, `resize`, a growing block table, shrinking, saving, more than one thread, clearing, copying or uploading, a number per block, adapters |
| Q-P-12 | 14 small points, among them: RangeError for a handle that is not live; lengths up to 2^30 - 1; `maxBlocks` up to 524,287; first version 1.0.0 |

**Only if a timing accepts it:** the form of Q-P-9 (else its fallbacks); not timed yet. The new aligned search of Q-P-4 WAS
timed on 2026-12-25 and missed its mark, so the prototype's search stays (LEDGER A16). Read-only fields (Q-P-8) are ruled without a
condition; their cost is still to be timed.
**Still needs the maintainer:** a last yes before 1.0.0 is published, a look at SOURCES.md before
the first public push, and the name of the demo's test reader.

---

## 1. Why this package

The suite's memory family covers only **fixed-size** slots:

| Package | Shape |
|---|---|
| lite-object-pool | one object type, free list |
| lite-arena | ECS slots, generational handles, fail-closed rollover |
| lite-lru `SlotStore` | key -> slot over preallocated columns |
| lite-ring-buffer, lite-history-buffer | FIFO / ring storage |

No package carves **variable-size** regions out of one buffer. Real workloads that need that:
- **WebGL / WebGPU buffer suballocation**: one big vertex/index (or GPUBuffer) store and many
  meshes of different sizes, each uploaded at its offset with `bufferSubData` / `writeBuffer`.
- **Audio sample storage**, and string/byte payloads kept off the JS heap.

Ruled 2026-12-25 (Q-P-12 point 5, Q-N22-1, Q-N22-2): no package of the suite needs this today, and the README
says so. Records in a SharedArrayBuffer, glyphs and bitmaps are dropped as reasons. The README shows no
chart and names neither lite-gl nor lite-charts-gl.

**TLSF** (Two-Level Segregated Fit) is the standard answer when the worst case matters:
- `alloc` and `free` are **O(1)**, with a bounded instruction count;
- there is no loop over blocks, only two bitmap scans;
- fragmentation is low in practice.

Its core is `Math.clz32` and `x & -x` on bitmaps, which is the suite's own bit toolbox
(FastBit32, Learning/Bitwise.md).

## 2. Sources

- Dmitry Soshnikov, *Writing a Memory Allocator* (2019): the lab this roadmap starts from.
  It covers the block header, alignment, bump vs free-list allocation, first/next/best fit,
  splitting, coalescing, explicit and segregated free lists, and packing flags into the size
  word's low bits.
  https://dmitrysoshnikov.com/compilers/writing-a-memory-allocator/
- M. Masmano, I. Ripoll, A. Crespo, J. Real, *TLSF: a New Dynamic Memory Allocator for
  Real-Time Systems*, ECRTS 2004: the algorithm.
- Read in the research burst:
  - the later TLSF papers by the same group (fragmentation results, TLSF 2.0);
  - M. Conte's public-domain/BSD C implementation, the reference most engines copy;
  - Wilson, Johnstone, Neely, Boles, *Dynamic Storage Allocation: A Survey and Critical
    Review* (1995), for fragmentation vocabulary and workloads.

## 3. What the draft has (and how far it is checked)

`Tlsf.draft.js`, 242 lines:
- One `ArrayBuffer`, one `Int32Array` view, and zero JS objects per block.
- 8-byte header: size|FREE in word 0, previous physical block in word 1. The free-list links
  overlap the payload while a block is free.
- First level = `floor(log2 size)`; second level = 16 sub-lists (`SL_BITS = 4`). Sizes under
  128 B map linearly.
- `alloc` rounds the request up to the next list boundary, finds a list with two bitmap
  scans, and splits off the tail when it can hold a minimum block. It returns `-1` when
  nothing fits.
- `free` uses boundary tags to merge with both physical neighbours in O(1), and throws on a
  double free.
- `_walk()` is a debug check of every structural invariant.

`draft-check.mjs` is the only check, run 2026-11-10 on Node 26.8.2:
- 200,000 rounds of random mixed-size alloc/free per seed, 4 seeds, all ok.
- An **independent overlap oracle** stamps each payload and verifies the stamp on free.
- `_walk()` runs every 1,024 rounds.
- Free-all merges back to **one block spanning the heap**.
- Exhaustion returns `-1`. (But `-1` is also returned while a fitting block exists: section 8, F-1.)
- **Teeth:** 7 hand mutants, all killed, each for the right reason:
  - no round-up: usableSize < n;
  - skipped prevPhys update on split: overlap;
  - no merge with the next block: adjacent free blocks;
  - no merge with the previous block: adjacent free blocks;
  - stale flBitmap: bitmap mismatch;
  - split threshold 8: overlap;
  - no double-free check: not detected.

That is all. Nothing about speed, allocation or fragmentation has been measured.

## 4. Questions of the research burst (ALL RULED 2026-12-25; answers below the table)

| Id | Question | Options (draft position first) |
|---|---|---|
| R-1 | What does `alloc` return? | raw byte offset (draft) / generational handle (offset + gen, like lite-arena) / both |
| R-2 | How does the heap grow? | fixed size, fail closed (draft) / resizable `ArrayBuffer` (`maxByteLength` + `resize()`) / a chain of pools |
| R-3 | How many second-level lists? | `SL_BITS = 4` (draft) / 5 (less internal fragmentation, bigger bitmaps). Measure, don't guess. **The stated rationale is wrong; see section 8, F-2.** |
| R-4 | Alignment? | fixed 8 (draft) / per-call `alloc(n, align)` (WebGPU wants 256-byte uniform offsets, 4-byte vertex) |
| R-5 | Header cost? | 8 B, prevPhys always stored (draft) / classic TLSF: prevPhys only in a free block's footer, plus a PREV_FREE bit (saves 4 B per used block) |
| R-6 | Freeing an offset alloc never returned | **undetected in the draft (fail OPEN): a release blocker.** Options: 1 bit per 8 B "block starts here" map / magic word / generational handle (R-1) |
| R-7 | Concurrency with SharedArrayBuffer | one allocator per worker / an Atomics lock word / out of scope for v1 |
| R-8 | `realloc` | none (draft) / grow in place into a free next block, else move |
| R-9 | Stats without allocation | `statsInto(out: Int32Array)`: freeBytes, largestFree, block count |
| R-10 | Size limits | draft caps the heap at 2^30 (sizes stay positive int32). Spot-checked heaps of 16, 128, 136, 2^20 and 2^30 bytes: construct, `alloc(8)`, `free`, `_walk()` all ok, and `alloc(2^30 - 8)` takes the whole 2^30 heap. Still to decide: whether 2^31+ (Float64 headers) is ever needed |
| R-11 | Name and file | package `@zakkster/lite-tlsf`, main file `Tlsf.js`. The draft is deliberately `Tlsf.draft.js`, so no tool mistakes it for the main file |

The column "draft position" is history. Answers for 1.0.0:

| Id | Answer | Ruling |
|---|---|---|
| R-1 | an opaque handle; the place comes from `offsetOf(handle)` | Q-P-1 |
| R-2 | `grow(newLength)`, called by the caller only; the class holds no buffer | Q-P-3 |
| R-3 | 32 lists per power of two, exact split | Q-P-5 |
| R-4 | per call, any whole number of units | Q-P-6 |
| R-5 | no header: the metadata is outside, 48 B per block of `maxBlocks` | Q-U1, Q-P-2 |
| R-6 | the generation in the handle; a freed handle is refused for ever. A handle of another instance can be accepted | Q-P-1, Q-P-12 point 6 |
| R-7 | one thread per instance | Q-P-11 |
| R-8 | none: the caller allocates, copies and frees | Q-P-7 |
| R-9 | six read-only numbers, no `statsInto` | Q-P-8 |
| R-10 | up to 2^30 - 1 units | Q-P-12 point 3 |
| R-11 | package `@zakkster/lite-tlsf`, main file `Tlsf.js`, class `RangeAllocator` | Q-P-10 |

LEDGER's O1 to O5 are ruled too: metadata outside (Q-U1), fresh contents (Q-P-12 point 6), no named suite user (point 5), what -1
promises (Q-P-4), exact split (Q-P-5). F-15 is Q-P-12 point 2.

## 5. Verification plan (by tier, per ~/.claude/CLAUDE.md)

**Added or changed by rulings, 2026-12-25.** Rows and mutants: `.handoff/research/tlsf/pooltests/PLAN-tests.md`.
- The claim is "zero heap allocation per call once optimized; unoptimized calls can create short-lived heap numbers" (Q-E1).
  A d8 GC lane belongs to the release checks (Q-E2). Node >= 22 (Q-E3).
- The closed search of all states runs in `npm test` up to 7 units, with planted faults that must fail, and in `npm run verify` up to 10
  (Q-CL1, Q-PC3). The README names only the 7 (Q-CL2). After an engine change the larger search runs again (Q-CL3).
- The missing tests of the reviews are rows of the package's own tests, each with its mutant; `draft4-check.mjs` stays as it is
  (Q-T-4). The mutants run in `npm test` (Q-N21-3).
- No test pins which block is picked (Q-N8-1). A bad argument is a RangeError before anything changes (Q-N8-2, Q-N21-1).
- A cut call: a gate on the bytecode and a lane at the stack limit (Q-P-9). The A/B against the prototype has an A/A twin.
- Golden traces: phase-6M, mesh-32M, msg, repeat-prim, repeat-near, grow, khronos-real, tiles-dingo, nodeperf; half-fit is the control
  that must fail (Q-P-12 point 7, Q-N2-3, Q-N2-4).
- No document says "O(1)" of a refusal or of `allocAligned`; the walk of `alloc` in its own class is the one named
  exception of the "no loop" gate (Q-P-4; the second one fell away with the new aligned search).
- After a `free`, or after a `grow` whose free range at the end can hold the request, the same request made next does not return
  -1. This holds for `alloc` only, with one deterministic test. `allocAligned` does not get the promise: its new search is not in
  (Q-P-4, Q-N19-3, LEDGER A16).
- `statsInto`, double claims and `draft4-race.mjs` have no object in 1.0.0: it has no `statsInto` and no owner mark.

**DETERMINISTIC, in `npm test` on every run:**
- the overlap-oracle fuzz (draft-check promoted to node:test, fixed seeds plus a replayable
  failing seed);
- `_walk()` invariants;
- door tests for every `RangeError`, double free and R-6;
- exhaustion returns `-1`;
- free-all gives back one block;
- **zero allocation on `alloc`/`free`**, measured with
  `LiteUtils/alloc-per-op.mjs --max <floor margin>` (lanes: alloc+free pairs of mixed sizes;
  a must-fail control lane that allocates a JS object per op);
- the torture harness (lite-leak + lite-gc-profiler, `maxMajor: 0`).

**STATISTICAL, once per release on hosted CI:**
- an O(1) witness: ns per alloc/free stays flat as heap size grows (2^16 to 2^28) and as
  fragmentation grows;
- interleaved A/B, K rounds, a stated statistic;
- a must-fail SLOW control: a first-fit linear-scan allocator (the article's starting point),
  which must show the slope.

**Also STATISTICAL, once per release (F-20):** `draft4-race.mjs`, the contended ownership-claim witness. It
needs a multi-core host; the hosted workflow is not chosen yet, so until P4 its runs are local and PRELIMINARY.

**REPORTED, docs only, with provenance:**
- TLSF vs first-fit / best-fit;
- TLSF vs plain JS objects with GC;
- fragmentation under recorded workloads (mesh churn, message churn).

## 6. CI (planned, not created)

- **On every push and PR:** `npm test` on a matrix of node 22 / 24 / 26 x ubuntu / macos.
- **Nightly (cron):** the deterministic fuzz with a FRESH random seed per run. The seed is
  printed and saved as an artifact, so any failure replays locally
  (`TLSF_SEED=<n> node --test`). Also a long soak (10^8 ops) with `_walk()` sampling.
- **Per release:** the statistical lane on the hosted runner. Local runs stay PRELIMINARY
  unless QUIET.

Sketch (to be written as `.github/workflows/nightly.yml` in phase P4):

```yaml
on:
  schedule: [{ cron: '17 3 * * *' }]
  workflow_dispatch: {}
jobs:
  fuzz:
    strategy: { matrix: { node: [22, 24, 26], os: [ubuntu-latest, macos-latest] } }
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: ${{ matrix.node }} }
      - run: echo "TLSF_SEED=$RANDOM$RANDOM" >> "$GITHUB_ENV"
      - run: node --test test/fuzz.test.mjs
      - if: failure()
        run: echo "replay with TLSF_SEED=$TLSF_SEED"
```

## 7. Phases

| Phase | Unit | Output |
|---|---|---|
| P0 | research burst (ORCHESTRATOR "Research bursts") | DONE and RULED 2026-12-25 (section 0). There is no draft 5 (Q-T-1) |
| P1 | planner | SPEC / TASKS / ASSERTIONS from the ruled PROPOSAL. The 8 FIX rows of the triage are requirements as far as they still have an object (Q-T-1). Cleanup and speed claims need evidence here (Q-T-5). Benchmark session 1 runs before this plan is written (Q-N23-2) |
| P2 | coder + helper, then reviewer, then qa | `Tlsf.js`, `.d.ts`, node:test suites from the ASSERTIONS, torture harness |
| P3 | measurement | B/op lanes (alloc-per-op), O(1) witness, fragmentation report; numbers enter docs only from this cycle's logs |
| P4 | CI | push matrix + nightly fuzz/soak workflow |
| P5 | release 1.0.0 (Q-P-12 point 10) | README, llms.txt, CHANGELOG, LICENSE; version in three places |

Draft 4 stays in the repository as research (Q-U1). The other draft files are deleted or folded into P2 output. None of them
ships. `@zakkster/lite-utils` is a devDependency at an exact version; `dependencies` stays empty.

### 7.1 After 1.0.1 (ruled 2026-12-31)

| Item | State |
|---|---|
| The six fields of a block side by side in one table, 24 bytes per entry | NEXT, as a patch version. The API and the memory for the tables stay as they are |
| The same with 32 bytes per entry | OPTION, not planned. A third more memory for the block table |

Both were built outside the engine and timed once: Apple M4 Pro, Node 26.8.2, 2026-12-31, 15 rounds, quiet host. Time of an
`alloc` plus a `free` against 1.0.1 (median, 24 / 32 bytes): 0.821 / 0.809 with 65,536 live blocks in shuffled order,
0.830 / 0.797 with 16,384, 0.954 / 0.925 with 1,000; the newest block freed first, 0.934 / 0.887 with 65,536 and
0.912 / 0.887 with 1,000. REPORTED: one machine, one version of Node. Reopen the option if table memory does not matter to
a user and the last few percent do.

## 8. Reading-list findings (2026-11-10) -- input for P0

Source: `../LiteUtils/.handoff/research/reading-2026-11-10/D-method-alloc.md` (lane D, Part 1 M5 and
Part 2 A1-A9). One research agent, untimed probes on a sed copy of `Tlsf.draft.js` (SL_BITS 4 and 5),
node v26.8.2, single runs, **no cross-check yet**. Nothing here is ruled; P0 re-proves each item and
turns the open ones into Q-ids.

| id | finding | rating | lands in |
|---|---|---|---|
| F-1 | **False exhaustion: `alloc` returns -1 while a fitting block exists.** The good-fit search rounds the request up (`Tlsf.draft.js:92-94`, as Conte's TLSF does), so a big-enough block in the request's OWN list is skipped. Probed: on a fresh heap whose size is not a list boundary, `alloc(heap - 8)` returns -1 while largestFree == heap (heaps 1000, 4104, 2^20+8; SL_BITS 4 and 5). Ramp-with-churn on a 4 MiB heap, 400 seeds: 25 first failures were false; in all 25 the head of the unrounded list fitted. R-10's "alloc(2^30-8) takes the whole heap" holds only because 2^30 is a list boundary. | SIGNIFICANT (fail-closed truth: -1 must mean "nothing fits") | P0 Q-id; P2 door test |
| F-2 | **R-3's rationale is wrong.** The draft splits the found block to the exact size (`Tlsf.draft.js:153-161`), so SL_BITS does not change internal waste (< MIN_BLOCK either way). It changes how far the good-fit search overshoots (external fragmentation) and the F-1 miss window. In JS `slBitmap` is one Int32 per row either way, so 5 fills the word 4 half-uses; the cost is `heads` doubling (25 x 32 x 4 B = 3.2 KB at 2^30). Conte ships 5. Probe (synthetic): utilization at first failure 0.9617 (4) vs 0.9646 (5); false exhaustion 4/40 vs 3/40 seeds. | SIGNIFICANT (settles R-3) | R-3 |
| F-3 | **Fragmentation method (Wilson 1995).** Random independent traces (draft-check.mjs, the probe above) misjudge fragmentation; real programs show ramps, peaks and plateaus. Use RECORDED traces plus synthetic ramp / peak / plateau phases and ONE metric: live-requested / heap at the first -1 ("utilization at first failure"), plus the F-1 count. These are a deterministic function of (trace, allocator): golden rows in the DETERMINISTIC tier, not REPORTED. | SIGNIFICANT | section 5, P3 |
| F-4 | **Prove O(1) by structure, not timing.** An op is ~20-50 ns and the macOS clock tick ~40 ns+, so per-op tails can't be measured, and a slope of means hides a rare long path. alloc, free, `_findList`, `_insert`, `_remove` have no loop or recursion (`Tlsf.draft.js:80-197`): gate "no `JumpLoop` in their `--print-bytecode`", or a test build counting H[] touches per op (max <= a constant over a 10^6-op fuzz). The timing witness stays as confirmation. | SIGNIFICANT | section 5 |
| F-5 | **mimalloc thread-free list as an R-7 option.** One allocator per worker (owner); a remote free pushes the offset onto the owner's remote-free head with one `Atomics.compareExchange`; the owner drains it with `Atomics.exchange(head, NIL)` at its next alloc (ABA-free: only the owner pops). Sits between "per-worker only" and "a global Atomics lock". | SIGNIFICANT (option set) | R-7 |
| F-6 | **Raw offsets forbid compaction forever** (Immix comparison). With R-1 = raw offset, live blocks can never move; generational handles keep a bounded `compact(budget, onMove)` possible (re-upload after move). | MINOR | R-1 option text |
| F-7 | Classic header (prevPhys in the free block's footer + PREV_FREE bit) = R-5; Bonwick slab front end for tiny sizes = v2 (lite-object-pool covers fixed sizes); free-list order (address vs LIFO / FIFO) measured only inside F-3's traces. | MINOR | R-5 / later |

Proposed gates, each must fail on the draft:
- F-1: a fresh 1000-byte heap's `alloc(992)` returns 8, not -1. The fix proposed by lane D: on a
  search miss, one O(1) probe of the head block of `mapInsert(size)`'s (unrounded) list, used if it
  fits; constant extra work, still O(1). The remaining "fits but not at the head" case is documented.
  The mutant without the fallback must fail the row.
- F-3: the golden row fails on the mutants "SL_BITS 3" and "insert at tail instead of head".
- F-4: the mutant "first-fit scan inside the list" fails the JumpLoop row.
- F-5: a multi-worker torture with cross-worker frees under the stamp oracle; free-all still merges
  to one block; must-fail control = a plain-store push (loses frees, block-count mismatch).

**Caveat on section 5's B/op lane.** `alloc-per-op.mjs` gates on STEADY = the minimum of its windows,
which is fail-OPEN on periodic allocation (lane C, `C-layout.md` section 3: a raw Map churn with a
true 45 B/op passed `--max 10` in 3 of 3 runs at `--n 100000`). Until that tool gates on the mean
over whole periods (LiteUtils post-1.0 alloc probe), a PASS from it is not proof of zero allocation.

## 9. Knuth Vol. 1 findings (2026-12-14) -- input for P0

Source: Knuth, The Art of Computer Programming, Volume 1 (Fundamental Algorithms), 3rd edition, 1997, section 2.5
"Dynamic Storage Allocation" (pages 435-456, answers pages 607-617), read by the maintainer's Learning session. Nothing
here is ruled or reviewed. Background and worked examples: `../../Learning/DynamicMemory.md`.

| id | finding | rating | lands in |
|---|---|---|---|
| F-8 | **No allocator that cannot move blocks can guarantee success while enough bytes are free.** With sizes 1 and 2 and at most n words in use, floor((3n - 1) / 2) words are needed (exercises 36-38, J. M. Robson); a brute-force game search agreed for n = 1 .. 8. With sizes 1, 2, 4 .. 2^r the best possible guarantee needs about 1 + r/2 times the memory (answer 40). So README / llms.txt must never promise that `alloc` succeeds when `freeBytes >= n`, and "fragmentation is low" (section 1) is a claim about workloads, not a bound. This is separate from F-1: there a fitting block EXISTS and is missed. It strengthens F-6: only movable blocks (handles) escape the limit. | SIGNIFICANT (doc truth) | README contract; R-1 / F-6 |
| F-9 | **Sizing advice: keep the largest block under about 1/10 of the heap** (page 446, from Knuth's simulations). Draft probe below: utilization at the first -1 falls from 94.5% to 76.6% as the largest request grows. The drop is gradual, with no cliff at 1/10, so give it as a rule of thumb. | MINOR (docs) | README sizing note; P3 |

F-9 probe (2026-12-14, node v26.8.2, untimed, 1 run of 300 seeds per row, SL_BITS 4, 1 MiB heap): sizes uniform in
[1, max], 40% random frees, stop at the first -1, live requested bytes / heap. F-1's false exhaustion is included and was
not counted separately.

| max request / heap | 1/1000 | 1/100 | 1/20 | 1/10 | 1/4 | 1/2 |
|---|---|---|---|---|---|---|
| utilization at first -1 | 94.5% | 93.0% | 88.2% | 85.3% | 81.1% | 76.6% |

**Caveat.** This is a random independent trace, the kind F-3 warns about. Use it to choose P3's size sweep, not as a
fragmentation result.

## 10. Review of `Tlsf.draft2.js` (2026-12-15) -- input for P0

Source: a review by the maintainer's Learning session, with probes (node v26.8.2, quiet host, untimed). Nothing here is
ruled. `draft2-check.mjs` passed (4 seeds, 225,236 fuzz ops). Confirmed: the bytecode note (a module `const` costs a
context-slot load + hole check and loses `BitwiseAndSmi`); TurboFan inlining peaked at 798/920 B in a steady alloc/free
loop with no callee refused; 0 GCs over 4 x 10^6 alloc/free ops, also with the counters past 2^31; the 2^30 heap takes
`alloc(1073741812)` and `allocAligned(16, 2^29)`. `Tlsf.draft3.js` is the proposed fix for F-10 .. F-14; F-15 awaits
a ruling.

| id | finding | rating | lands in |
|---|---|---|---|
| F-10 | **Two allocators on one buffer hand out the same memory.** The constructor formats the buffer, and heads / bitmaps live in JS arrays outside it. Probe: `t1 = new TlsfDraft2(sab); a = t1.alloc(100); t2 = new TlsfDraft2(sab); t2.alloc(100) === a` (both 8), and `t1._walk()` throws. SharedArrayBuffer is accepted while R-7 is open. | SIGNIFICANT (fail-closed) | R-7; constructor contract |
| F-11 | **R-6 is narrower than its sentence.** "User writes to `this.buffer` cannot forge or corrupt live state" (draft2 lines 39-40) is false for headers: a 4-byte write just past `usableSize(a)` is exactly the next block's header word. Probe: forge `b`'s size to 64, `free(b)` does not throw, then `alloc(40)` overlaps the live `c`. The bitmap guards the OFFSETS passed in, not in-band headers (true of every in-band TLSF). | SIGNIFICANT (doc truth) | README contract; debug canary = later |
| F-12 | **The zero-GC claim is ungated.** `draft2-check.mjs` has no GC lane; the 0-GC result above is a one-off probe. | SIGNIFICANT (verification tier) | section 5 torture gate |
| F-13 | **`statsInto` rejects a cross-realm typed array** (`instanceof`), while the constructor brand-checks buffers across realms. | MINOR | door tests |
| F-14 | Small items: `realloc` is O(1) in metadata but its move path copies the payload (line 5 says O(1)); the check's header names an F-9 probe that does not exist; "F-8 Robson witness" is a plain fragmentation example, not Robson's construction; `allocAligned(0, 4)` reports "alloc size"; 9 lines over 120 columns; hot-path literals (`1073741812`, `536870912`) are copied by hand with no test tying them to the named caps. | MINOR | draft3 |
| F-15 | **Open for P0: query contract.** `usableSize` throws on a bad or stale offset; the suite law says a query returns NaN on a bad value and throws only on a wrong container type. Throwing is arguably right for an allocator (fail closed on a stale handle); it needs a ruling either way. | OPEN (ruling) | P0 Q-id |

**Draft 3 limits (reviewer, 2026-12-15).** F-10's fix uses ONE shared tag, so `release()` cannot tell owners apart:
after the documented recovery (zero word 0 while the old instance still exists), a stale `release()` clears the new
owner's tag and a third allocator can then claim the buffer (reproduced). A per-instance stamp needs more than word 0:
a P0 layout question. The claim's atomicity rests on one `Atomics.compareExchange`; `draft3-check.mjs` only
smoke-tests it (worker start-up serializes the claims there), and the contended witness is `draft3-race.mjs` (F-20).
The tag travels with the bytes: a buffer transferred or `slice`d while owned is refused until bytes 0..3 are zeroed
(fail closed; the error says so).

### 10.1 Second review of draft 3 (2026-12-15)

Source: an outside review pasted by the maintainer, checked claim by claim against the code and with probes (node
v26.8.2, host PRELIMINARY, untimed, one run each). `Tlsf.draft3.js` changed in COMMENTS only; the fixes are in
`draft3-check.mjs` and the new `draft3-race.mjs`.

| id | finding | rating | state |
|---|---|---|---|
| F-16 | **`STAT_ALLOC_COUNT` / `STAT_FREE_COUNT` move on one `realloc` path only.** A move to a fresh block adds 1 to each; a slide into the free previous neighbor, or staying in place, adds 0. Conservation holds either way. | MINOR (contract) | draft 3 documents "counts blocks, not calls" and section 4l pins every `realloc` exit; P0 may rule otherwise or add a moves counter |
| F-17 | **`release()` keeps `this.buffer`**, so a released instance still retains the whole heap. Kept on purpose: for a heap built from a byte size it is the only handle on the memory. | MINOR (contract) | documented; open for P0 |
| F-18 | **The GC gate had blind spots.** In its window `allocAligned`'s fallback ran 0 times and the neighbor slide 4,830 times, and `statsInto` saw only a `Float64Array`: a mutant allocating on any one of those paths showed 0 GCs. Review rounds 1 and 2 found the same for `realloc`'s in-place and failure exits, `allocAligned`'s failure and align <= 8 exits, and three failure returns inside the searches. | SIGNIFICANT (gate teeth) | fixed: side heaps force those paths every step, with a result check; where two exits both return -1, the exit's own must-fail mutant proves it ran. The real module shows 0 GCs |
| F-19 | **Section 7's mutants tested hand-written subclasses**, not whether sections 1 .. 5 would catch the bug in the source. | SIGNIFICANT (gate teeth) | fixed: 10 source mutants run through the same sections; each names the sections that must catch it |
| F-20 | **The contended claim race can be witnessed.** Four pooled workers behind a shared start gate: the load-then-store control lets two or more workers win in some rounds, the real claim never does. | SIGNIFICANT (verification) | `draft3-race.mjs`, STATISTICAL tier, once per release; a control that does not collide = INCONCLUSIVE, exit 2 |
| F-21 | **Open for P0 / P1.** The live bitmap is 1/64 of the heap (16 MiB for 1 GiB), allocated up front whatever the block count: weigh against handle tables in R-6. `H`, `u8`, `heads`, `slBitmap`, `liveBitmap`, `flBitmap` are public fields: decide which stay public. | OPEN (ruling) | P0 (R-6), P1 (API) |

Also fixed: an early throw in `draft3-check.mjs` left its temp directory behind, and a section 9 .. 11 mutant that did
not load, or that crashed with an error of its own, was counted as killed. Checked and not a problem: the counters
leave the Smi range at 2^31 on node (measured on v26.8.2), not at 2^30 as the review said (2^30 is the 31-bit-Smi
limit in Chrome), and section 10 already showed 0 GCs past 2^31.

### 10.2 Draft 4 (2026-12-15)

Source: the maintainer's own audit of draft 3, then a read and runs by the maintainer's Learning session (node
v26.8.2). The allocator changed only at word 0 (F-22), plus comments and the class name; the rest is in the check and
race scripts. F-11, F-15, F-16, F-17, F-21 and the shared-tag limit (section 10) are unchanged and still open for P0.

| id | finding | rating | state |
|---|---|---|---|
| F-22 | **`reset()` wrote and `_walk()` read word 0 with plain accesses** while a constructor in another worker may touch the same word with Atomics. On a SharedArrayBuffer that is a data race (ECMA-262 29.9). | MINOR (memory model) | fixed: every word-0 access uses Atomics; a source check in section 9 and two mutants (`reset-plain-store`, `walk-plain-load`) pin it |
| F-23 | **The GC gate could miss objects that V8 pretenures**: they go to old space and cause no scavenge. Probe: without `--no-allocation-site-pretenuring` the new `pretenured-allocates` mutant shows 0 GCs; with it, 27. | SIGNIFICANT (gate teeth) | fixed: the flag is pinned and asserted in the child process; the mutant is the control |
| F-24 | **The GC gate fed `statsInto` same-realm arrays only.** | MINOR (gate coverage) | fixed: the window cycles same-realm and cross-realm Float64Array / Int32Array; two must-fail mutants (`statsInto-xrealm-*`) show 0 GCs if the cross-realm arrays are taken out |
| F-25 | **`draft3-race.mjs` blocked its main thread while it waited for the start gate**, so a worker that died early was noticed only at the 20 s deadline. | MINOR (test harness) | fixed: the wait yields and aborts on the first worker error; fewer than 20 rounds is refused up front |

Runs on draft 4 (node v26.8.2, untimed, one run each, host PRELIMINARY): `draft4-check.mjs` ok on the 4 default seeds
(1,088 checks) and on seed 777 (923 checks); the real module shows 0 GCs and all 28 GC mutants show more than 0; the
fuzz totals equal draft 3's. `draft4-race.mjs` ok: 0 of 3000 real rounds without exactly one winner, against 236
control rounds with two or more (run before the last header-comment edit; the code is the same). Not run: Linux,
hosted CI, hosts with few cores.
