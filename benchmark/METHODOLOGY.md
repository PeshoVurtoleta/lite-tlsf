# How the counts are made

This folder counts. It does not time anything yet. The numbers are in `results/`, none are here:
- `COUNTS.md`: how full a range gets, how long it must be, what is copied, what the bookkeeping costs, what each one can
  do. It names the sha256 of the counts file it was made from; `results/*.json` can be made again and is not in git.
- `QUALIFY.md`: the safety check that every contestant passed first.
- `MISUSE.md`: what each one does when it is used wrongly.

## Who is in it

A table never mixes the two groups.

**Group R hands out ranges** and never touches the memory behind them. The unit is a parameter, the bookkeeping is
outside.
- `pool`: the released module, `../Tlsf.js`, class `RangeAllocator`. `maxBlocks` is the most blocks that any seed can
  hold.
- `halfFit`: the pool with one level of lists instead of two, nothing else changed. `HalfFit.mjs` makes it from
  `../Tlsf.js` by three edits. It is a control: it has to fill worse, see rule V2.
- `playcanvas`: the BlockAllocator of PlayCanvas, with its full pass.
- `playcanvasStep` is our loop, passes of 16 until the request fits. PlayCanvas itself makes at most one bounded pass
  per change and a full pass when a request does not fit. A block can move several times in this loop.
- `whole`: a freed range is reused whole, best fit, never split. A model of 3DTilesRendererJS' ExpandingBatchedMesh.
- `bump`: new blocks go to the end; space comes back only by packing. A model of three.js' BatchedMesh.
- `firstFit`: ours, one free list, walked from its head. It is a control, not a candidate.
- `draft4`: a frozen draft of our engine with its headers inside the range. A reference for counts, never timed.

`whole` and `bump` are written from reading the two projects. They are not their code and do not speak for them.

**Group B carves up one block of bytes.** The unit is 1 byte, everything is aligned to 8 bytes.
- `thingCompact`, `thingNoCompact`: @thi.ng/malloc with its option `compact` on and off.
- `memoryAllocator`: memory-allocator, kept to one buffer. When it wants a second one, that counts as a refusal. It has
  no alignment: the adapter rounds every size up to 8 bytes.
- `humanwhocodes`: @humanwhocodes/memory. The adapter adds padding to get 8 byte alignment.
- `firstFit`, `pool`, `halfFit`: the same three as in group R, in units of 8 bytes, which is their alignment.

Every contestant but `draft4` passed the oracle first (`Qualify.mjs`; `firstFit`, `pool` and `halfFit` with their own
units, not again in units of 8 bytes). `draft4` has only the runner's own checks: the oracle was run on it once, and no
script in this folder repeats that. A missing method makes a cell `n/a`; nothing is emulated.

The three searches that promise to find a fit whenever there is one (`firstFit`, `pool`, `halfFit`) also run on 65,536
units without aligned requests. Even there the lists of the pool are too short for one planted fault: when its second
look into its own size class stops one entry too early, the oracle says nothing about the pool. HalfFit is made from the
same file and has longer lists; it does miss fits then, and the script fails. That fault is not one of the five of rule
V1.

## Traces

A trace is a frozen list of requests, frees and resizes, 40 seeds each. `Traces.mjs` checks the sha256 of the packed
file, of the unpacked file and of the list in units before anybody sees it. Two labels: `sizes measured, order assumed`
and `synthetic`. No trace is a recording of a real program.

## Units and rounding

- Sizes are rounded up to the unit once, by the loader. All contestants of a table see the same numbers.
- Group R: 4 bytes, and one table with 32 bytes (one vertex; index blocks are rounded up to it too). Group B: 1 byte.
- In group B everybody then rounds inside, in his own way. That is his cost. `firstFit`, `pool` and `halfFit` work in
  units of 8 bytes; for `memoryAllocator` the adapter rounds. In group R only `draft4` rounds again: a 4 byte header in
  the range, every block up to 8 bytes, at least 16.
