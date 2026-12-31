# How it is counted and timed

Most of this folder counts. Counts are the same on every run. The clock has its own part, see "The clock". The results
are in `results/`, none are here:
- `COUNTS.md`: how full a range gets, how long it must be, what is copied, what the bookkeeping costs, what each one can
  do. It names the sha256 of the counts file it was made from; `results/*.json` can be made again and is not in git.
- `QUALIFY.md`: the safety check that every contestant passed first.
- `MISUSE.md`: what each one does when it is used wrongly.
- `WORK.md`: how much one call looks at, and how many heap bytes a pair of calls makes.
- `TIMING.md`: speed on one machine. The file is there only if the timed run is whole.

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
- `bestFit`: ours, a true best fit. It keeps the free ranges sorted by address and takes the smallest one that is large
  enough. Of several equally small ones it takes the one with the lowest address. The block gets the low end and the
  rest stays free. A freed block joins the free ranges on both sides. The idea is that of gfx-rs/range-alloc; the code
  is not. It is a foil that shows how full a best fit gets, and no recommended allocator: `alloc` looks at the free
  ranges one by one, so its work grows with their number. That work is counted, and `bestFit` is never timed: a time of
  our JavaScript would be read as a time of somebody else's Rust.
- `draft4`: a frozen draft of our engine with its headers inside the range. A reference for counts, never timed.

`whole` and `bump` are written from reading the two projects. They are not their code and do not speak for them.

**Group B carves up one block of bytes.** The unit is 1 byte, everything is aligned to 8 bytes.
- `thingCompact`, `thingNoCompact`: @thi.ng/malloc with its option `compact` on and off.
- `memoryAllocator`: memory-allocator, kept to one buffer. When it wants a second one, that counts as a refusal. It has
  no alignment: the adapter rounds every size up to 8 bytes.
- `humanwhocodes`: @humanwhocodes/memory. The adapter adds padding to get 8 byte alignment.
- `firstFit`, `bestFit`, `pool`, `halfFit`: the same four as in group R, in units of 8 bytes, which is their alignment.

Every contestant but `draft4` passed the oracle first (`Qualify.mjs`; `firstFit`, `bestFit`, `pool` and `halfFit` with
their own units, not again in units of 8 bytes). `draft4` has only the runner's own checks: the oracle was run on it
once, and no script in this folder repeats that. A missing method makes a cell `n/a`; nothing is emulated.

The four searches that promise to find a fit whenever there is one (`firstFit`, `bestFit`, `pool`, `halfFit`) also run
on 65,536 units without aligned requests. Even there the lists of the pool are too short for one planted fault: when
its second look into its own size class stops one entry too early, the oracle says nothing about the pool. HalfFit is
made from the same file and has longer lists; it does miss fits then, and the script fails. That fault is not one of the
five of rule V1.

The oracle does not know which range a contestant should have picked. It says nothing if `bestFit` takes the first range
that fits, or the highest of several equal ones. That was checked once, against second programs that place every request
of the traces on their own; no script in this folder repeats it.

## Traces

A trace is a frozen list of requests, frees and resizes, 40 seeds each. `Traces.mjs` checks the sha256 of the packed
file, of the unpacked file and of the list in units before anybody sees it. Two labels: `sizes measured, order assumed`
and `synthetic`. No trace is a recording of a real program.

## Units and rounding

- Sizes are rounded up to the unit once, by the loader. All contestants of a table see the same numbers.
- Group R: 4 bytes, and one table with 32 bytes (one vertex; index blocks are rounded up to it too). Group B: 1 byte.
- In group B everybody then rounds inside, in his own way. That is his cost. `firstFit`, `bestFit`, `pool` and
  `halfFit` work in units of 8 bytes; for `memoryAllocator` the adapter rounds. In group R only `draft4` rounds again: a
  4 byte header in the range, every block up to 8 bytes, at least 16.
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
  `halfFit`, `firstFit` and `bestFit` cannot move blocks, so they are not in this mode.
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
| V3 | `firstFit` does not climb: in `large` its count has to at least double from step to step from 256 blocks on. Then nothing in `WORK.md` or `TIMING.md` about work or pairs counts |
| V4 | two runs differ in one integer |
| V5 | in that cell of the timing the twin is off, the slowed pool is not seen, or a contestant needs less than twice the time of the empty loop, see "The clock" |
| V6 | the pool answers "too many live blocks" (-2). The run then fails |
| V7 | a sha256 or a version is not the one in the head of the counts. `Report.mjs` then writes nothing |
| V8 | a comparison uses anything after a contestant's first refusal |
| V9 | a counting copy or `draft4` was timed |
| V10 | units, rounding or alignment differ inside a table without saying so |
| V11 | a prediction was written or changed after the run: that row is exploratory |
| V12 | a refusal or a time limit inside a timed process. The cell then says "refused" or "capped" and has no number. Any other exception ends the whole part, and nothing of that part counts |
| V13 | the host was not quiet or the lock was not free. Then there is no verdict, and nobody runs it again for a better one |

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
- **K1, speed.** Unless the pool is "faster" than PlayCanvas in the replays of `khronos-real` and of `nodeperf`, the
  README may not claim speed over range allocators. PlayCanvas runs twice there, see "The clock", and the pool has to be
  faster than both. That was added later, before anything was timed. If @thi.ng/malloc is "faster" than the pool at
  1,000 live blocks in either order of freeing, no speed over byte allocators may be claimed either. A cell without a
  verdict counts against the pool; only `thingNoCompact` may be without a number, and the page then names it.

