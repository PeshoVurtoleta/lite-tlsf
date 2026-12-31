# Work per call

Written by Count.mjs: how much a call looks at, and how many heap bytes a warm pair of calls makes. Counts only: there is no timing here. A count is not a speed.

Node v26.8.2, darwin arm64. @zakkster/lite-tlsf 1.0.1, @humanwhocodes/memory 0.2.0, @thi.ng/malloc 6.1.155, memory-allocator 0.2.0, playcanvas 2.25.0, @zakkster/lite-utils 1.8.0.

| File | sha256 |
|---|---|
| Count.mjs | c4dc92c7dedb371beeb1ab98ca74a603ac677278fc7d3f9d3415695fbe141756 |
| Template.mjs | 32e4954bfe8e7137fcaf49b4b91b14c128f38f5414a93fee03de3e41b2e6313d |
| Foils.mjs | 1b3e72f73236dcf9ac0157385d788053513115828f3024b82ef573da8f5d912a |
| Adapters.mjs | 06ec04f2fb9be25201ef5f24da2cfef4418fcfe59f09671c0ca5667ec9bc2f3e |
| Oracle.mjs | 5065222dccd5ad6af13583e55f56d1df47cb5ad8b7c9c93e865ed798b802efd1 |
| Pool.mjs | 2726e3f2d87597a75e918573d0f5efdbb204a7b617287172a381616dbc369f67 |
| Traces.mjs | 4efcc0c43384363eb1b85d586be43c9f272bdadcde4bceb8f3df4b0ca75d966e |
| Misuse.mjs | 2126b94d9db96d10fe4fe30b2ed3dcb52126121eaa10b1540451734cb9790fcb |
| ../Tlsf.js | 680a3c0053ab98cc3785df20c79d481e55e3da5b89345d394f64f16f2bda4f43 |
| node_modules/playcanvas/build/playcanvas/src/core/block-allocator.js | 28408f7fcc3aca1322678a2644aa81f7f1a877aeddfc2b1da5b8b1c86977f976 |
| ../node_modules/@zakkster/lite-utils/alloc-per-op.mjs | 4c16982b7082436da4d7c1218fe4944504ead891b4181e1dca568061333ebd09 |
| package-lock.json | 87ecee8e5284c667b53fbf14dced7f49b898dc90d9b0cb64c5e45d48a5a32f51 |
| traces/MANIFEST.json | ec49139b9ae57a97124f0fc1f9bfbd7a5cdd68c6c94b9274b0677f4670b9d936 |

## What the rules say

- V3 holds: firstFit, the control that must climb, at least doubles from step to step in `large` from 256 blocks on.
- pool, `class`: flat.
- pool, `large`: flat.
- pool, `free`: flat.
- pool, `late`: climbs. No bound holds for this call: it may read every range of its class.
- B-5: the control reads its 16 B per call, the empty loop 0.

flat = the largest count at 65536 live blocks is at most the largest at 256. climbs = it is not. void = a check failed, and no row says anything.

## B-1: what one call looks at

N live blocks with a free range between any two, in 64 size classes, and one free range behind them that is larger than all. Cells: largest (mean) over the calls.
- pool: table elements read or written, both counted, by the whole call.
- playcanvas: free ranges looked at in the loop over one bucket. It takes the head of a higher bucket without looking at others; that counts 0.
- firstFit, bestFit: free ranges looked at.
- These are different units. Compare the cells of a row with each other, not the rows.

### class

One request per size class, every other one for one unit less than the class holds. After each request its block is freed.

| Contestant | 16 | 64 | 256 | 1024 | 4096 | 16384 | 65536 | Rule |
|---|---|---|---|---|---|---|---|---|
| pool | 31 (28.4) | 31 (26.5) | 30 (25.5) | 30 (25.5) | 30 (25.5) | 30 (25.5) | 30 (25.5) | flat |
| playcanvas | 16 (8.0) | 32 (32.0) | 128 (80.0) | 512 (272.0) | 2048 (1040.0) | 8192 (4112.0) | 32768 (16400.0) | climbs |
| firstFit | 17 (13.0) | 1 (1.0) | 1 (1.0) | 1 (1.0) | 1 (1.0) | 1 (1.0) | 1 (1.0) | flat |
| bestFit | 17 (15.9) | 65 (48.5) | 257 (144.5) | 1025 (528.5) | 4097 (2064.5) | 16385 (8208.5) | 65537 (32784.5) | climbs |
| playcanvas, free ranges in its fullest bucket | 16 | 32 | 128 | 512 | 2048 | 8192 | 32768 | - |