- In the aligned tables every fourth request must start at a multiple of 3, 6 or 12 units. `pool` and `halfFit` do that
  themselves, with `allocAligned`, and the units skipped in front stay free. The others cannot: the adapter asks for n +
  stride - 1 units and starts further on. The extra units are charged to the contestant.
- A resize is a new request, a copy, and a free of the old block. Nobody's own resize is used.

## What each count means

**B-3, fill.** The range has a fixed length. A replay stops at the first request that is not served.
- Fill = units asked for and live / length, at that moment. Headers, rounding and padding are not in it.
- Free = length - those units. A gap is a run of units that no live request needs. In group B, and for draft 4, the
  module's own least block for a request counts as needed.
- "Space was there": one gap would have held the refused request, with its alignment.
- "Search missed": the same, but with the blocks as the module itself reports them. `n/a` if it does not report them.
  For modules that do not merge free neighbours this also counts two free pieces side by side.
- In aligned tables also "search missed what the adapter asked for": a run of n + stride - 1 free units was there. If
  this is 0 and "search missed" is not, the padding is to blame and not the search. For `pool` and `halfFit` it can be
  above 0: their `allocAligned` may miss a range that is less than 1/32 longer than that, and says so in its
  documentation. For `halfFit` the lists are coarser, so it can miss more.
- `request` and `op` in the JSON count from 1. A resize is one op and one request.

**B-9, length.** The range grows when a request does not fit. Final length / peak live units. Peak live is taken after a
resize. During it both blocks are live, so on `grow` 1.00 cannot be reached.
- `tight`: from length 1, by exactly what is missing, at least 1.
- `step`: from a quarter of the fixed length, by what is missing or a quarter of the present length, whichever is more.
- `step+pack`: as `step`, but if the free units together would be enough, it packs first. A full pass for `playcanvas`,
  `whole` and `bump`. Our loop `playcanvasStep` goes on until the request fits or a pass moves nothing. `pool`,
  `halfFit` and `firstFit` cannot move blocks, so they are not in this mode.
- Missing = the request less the free tail. The free tail starts at the end of the last live block, or, for a module
  that does not merge, at the highest end it has handed out since its last pack.

**B-10, copies.** Same runs. Everything is divided by the units of all requests, resizes included.
- Copied by growth: once with only the live units, once with the whole old buffer. A program does one of the two.
- Moved by packing: from the module's own report of each move. The runner checks every report against its own books.
  Moved units are whole blocks with their spare room, "growth, live" counts only units asked for. This matters for
  `whole`.
- Copied by a resize: the smaller of the old and the new size.
- One buffer per object: no allocator. It comes from the trace alone. Both blocks of a resize are in the buffers live at
  once, not in the peak live units.

**B-4, bookkeeping**, at the first refusal, per live block. The columns are never added up, except for rule K3.
- Typed arrays: exact. "Safe" = made for the most blocks any seed can hold. "At the peak" = made for that seed's own
  peak, had nothing been refused. Modules that take no limit show the same number twice.
- JS objects: `heapUsed` after a forced collection, with the module and without it. Seed 1, five processes without a
  compiler, median, whole bytes. All five read the same because of these flags, so least and most show no spread. It
  includes free and pooled nodes, and for memory-allocator old range objects that its links still reach. The adapter's
  own few objects are in it too: with under 100 live blocks they weigh a lot. Two controls stand beside it: one object
  of 56 bytes per block, and nothing at all. If one is off by more than 2 bytes per block and by more than 4,096 bytes
  in all, the run fails.
- In the range: headers; and rounding and spare room, the part of a block that nobody asked for. "At least", where the
  module does not report sizes: a block can then be larger than counted. In group R the rounding up to the unit happens
  in the loader, is the same for everybody and is not in this column.