`COUNTS.md` prints the outcome of V2, K2 and K3, `TIMING.md` that of K1.

## Work per call

`Count.mjs` writes `WORK.md`. There is no clock in it.

**B-1, what a call looks at.** 16 to 65,536 live blocks with a free range between any two, in 64 size classes, and one
free range behind them that is larger than all.
- `pool`: reads and writes of table elements in the whole call, from a copy of `../Tlsf.js` that counts them. The copy
  has to hand out the same places as the engine on the nine golden traces, and a second count from outside, of the
  unchanged engine, has to agree.
- `playcanvas`: free ranges looked at in the loop over one bucket, from a copy of its file with one counter in it.
- `firstFit`, `bestFit`: free ranges looked at. The `free` of these two and of PlayCanvas is not counted.
- Three kinds of request. `class`: one per size class. `large`: fits only the range at the end. `late`: a request for
  which the pool's first search finds nothing and its second one has to walk a list; the fit is last in that list.
- "Flat" = the largest count at 65,536 blocks is at most the largest at 256. The pool is asked for it in `class`,
  `large` and in `free`. In `late` it holds for nobody.
- `firstFit` shows no slope in `class`: with mixed sizes it meets a range that is large enough within a few steps.

**B-5, heap bytes.** Pairs of one `alloc` and one `free` at 1,000 live blocks, after 200,000 pairs, with the tool
`alloc-per-op.mjs` of @zakkster/lite-utils. One lane allocates an object of 16 bytes per call and has to read 16.
PlayCanvas stands there twice: with its spare nodes, and with them taken away after every pair, as in a program that
still grows. The numbers belong to one version of Node.

## The clock

Times are measured, not counted. They belong to one machine, one version of Node and one day, and no test depends on
them. `Bench.mjs` runs the processes, `Timing.mjs` works out the page.

**Who.** `pool`, `playcanvas` and, as a control, `firstFit` as ranges; the pool in units of 8 bytes, both `thing...`,
`memoryAllocator`, `humanwhocodes` and `new Uint8Array(n)` as bytes. Three more controls: `twin`, the pool from a byte
copy of its file; `slowed`, the pool with 16 more multiplications in `alloc`; `noop`, the same loop without an
allocator.

**The loop.** One text for everybody, made by `Template.mjs`; only the expressions for a request, a refusal and a free
differ. It calls the module itself and not the adapter. Sizes, order and handles are in arrays before the clock starts.
Rounding that our driver adds is done before the clock too. So the pool does not pay for the step from bytes to units of
8, and `memoryAllocator` and `humanwhocodes` not for their padding. What a module rounds by itself is in its time. The
loop never asks where a block lies: @thi.ng/malloc and @humanwhocodes/memory return the address, the pool needs a call
of `offsetOf` for it, and that call is not in its time.

**What it runs.**
- Pairs at 16 to 65,536 live blocks with free ranges between them. `newest`: allocate, then free that same block.
  `shuffled`: free a block from a prepared list, allocate the next size in its place.
- Replays of `khronos-real` and `nodeperf`, seeds 1 to 12, each up to the first request that anybody in that table
  refuses. `firstFit` is not in them: it refuses early and would cut them short. In the table in bytes `humanwhocodes`
  refuses first, so those replays are the shorter ones. Every pass starts with a new instance. The pool makes its tables
  before the clock, PlayCanvas makes a node inside it whenever it has no spare one: for about 4 of 10 requests, counted
  once. So it runs a second time as `playcanvasWarm`, with enough spare nodes made before the clock.
- The slowest of 5,000 batches of 1,000 pairs. A collection is named only if V8 reported one inside that batch.