### large

300, 1,000 or 3,000 units: more than any range but the last one, which all lists have at the far end.

| Contestant | 16 | 64 | 256 | 1024 | 4096 | 16384 | 65536 | Rule |
|---|---|---|---|---|---|---|---|---|
| pool | 29 (29.0) | 29 (29.0) | 29 (29.0) | 29 (29.0) | 29 (29.0) | 29 (29.0) | 29 (29.0) | flat |
| playcanvas | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) | flat |
| firstFit | 17 (17.0) | 65 (65.0) | 257 (257.0) | 1025 (1025.0) | 4097 (4097.0) | 16385 (16385.0) | 65537 (65537.0) | climbs |
| bestFit | 17 (17.0) | 65 (65.0) | 257 (257.0) | 1025 (1025.0) | 4097 (4097.0) | 16385 (16385.0) | 65537 (65537.0) | climbs |

### late

All ranges lie in one class of the pool and one bucket of PlayCanvas; only the last one in the lists is large enough. This is the call in which the pool's first search misses. One call per cell.

| Contestant | 16 | 64 | 256 | 1024 | 4096 | 16384 | 65536 | Rule |
|---|---|---|---|---|---|---|---|---|
| pool | 82 (82.0) | 274 (274.0) | 1042 (1042.0) | 4114 (4114.0) | 16402 (16402.0) | 65554 (65554.0) | 262162 (262162.0) | climbs |
| playcanvas | 16 (16.0) | 64 (64.0) | 256 (256.0) | 1024 (1024.0) | 4096 (4096.0) | 16384 (16384.0) | 65536 (65536.0) | climbs |
| firstFit | 16 (16.0) | 64 (64.0) | 256 (256.0) | 1024 (1024.0) | 4096 (4096.0) | 16384 (16384.0) | 65536 (65536.0) | climbs |
| bestFit | 16 (16.0) | 64 (64.0) | 256 (256.0) | 1024 (1024.0) | 4096 (4096.0) | 16384 (16384.0) | 65536 (65536.0) | climbs |

### free

The frees of `class` and `large`, and blocks that have a free range on both sides.

| Contestant | 16 | 64 | 256 | 1024 | 4096 | 16384 | 65536 | Rule |
|---|---|---|---|---|---|---|---|---|
| pool | 42 (31.1) | 43 (28.7) | 37 (29.8) | 37 (29.8) | 37 (29.8) | 37 (29.8) | 37 (29.8) | flat |

## B-5: heap bytes per pair

One pair = one block allocated and one freed, at 1000 live blocks, sizes 16 to 1,024 bytes, after 200,000 pairs. newest: the block just allocated is freed. shuffled: a live block from a prepared list is freed and the next one takes its place. Measured with alloc-per-op.mjs, rounded to whole bytes; the most of four windows of 100,000 pairs.

| Contestant | newest | shuffled |
|---|---|---|
| pool | 0 | 0 |
| playcanvas | 0 | 0 |
| poolBytes | 0 | 0 |
| thingCompact | 0 | 0 |
| thingNoCompact | 0 | 0 |
| memoryAllocator | 975 | 998 |
| humanwhocodes | 408 | 418 |
| `new Uint8Array(n)` | 218 | 218 |
| noop | 0 | 0 |
| playcanvas, cold | 5 | 24 |
| control: one object of 16 B per call | 16 | - |

pool: zero heap allocation per call once optimized.

playcanvas, cold: its list of spare nodes is emptied after every pair, as for a program whose number of blocks still grows. Warm, it reuses its nodes.

node --expose-gc --no-concurrent-recompilation --single-threaded-gc --random-seed=1 --hash-seed=1 --min-semi-space-size=16 --max-semi-space-size=16 alloc-per-op.mjs --json --n 100000 --sub 1000 --windows 5 --warm 200000

## What is not counted

- `free` of playcanvas, firstFit and bestFit. bestFit shifts its list in `free`.
- Work of the pool outside its tables, and of the others outside the loop named above.
- The byte allocators in B-1: their searches have no counter here.
- Memory outside the heap: the bytes of an `ArrayBuffer`, so also the payload of `new Uint8Array(n)`.
- Bytes made before the code is optimized, and by the set-up.
- Time. No count here says which call is quicker.