- CPU copy: bytes the module needs in ordinary memory if the range itself is on the GPU.

## The word "better"

At least 0.5 points AND at least 3 standard errors of the paired difference per seed (sd with n - 1, divided by the root
of the number of seeds). Otherwise it is a tie. "Worse" is the same rule the other way. Losses are printed like wins. No
verdict is given for `mesh` and `phase` (too few blocks), for `building` (seeds hardly separate anybody), and wherever a
seed ended without a refusal.

## What voids a result

| Rule | Void if |
|---|---|
| V1 | the oracle failed for that contestant and operation, or missed one of the five faults planted to test it: an overlap by one unit, a wrong alignment, a missing merge, an unreported move, a size one too small |
| V2 | HalfFit does not fill worse than the pool by 3 standard errors on that trace. Then no cell of that fill row gets a word, and nothing is claimed from it. The counts stay visible, marked VOID |
| V4 | two runs differ in one integer |
| V6 | the pool answers "too many live blocks" (-2). The run then fails |
| V7 | a sha256 or a version is not the one in the head of the counts. `Report.mjs` then writes nothing |
| V8 | a comparison uses anything after a contestant's first refusal |
| V10 | units, rounding or alignment differ inside a table without saying so |
| V11 | a prediction was written or changed after the run: that row is exploratory |

V3, V5, V9, V12 and V13 are about work per call and timing.

V2 is about the trace, not about a contestant: if a version with one level of lists fills as well as the one with two,
the trace does not show what the second level is good for.
In the aligned tables HalfFit also refuses more requests that would have fitted, because its lists are coarser (see
"search missed"). So there V2 judges the choice of the range and those refusals together.

## What the counts decide

Set before the first run of the pool:
- **K2, fill.** If PlayCanvas is "better" than the pool on two or more of the nine golden rows (group R, 4 bytes, no
  alignment), the README has to say that its search finds fits which ours misses.
- **K3, bookkeeping.** If the pool, made for the most blocks any seed can hold, costs more per live block than the
  objects of PlayCanvas, the README may not use memory as an argument. One trace is enough. The typed arrays are taken
  twice, as the mean of the 40 seeds and for seed 1 (the first of the list) alone; the objects are measured on seed 1.
  Dearer in either reading counts. This reading was fixed later: after the pool's fill and typed arrays in that table
  had been counted, and before its objects were.
- K1 is about speed and is not decided here.

`COUNTS.md` prints the outcome of V2, K2 and K3.

## How to run it again

    npm ci --ignore-scripts
    node MakeTraces.mjs --check
    node Qualify.mjs --out=results/QUALIFY.md
    node Misuse.mjs --out=results/MISUSE.md
    node Matrix.mjs --out=results/counts.json
    node Matrix.mjs --out=/tmp/again.json && cmp results/counts.json /tmp/again.json
    node Report.mjs

The first command installs the locked versions. `Matrix.mjs` starts one process per job, at most six at a time, and
exits 1 if a check inside any job fails. `--only=<regex>` runs a part; the file then says so in its head. The runner
also runs two contestants that are wrong on purpose and fails if it does not notice them. `Report.mjs` writes nothing if
a full run lacks a row, has one twice, or has one without its 40 seeds. The JS object column depends on the version of
Node.

## What is not here yet

The work per call; what is still free when the block table is full because it was made too small; all timing. The
AssemblyScript allocator, which needs a compiler. A resize in place: version 1.0.1 has none.

## What is not a claim

- A fill row marked VOID.
- Fill in a real program. The order of the requests is assumed in every trace.
- Fill of `mesh`, `phase` and `building`: they stand for the overhead only.
- `larson` and `phong` as fragmentation loads. `larson` checks the replay, `phong` shows the copies of resizes.
- `draft4` as the published module, or `whole` and `bump` as statements about the two projects.
- The columns of B-4 added up, except in rule K3, and the JS objects on any other version of Node.