**A process** runs one contestant in one cell, with several instances in turn. It warms up until three passes in a row
differ by less than 1% and V8 has the loop on TurboFan, its last compiler. After 60 passes it stops waiting; the page
then lists it as "not settled", or by the compiler it was left on. That question is asked between the passes and about
the loop only, not about the functions it calls; it needs the flag `--allow-natives-syntax`, which every process gets.
Then come nine timed passes. Its figure is the median over the instances of their median pass. A set-up over 20 s or a
process over 30 s (60 s for the slowest batch) is "capped". A module that refuses a request has no number in that cell.

A collection is forced after the set-up and before each pass of a replay, outside the clock. Garbage made in a replay is
then mostly not collected while the clock runs. That helps the contestants that make garbage.

**A round** starts every contestant in every cell of that part once, in an order shuffled with a fixed seed, one process
at a time. 15 rounds at 1,000 blocks and in the replays, 7 elsewhere; intervals over 7 rounds are coarse.

**A ratio** is the time of the pool divided by the time of the other one in the same round. Printed is the median over
the rounds, with a 95% bootstrap interval over the rounds (10,000 draws, fixed seed). With so few rounds that interval
runs between two of the ratios themselves: from the 2nd to the 6th of 7, from the 5th to the 12th of 15. It then holds
the true median less often than its name says: in 87.5% and in 92.3% of cases.

**The words.** "Faster": the whole interval lies below 1 by more than the mark; "slower": above it. The mark is 5%, or
the far end of the twin's interval if that is further from 1. Everything else is "no clear difference".

**No verdict** for a cell in which the median of the twin lies outside 0.98 to 1.02, in which the interval of the slowed
pool does not lie above 1.05, or in which a contestant takes less than twice the time of the empty loop. No words for a
part during which the host was not quiet at the start, or another node process was busy in more than one round in ten.

**What the ratios cannot tell.**
- V8 builds small functions into the loop and leaves large ones as calls. This differs between the contestants, and no
  setting makes it equal. The ratios are those of the modules as shipped, in this loop. `TIMING.md` lists which calls
  were left, from separate processes that are not timed.
- Where the compiled code happens to lie in memory can change a time by several percent, and a twin with the same bytes
  does not show that. So every ratio whose interval reaches into 0.90 to 1.10 says that it may come from the place of
  the code.
- If the processes of one contestant fall into two groups more than 3% apart, both are printed, and their median is not
  a speed.

## How to run it again

    npm ci --ignore-scripts
    node MakeTraces.mjs --check
    node Qualify.mjs --out=results/QUALIFY.md
    node Misuse.mjs --out=results/MISUSE.md
    node Matrix.mjs --out=results/counts.json
    node Matrix.mjs --out=/tmp/again.json && cmp results/counts.json /tmp/again.json
    node Report.mjs
    node Count.mjs
    node Bench.mjs --trace-shape
    QUIET_LOCK_HOST=quiet node Bench.mjs --part=s1000
    node Timing.mjs

The first command installs the locked versions. `Matrix.mjs` starts one process per job, at most six at a time, and
exits 1 if a check inside any job fails. `--only=<regex>` runs a part; the file then says so in its head. The runner
also runs two contestants that are wrong on purpose and fails if it does not notice them. `Report.mjs` writes nothing if
a full run lacks a row, has one twice, or has one without its 40 seeds. The JS object column depends on the version of
Node.

`Count.mjs` also needs @zakkster/lite-utils, from `npm install --ignore-scripts --no-package-lock` in the folder above.
`Bench.mjs --list` names all parts; each is started once, on a machine that does nothing else. Normally our host lock
sets `QUIET_LOCK_HOST`, after it has looked. Setting it by hand is a promise that the machine is quiet. A part writes
its file when it is whole. If it breaks off it leaves a mark and refuses to start again, so that nobody picks the nicer
run. `--dry` tries everything without printing a time. `Timing.mjs` writes nothing while a part is missing or was made
with other files; `Timing.mjs --selftest` tries its rules on made-up numbers.

## What is not here yet

What is still free when the block table is full because it was made too small. A second machine for the clock. The
AssemblyScript allocator, which needs a compiler. A resize in place: version 1.0.1 has none.

## What is not a claim

- A fill row marked VOID.
- Fill in a real program. The order of the requests is assumed in every trace.
- Fill of `mesh`, `phase` and `building`: they stand for the overhead only.
- `larson` and `phong` as fragmentation loads. `larson` checks the replay, `phong` shows the copies of resizes.
- `draft4` as the published module, or `whole` and `bump` as statements about the two projects.
- `bestFit` as a statement about gfx-rs/range-alloc. Only the idea is taken from there.
- A count in `WORK.md` as a speed, or the counts of two contestants against each other: their units differ.
- A ratio in `TIMING.md` on another machine, in another version of Node or in another loop.
- The columns of B-4 added up, except in rule K3, and the JS objects on any other version of Node.
