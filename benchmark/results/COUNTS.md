# Counts

Written by Report.mjs from the counts of Matrix.mjs. How it is counted and what each word means: METHODOLOGY.md. Counts only: there is no timing here.

Made from a counts file with sha256 334466bab6181ea3dc91f499d9afe6285c13925d9a1e9ef2b604e200bad6d426. That file is not in git; Matrix.mjs makes it again.

- noop, bumpFloor and `new Uint8Array(n)` are not in these tables. noop places nothing. bumpFloor never takes space back and exists for timing; bump covers its fill. `new Uint8Array(n)` has no range to fill.
- draft4 is a frozen draft, a reference for counts, not the published module. That one is pool.
- whole and bump are models of two projects, written from reading, not their code.
- bestFit is our foil. The idea is that of gfx-rs/range-alloc; it is not its code and does not speak for it. It is no recommended allocator: its alloc looks at every free range, unless one fits exactly before that.
- No trace is a recording of a real program; see the label of each row.

Node v26.8.2, darwin arm64. @humanwhocodes/memory 0.2.0, @thi.ng/malloc 6.1.155, memory-allocator 0.2.0, playcanvas 2.25.0.

| File | sha256 |
|---|---|
| Matrix.mjs | 38a454920d7053f7d99d0132ed5503b1e9a68e7c3788c2c7d7e4866e93867f9c |
| Heap.mjs | 7e28c569296b435d737270082d5c533109653e3d125e2820e6aa39197ad43d90 |
| Traces.mjs | 4efcc0c43384363eb1b85d586be43c9f272bdadcde4bceb8f3df4b0ca75d966e |
| Adapters.mjs | 06ec04f2fb9be25201ef5f24da2cfef4418fcfe59f09671c0ca5667ec9bc2f3e |
| Foils.mjs | 1b3e72f73236dcf9ac0157385d788053513115828f3024b82ef573da8f5d912a |
| Draft4.mjs | 3c62ca8113575fe59692c1595069d8827ea22f6a07b5960ae7ce2b9920aaea51 |
| Pool.mjs | 2726e3f2d87597a75e918573d0f5efdbb204a7b617287172a381616dbc369f67 |
| HalfFit.mjs | d69b87680b42a571e1103081153897adb687b03c647c6e8d397d12a1cc1d6a91 |
| Oracle.mjs | 5065222dccd5ad6af13583e55f56d1df47cb5ad8b7c9c93e865ed798b802efd1 |
| ../Tlsf.js | 680a3c0053ab98cc3785df20c79d481e55e3da5b89345d394f64f16f2bda4f43 |
| package-lock.json | 87ecee8e5284c667b53fbf14dced7f49b898dc90d9b0cb64c5e45d48a5a32f51 |
| traces/MANIFEST.json | ec49139b9ae57a97124f0fc1f9bfbd7a5cdd68c6c94b9274b0677f4670b9d936 |

## What the rules say

### V2: can the row tell a good search from a poor one?

halfFit is the pool with one level of lists. A row counts only if it fills less than the pool there, by at least 3 standard errors of the paired difference. A void row keeps its numbers and gives no word, and no claim rests on it.

| Table | Rows judged | Void | Which | Not judged |
|---|---|---|---|---|
| R4: Group R, unit 4 B, no alignment | 13 | 3 | khronos-real, grow, khronos-156 | building, mesh, phase |
| R4a3: Group R, unit 4 B, every fourth request aligned to 3 units (12 B) | 13 | 3 | khronos-156, tiles-m20, tiles-schiphol | building, mesh, phase |
| R4a6: Group R, unit 4 B, every fourth request aligned to 6 units (24 B) | 13 | 4 | khronos-real, grow, khronos-156, tiles-m20 | building, mesh, phase |
| R4a12: Group R, unit 4 B, every fourth request aligned to 12 units (48 B) | 13 | 4 | khronos-real, grow, khronos-156, tiles-m20 | building, mesh, phase |
| R32: Group R, unit 32 B (one vertex), index blocks rounded up to it too | 1 | 0 | none | none |
| B1: Group B, bytes, everything aligned to 8 B | 14 | 3 | khronos-real, grow, khronos-156 | building, mesh, phase |

### K2: does PlayCanvas fill better than the pool?

The rule fires if PlayCanvas is "better" (0.5 points and 3 standard errors) on 2 or more of the 9 golden rows of R4. It is counted over all of them, and once more without the void rows.

- All rows: better on 0 of 9 (none).
- Without the void rows (khronos-real, grow): better on 0 of 7 (none).
- K2 does not fire: these rows do not show that PlayCanvas' search finds more than the pool's.

### K3: is the pool's bookkeeping cheaper than PlayCanvas'?

Bytes per live block at the first refusal, table R4. The pool's two columns are added for this rule only. Everywhere else they stay apart, because they are different kinds of memory. Typed arrays: mean of all seeds, and in the last column seed 1 alone. JS objects: seed 1 only. A trace counts as dearer if it is dearer in either reading.

| Trace | pool, typed arrays at the safe limit | pool, JS objects | playcanvas, JS objects | pool below playcanvas | pool, typed arrays, seed 1 |
|---|---|---|---|---|---|
| khronos-real | 105.04 | 4 | 103 | NO | 85.99 |
| tiles-dingo | 93.05 | 7 | 131 | yes | 90.78 |
| nodeperf | 64.34 | 3 | 117 | yes | 64.00 |
| phase-6M | 65.84 | 1 | 103 | yes | 66.95 |
| mesh-32M | 56.89 | 2 | 121 | yes | 56.51 |
| msg | 70.51 | 5 | 108 | yes | 73.24 |
| repeat-prim | 72.96 | 3 | 111 | yes | 75.69 |
| repeat-near | 81.09 | 13 | 143 | yes | 84.65 |
| grow | 84.58 | 3 | 120 | yes | 72.37 |
| khronos-156 | 170.28 | 5 | 132 | NO | 122.00 |
| tiles-legion | 149.71 | 67 | 183 | NO | 152.76 |
| tiles-m20 | 168.42 | 99 | 373 | yes | 264.00 |
| tiles-schiphol | 153.47 | 15 | 141 | NO | 169.17 |
| building | 109.89 | 6 | 114 | NO | 111.89 |
| mesh | 84.69 | 18 | 110 | yes | 82.45 |
| phase | 74.80 | 6 | 104 | yes | 70.76 |

- K3 FIRES: the pool is dearer than PlayCanvas, or no cheaper, in either reading on 5 of 16 traces (khronos-real, khronos-156, tiles-legion, tiles-schiphol, building), so the README may not use memory as an argument. On seed 1 alone, not by the mean: none.

## What each one can do

Made from the fields of the adapters. A `no` says that the adapter does not offer it; the reason below says whether the module lacks it or it is not used here. "Says when a free is wrong" means that it can report one, not that it notices every one: Misuse.mjs shows what a wrong free does. Qualify.mjs calls every method that is there, checks that a missing one has its reason, and measures the merging. Misuse.mjs drives the four rival packages, the pool and halfFit only. draft4 is in neither script. firstFit, bestFit, pool and halfFit in group B are the modules of group R in units of 8 B; their yes and no is taken from there.

"Says when a free is wrong" was put to the test only for the modules in Misuse.mjs; for the others it is the adapter's own word.

### Group R

| Contestant | What it is | aligned requests | tells the size of a block | can grow | moves blocks | resizes a block | all freed space comes back as one piece | says when a free is wrong |
|---|---|---|---|---|---|---|---|---|
| playcanvas | PlayCanvas BlockAllocator, defrag(0); version 2.25.0 | yes, padded by the adapter | yes | yes | yes | no | yes | no |
| whole | model of 3DTilesRendererJS' ExpandingBatchedMesh, written from reading; version own | yes, padded by the adapter | yes | yes | yes | no | no | yes |
| bump | model of three.js BatchedMesh, written from reading; version own | yes, padded by the adapter | yes | yes | yes | no | no | yes |
| firstFit | first fit over one free list (must-fail control for bounded work); version own | yes, padded by the adapter | yes | yes | no | no | yes | yes |
| bestFit | best fit over all free ranges, sorted by address, split and join (foil); version own | yes, padded by the adapter | yes | yes | no | no | yes | yes |
| draft4 | draft 4 (reference, metadata inside, counts only); version draft 4, sha256 6eb9abad | no | no | no | no | no | yes | yes |
| pool | @zakkster/lite-tlsf RangeAllocator; version 1.0.1, Tlsf.js sha256 680a3c00 | yes | yes | yes | no | no | yes | yes |
| halfFit | HalfFit: the pool with one level of lists, nothing else changed (must-fail control for fill); version 1.0.1 with three edits, Tlsf.js sha256 680a3c00 | yes | yes | yes | no | no | yes | yes |
| playcanvasStep | PlayCanvas BlockAllocator, defrag(16); version 2.25.0 | yes, padded by the adapter | yes | yes | yes | no | yes | no |

- playcanvas, resizes a block: no, the module has no call that changes the size of a block
- playcanvas, says when a free is wrong: no, the module never says that a free failed
- whole, resizes a block: no, not modelled
- whole, all freed space comes back as one piece: no, after everything was freed the whole range did not come back as one piece (QUALIFY.md)
- bump, resizes a block: no, not modelled
- bump, all freed space comes back as one piece: no, after everything was freed the whole range did not come back as one piece (QUALIFY.md)
- firstFit, moves blocks: no, the control differs from the pool in the search only; moves are not part of it
- firstFit, resizes a block: no, not modelled
- bestFit, moves blocks: no, the foil shows a search; moves are not part of it
- bestFit, resizes a block: no, not modelled
- draft4, aligned requests: no, its align takes powers of two only
- draft4, tells the size of a block: no, its block sizes are bytes with the header inside, not whole units
- draft4, can grow: no, the heap has a fixed length
- draft4, moves blocks: no, the module has no call that moves live blocks
- draft4, resizes a block: no, not used here: the caller does alloc, copy, free, the same for every contestant
- pool, moves blocks: no, version 1.0.1 has no call that moves live blocks
- pool, resizes a block: no, version 1.0.1 has no call that changes the size of a block
- halfFit, moves blocks: no, version 1.0.1 has no call that moves live blocks
- halfFit, resizes a block: no, version 1.0.1 has no call that changes the size of a block
- playcanvasStep, resizes a block: no, the module has no call that changes the size of a block
- playcanvasStep, says when a free is wrong: no, the module never says that a free failed

### Group B

| Contestant | What it is | aligned requests | tells the size of a block | can grow | moves blocks | resizes a block | all freed space comes back as one piece | says when a free is wrong |
|---|---|---|---|---|---|---|---|---|
| thingCompact | @thi.ng/malloc, compact on; version 6.1.155 | one alignment for the whole pool | no | no | no | no | yes | yes |
| thingNoCompact | @thi.ng/malloc, compact off; version 6.1.155 | one alignment for the whole pool | no | no | no | no | no | yes |
| memoryAllocator | memory-allocator, kept to one buffer; version 0.2.0 | one alignment for the whole pool, not the module's: the adapter rounds every size up to it | yes | no | no | no | no | no |
| humanwhocodes | @humanwhocodes/memory, padded by the adapter; version 0.2.0 | one alignment for the whole pool, not the module's: the adapter pads every block (4 B at align 8, 12 B at align 16) | no | no | no | no | no | yes |
| firstFit | first fit over one free list (must-fail control for bounded work), unit 8 B; version own | one alignment for the whole pool | yes | yes | no | no | yes | yes |
| bestFit | best fit over all free ranges, sorted by address, split and join (foil), unit 8 B; version own | one alignment for the whole pool | yes | yes | no | no | yes | yes |
| pool | @zakkster/lite-tlsf RangeAllocator, unit 8 B; version 1.0.1, Tlsf.js sha256 680a3c00 | one alignment for the whole pool | yes | yes | no | no | yes | yes |
| halfFit | HalfFit: the pool with one level of lists, nothing else changed (must-fail control for fill), unit 8 B; version 1.0.1 with three edits, Tlsf.js sha256 680a3c00 | one alignment for the whole pool | yes | yes | no | no | yes | yes |

- thingCompact, tells the size of a block: no, the block size is a protected method (pool.d.ts); no public call tells it
- thingCompact, can grow: no, the module works on one ArrayBuffer of fixed length and has no call to extend it
- thingCompact, moves blocks: no, the module has no call that moves live blocks; the option of this name merges free blocks
- thingCompact, resizes a block: no, realloc has two open defects: https://codeberg.org/thi.ng/umbrella/issues/407 and https://codeberg.org/thi.ng/umbrella/issues/408
- thingNoCompact, tells the size of a block: no, the block size is a protected method (pool.d.ts); no public call tells it
- thingNoCompact, can grow: no, the module works on one ArrayBuffer of fixed length and has no call to extend it
- thingNoCompact, moves blocks: no, the module has no call that moves live blocks; the option of this name merges free blocks
- thingNoCompact, resizes a block: no, realloc has two open defects: https://codeberg.org/thi.ng/umbrella/issues/407 and https://codeberg.org/thi.ng/umbrella/issues/408
- thingNoCompact, all freed space comes back as one piece: no, after everything was freed the whole range did not come back as one piece (QUALIFY.md)
- memoryAllocator, can grow: no, the module adds further buffers instead of extending one
- memoryAllocator, moves blocks: no, the module has no call that moves live blocks
- memoryAllocator, resizes a block: no, the module has no realloc
- memoryAllocator, all freed space comes back as one piece: no, after everything was freed the whole range did not come back as one piece (QUALIFY.md)
- memoryAllocator, says when a free is wrong: no, the module never says that a free failed
- humanwhocodes, tells the size of a block: no, the module has no size query; only the length of the view from read() would tell it
- humanwhocodes, can grow: no, the module works on one ArrayBuffer of fixed length and has no call to extend it
- humanwhocodes, moves blocks: no, the module has no call that moves live blocks
- humanwhocodes, resizes a block: no, the module has no realloc
- humanwhocodes, all freed space comes back as one piece: no, after everything was freed the whole range did not come back as one piece (QUALIFY.md)
- firstFit, moves blocks: no, the control differs from the pool in the search only; moves are not part of it
- firstFit, resizes a block: no, not modelled
- bestFit, moves blocks: no, the foil shows a search; moves are not part of it
- bestFit, resizes a block: no, not modelled
- pool, moves blocks: no, version 1.0.1 has no call that moves live blocks
- pool, resizes a block: no, version 1.0.1 has no call that changes the size of a block
- halfFit, moves blocks: no, version 1.0.1 has no call that moves live blocks
- halfFit, resizes a block: no, version 1.0.1 has no call that changes the size of a block

## B-3: fill at the first refusal, fixed length

### Group R, unit 4 B, no alignment

Fill in %, mean of the seeds (least seed). Then the difference to playcanvas in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

Not the same rounding: draft4 keeps a 4 B header in the range and rounds every block up to 8 B (at least 16).

| Trace | Label | Use | playcanvas | whole | bump | firstFit | bestFit | draft4 | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | golden | 94.19 (85.68) reference | 77.92 (70.81) -16.27 +-0.66 VOID | 74.86 (68.48) -19.33 +-0.76 VOID | 90.51 (78.74) -3.68 +-0.73 VOID | 94.28 (85.68) +0.09 +-0.34 VOID | 94.28 (85.68) +0.09 +-0.45 VOID | 94.55 (85.68) +0.36 +-0.44 VOID | 93.73 (85.49) -0.46 +-0.52 VOID | -0.81 +-0.56 VOID |
| tiles-dingo | sizes measured, order assumed | golden | 92.19 (86.72) reference | 81.61 (72.66) -10.59 +-0.86 worse | 75.08 (70.31) -17.11 +-0.75 worse | 89.14 (85.26) -3.05 +-0.38 worse | 92.54 (88.20) +0.35 +-0.30 tie | 92.52 (86.93) +0.33 +-0.36 tie | 92.53 (87.57) +0.34 +-0.30 tie | 88.78 (84.59) -3.41 +-0.39 worse | -3.75 +-0.45 holds |
| nodeperf | sizes measured, order assumed | golden | 96.75 (95.75) reference | 86.37 (85.72) -10.39 +-0.08 worse | 77.03 (76.94) -19.73 +-0.06 worse | 90.11 (89.00) -6.65 +-0.11 worse | 96.94 (96.22) +0.19 +-0.06 tie | 96.41 (95.41) -0.34 +-0.05 tie | 96.96 (96.09) +0.20 +-0.05 tie | 87.13 (85.73) -9.62 +-0.13 worse | -9.83 +-0.12 holds |
| phase-6M | synthetic | golden | 99.73 (99.49) reference | 58.56 (52.83) -41.17 +-0.41 worse | 51.42 (46.90) -48.31 +-0.41 worse | 90.34 (81.18) -9.39 +-0.44 worse | 99.70 (99.49) -0.03 +-0.01 tie | 99.28 (99.07) -0.44 +-0.02 tie | 99.71 (99.49) -0.02 +-0.01 tie | 95.74 (91.10) -3.98 +-0.26 worse | -3.97 +-0.26 holds |
| mesh-32M | synthetic | golden | 98.99 (98.64) reference | 93.61 (83.54) -5.39 +-0.33 worse | 58.30 (56.50) -40.69 +-0.13 worse | 96.34 (90.90) -2.66 +-0.21 worse | 99.01 (98.69) +0.01 +-0.01 tie | 98.86 (98.57) -0.13 +-0.01 tie | 98.88 (98.64) -0.12 +-0.02 tie | 91.90 (82.30) -7.09 +-0.51 worse | -6.98 +-0.51 holds |
| msg | synthetic | golden | 97.79 (96.59) reference | 49.69 (40.62) -48.09 +-0.62 worse | 20.47 (15.86) -77.31 +-0.40 worse | 85.93 (81.69) -11.85 +-0.30 worse | 98.00 (96.64) +0.22 +-0.13 tie | 97.69 (96.35) -0.10 +-0.11 tie | 98.21 (97.49) +0.43 +-0.12 tie | 96.38 (93.64) -1.41 +-0.16 worse | -1.83 +-0.15 holds |
| repeat-prim | synthetic | golden | 93.25 (89.73) reference | 78.67 (74.18) -14.58 +-0.45 worse | 72.29 (71.76) -20.96 +-0.18 worse | 78.37 (76.54) -14.88 +-0.23 worse | 93.88 (91.42) +0.63 +-0.18 better | 93.54 (89.63) +0.29 +-0.17 tie | 93.92 (91.48) +0.67 +-0.20 better | 86.06 (84.24) -7.19 +-0.24 worse | -7.86 +-0.25 holds |
| repeat-near | synthetic | golden | 92.72 (90.93) reference | 85.94 (79.18) -6.78 +-0.46 worse | 71.15 (70.87) -21.58 +-0.16 worse | 81.83 (79.32) -10.89 +-0.29 worse | 93.87 (91.40) +1.14 +-0.17 better | 91.57 (86.80) -1.15 +-0.24 worse | 92.64 (89.29) -0.08 +-0.23 tie | 87.24 (84.05) -5.48 +-0.27 worse | -5.40 +-0.31 holds |
| grow | synthetic | golden | 92.02 (85.03) reference | 66.29 (62.25) -25.73 +-0.31 VOID | 52.62 (51.10) -39.40 +-0.32 VOID | 87.09 (84.16) -4.93 +-0.30 VOID | 92.07 (87.63) +0.05 +-0.23 VOID | 90.19 (86.07) -1.83 +-0.31 VOID | 91.86 (85.03) -0.16 +-0.12 VOID | 92.00 (85.03) -0.02 +-0.08 VOID | +0.13 +-0.14 VOID |
| khronos-156 | sizes measured, order assumed | fill | 92.88 (74.46) reference | 77.14 (61.58) -15.74 +-1.13 VOID | 75.40 (60.61) -17.48 +-1.45 VOID | 88.37 (74.46) -4.51 +-0.95 VOID | 92.73 (74.46) -0.15 +-0.37 VOID | 92.55 (74.46) -0.33 +-0.45 VOID | 92.80 (74.46) -0.08 +-0.38 VOID | 92.69 (74.46) -0.19 +-0.45 VOID | -0.12 +-0.43 VOID |
| tiles-legion | sizes measured, order assumed | fill | 79.08 (73.74) reference | 72.46 (69.26) -6.62 +-0.49 worse | 71.06 (67.68) -8.02 +-0.48 worse | 76.86 (72.64) -2.22 +-0.49 worse | 79.87 (75.86) +0.79 +-0.45 tie | 79.79 (75.93) +0.71 +-0.45 tie | 79.73 (75.93) +0.65 +-0.47 tie | 77.00 (72.37) -2.08 +-0.45 worse | -2.73 +-0.47 holds |
| tiles-m20 | sizes measured, order assumed | fill | 74.43 (69.30) reference | 71.14 (66.61) -3.29 +-0.53 worse | 69.75 (62.67) -4.68 +-0.70 worse | 73.02 (67.74) -1.41 +-0.50 tie | 75.29 (69.30) +0.86 +-0.36 tie | 75.29 (69.30) +0.86 +-0.34 tie | 75.34 (69.30) +0.91 +-0.34 tie | 74.23 (69.18) -0.20 +-0.48 tie | -1.11 +-0.37 holds |
| tiles-schiphol | sizes measured, order assumed | fill | 79.70 (75.06) reference | 72.66 (71.01) -7.04 +-0.40 worse | 71.84 (69.68) -7.86 +-0.38 worse | 77.55 (74.25) -2.15 +-0.33 worse | 79.74 (74.89) +0.04 +-0.39 tie | 79.52 (74.89) -0.18 +-0.37 tie | 79.53 (74.80) -0.17 +-0.35 tie | 78.21 (73.26) -1.49 +-0.43 worse | -1.32 +-0.40 holds |
| building | sizes measured, order assumed | no verdict: 40 seeds hardly separate anybody here; it stands for the overhead only | 79.29 (72.28) reference | 72.73 (64.21) -6.56 +-0.74 | 71.39 (60.59) -7.90 +-0.76 | 75.78 (65.93) -3.51 +-0.53 | 79.38 (72.28) +0.09 +-0.37 | 79.21 (72.28) -0.08 +-0.36 | 79.20 (72.28) -0.09 +-0.36 | 79.70 (72.28) +0.41 +-0.34 | not judged |
| mesh | synthetic | no verdict: too few blocks at this old size | 99.63 (98.88) reference | 98.38 (97.46) -1.26 +-0.09 | 78.23 (75.25) -21.40 +-0.26 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) -0.00 +-0.02 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) +0.00 +-0.00 | not judged |
| phase | synthetic | no verdict: too few blocks at this old size | 98.87 (97.44) reference | 80.18 (69.69) -18.69 +-0.59 | 75.95 (65.10) -22.92 +-0.65 | 98.18 (96.28) -0.69 +-0.14 | 98.86 (97.44) -0.02 +-0.02 | 98.63 (97.18) -0.24 +-0.07 | 98.86 (97.44) -0.02 +-0.02 | 98.64 (96.28) -0.23 +-0.09 | not judged |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | playcanvas | whole | bump | firstFit | bestFit | draft4 |
|---|---|---|---|---|---|---|---|
| khronos-real | VOID | +0.36 +-0.44 | +16.63 +-0.69 | +19.69 +-0.73 | +4.04 +-0.75 | +0.27 +-0.27 | +0.27 +-0.30 |
| tiles-dingo | holds | +0.34 +-0.30 tie | +10.93 +-0.86 better | +17.45 +-0.79 better | +3.39 +-0.43 better | -0.01 +-0.15 tie | +0.01 +-0.26 tie |
| nodeperf | holds | +0.20 +-0.05 tie | +10.59 +-0.07 better | +19.93 +-0.06 better | +6.85 +-0.12 better | +0.02 +-0.05 tie | +0.54 +-0.06 better |
| phase-6M | holds | -0.02 +-0.01 tie | +41.15 +-0.41 better | +48.29 +-0.41 better | +9.37 +-0.45 better | +0.01 +-0.01 tie | +0.42 +-0.02 tie |
| mesh-32M | holds | -0.12 +-0.02 tie | +5.27 +-0.33 better | +40.58 +-0.13 better | +2.54 +-0.21 better | -0.13 +-0.02 tie | +0.02 +-0.02 tie |
| msg | holds | +0.43 +-0.12 tie | +48.52 +-0.60 better | +77.74 +-0.42 better | +12.28 +-0.30 better | +0.21 +-0.12 tie | +0.52 +-0.10 better |
| repeat-prim | holds | +0.67 +-0.20 better | +15.25 +-0.48 better | +21.63 +-0.17 better | +15.55 +-0.24 better | +0.04 +-0.17 tie | +0.38 +-0.19 tie |
| repeat-near | holds | -0.08 +-0.23 tie | +6.70 +-0.45 better | +21.49 +-0.19 better | +10.81 +-0.28 better | -1.23 +-0.22 worse | +1.07 +-0.31 better |
| grow | VOID | -0.16 +-0.12 | +25.57 +-0.34 | +39.25 +-0.33 | +4.77 +-0.29 | -0.20 +-0.21 | +1.67 +-0.32 |
| khronos-156 | VOID | -0.08 +-0.38 | +15.67 +-1.22 | +17.40 +-1.50 | +4.43 +-1.01 | +0.07 +-0.07 | +0.26 +-0.23 |
| tiles-legion | holds | +0.65 +-0.47 tie | +7.27 +-0.46 better | +8.67 +-0.47 better | +2.87 +-0.58 better | -0.14 +-0.32 tie | -0.06 +-0.08 tie |
| tiles-m20 | holds | +0.91 +-0.34 tie | +4.20 +-0.57 better | +5.59 +-0.75 better | +2.32 +-0.43 better | +0.05 +-0.19 tie | +0.05 +-0.03 tie |
| tiles-schiphol | holds | -0.17 +-0.35 tie | +6.87 +-0.41 better | +7.69 +-0.36 better | +1.98 +-0.31 better | -0.21 +-0.33 tie | +0.01 +-0.35 tie |
| building | not judged | -0.09 +-0.36 | +6.47 +-0.77 | +7.81 +-0.75 | +3.42 +-0.57 | -0.18 +-0.12 | -0.01 +-0.01 |
| mesh | not judged | +0.00 +-0.00 | +1.26 +-0.09 | +21.40 +-0.26 | +0.00 +-0.00 | +0.00 +-0.00 | +0.00 +-0.02 |
| phase | not judged | -0.02 +-0.02 | +18.68 +-0.59 | +22.90 +-0.65 | +0.68 +-0.14 | +0.00 +-0.00 | +0.23 +-0.07 |

The refusals behind it. Each cell: space was there ; search missed ; free in % ; largest gap in %.

| Trace | playcanvas | whole | bump | firstFit | bestFit | draft4 | pool | halfFit |
|---|---|---|---|---|---|---|---|---|
| khronos-real | 0/40 ; 0/40 ; 5.81 ; 1.45 | 38/40 ; 11/40 ; 22.08 ; 2.61 | 40/40 ; 40/40 ; 25.14 ; 8.86 | 0/40 ; 0/40 ; 9.49 ; 1.75 | 0/40 ; 0/40 ; 5.72 ; 1.40 | 0/40 ; n/a ; 5.72 ; 1.53 | 0/40 ; 0/40 ; 5.45 ; 1.32 | 0/40 ; 0/40 ; 6.27 ; 1.44 |
| tiles-dingo | 0/40 ; 0/40 ; 7.81 ; 0.19 | 37/40 ; 31/40 ; 18.39 ; 1.44 | 40/40 ; 40/40 ; 24.92 ; 3.30 | 0/40 ; 0/40 ; 10.86 ; 0.19 | 0/40 ; 0/40 ; 7.46 ; 0.19 | 0/40 ; n/a ; 7.48 ; 0.19 | 0/40 ; 0/40 ; 7.47 ; 0.19 | 0/40 ; 0/40 ; 11.22 ; 0.19 |
| nodeperf | 0/40 ; 0/40 ; 3.25 ; 0.12 | 33/40 ; 6/40 ; 13.63 ; 0.13 | 40/40 ; 40/40 ; 22.97 ; 0.55 | 0/40 ; 0/40 ; 9.89 ; 0.12 | 0/40 ; 0/40 ; 3.06 ; 0.12 | 3/40 ; n/a ; 3.59 ; 0.12 | 0/40 ; 0/40 ; 3.04 ; 0.12 | 0/40 ; 0/40 ; 12.87 ; 0.13 |
| phase-6M | 0/40 ; 0/40 ; 0.27 ; 0.08 | 39/40 ; 0/40 ; 41.44 ; 0.27 | 40/40 ; 40/40 ; 48.58 ; 0.85 | 0/40 ; 0/40 ; 9.66 ; 0.14 | 0/40 ; 0/40 ; 0.30 ; 0.08 | 0/40 ; n/a ; 0.72 ; 0.11 | 0/40 ; 0/40 ; 0.29 ; 0.07 | 0/40 ; 0/40 ; 4.26 ; 0.14 |
| mesh-32M | 0/40 ; 0/40 ; 1.01 ; 0.05 | 33/40 ; 6/40 ; 6.39 ; 0.16 | 40/40 ; 40/40 ; 41.70 ; 0.60 | 0/40 ; 0/40 ; 3.66 ; 0.09 | 0/40 ; 0/40 ; 0.99 ; 0.05 | 0/40 ; n/a ; 1.14 ; 0.06 | 0/40 ; 0/40 ; 1.12 ; 0.06 | 0/40 ; 0/40 ; 8.10 ; 0.12 |
| msg | 0/40 ; 0/40 ; 2.21 ; 0.45 | 38/40 ; 0/40 ; 50.31 ; 0.79 | 40/40 ; 40/40 ; 79.53 ; 6.38 | 0/40 ; 0/40 ; 14.07 ; 0.56 | 0/40 ; 0/40 ; 2.00 ; 0.43 | 0/40 ; n/a ; 2.31 ; 0.43 | 0/40 ; 0/40 ; 1.79 ; 0.42 | 0/40 ; 0/40 ; 3.62 ; 0.48 |
| repeat-prim | 0/40 ; 0/40 ; 6.75 ; 0.41 | 32/40 ; 9/40 ; 21.33 ; 0.52 | 40/40 ; 40/40 ; 27.71 ; 1.32 | 0/40 ; 0/40 ; 21.63 ; 0.42 | 0/40 ; 0/40 ; 6.12 ; 0.38 | 2/40 ; n/a ; 6.46 ; 0.39 | 0/40 ; 0/40 ; 6.08 ; 0.39 | 0/40 ; 0/40 ; 13.94 ; 0.44 |
| repeat-near | 0/40 ; 0/40 ; 7.28 ; 0.40 | 21/40 ; 9/40 ; 14.06 ; 0.48 | 40/40 ; 40/40 ; 28.85 ; 1.47 | 0/40 ; 0/40 ; 18.17 ; 0.39 | 0/40 ; 0/40 ; 6.13 ; 0.40 | 17/40 ; n/a ; 8.43 ; 0.40 | 0/40 ; 0/40 ; 7.36 ; 0.40 | 0/40 ; 0/40 ; 12.76 ; 0.40 |
| grow | 0/40 ; 0/40 ; 7.98 ; 1.21 | 28/40 ; 0/40 ; 33.71 ; 1.62 | 38/40 ; 38/40 ; 47.38 ; 2.27 | 0/40 ; 0/40 ; 12.91 ; 0.87 | 0/40 ; 0/40 ; 7.93 ; 1.29 | 0/40 ; n/a ; 9.81 ; 1.24 | 0/40 ; 0/40 ; 8.14 ; 1.23 | 0/40 ; 0/40 ; 8.00 ; 1.24 |
| khronos-156 | 0/40 ; 0/40 ; 7.12 ; 2.32 | 30/40 ; 11/40 ; 22.86 ; 4.59 | 40/40 ; 40/40 ; 24.60 ; 13.47 | 0/40 ; 0/40 ; 11.63 ; 2.85 | 0/40 ; 0/40 ; 7.27 ; 2.47 | 0/40 ; n/a ; 7.45 ; 2.48 | 0/40 ; 0/40 ; 7.20 ; 2.42 | 0/40 ; 0/40 ; 7.31 ; 2.40 |
| tiles-legion | 0/40 ; 0/40 ; 20.92 ; 3.36 | 29/40 ; 9/40 ; 27.54 ; 4.59 | 40/40 ; 40/40 ; 28.94 ; 13.27 | 0/40 ; 0/40 ; 23.14 ; 3.24 | 0/40 ; 0/40 ; 20.13 ; 3.24 | 0/40 ; n/a ; 20.21 ; 3.31 | 0/40 ; 0/40 ; 20.27 ; 3.37 | 0/40 ; 0/40 ; 23.00 ; 3.46 |
| tiles-m20 | 0/40 ; 0/40 ; 25.57 ; 6.64 | 22/40 ; 10/40 ; 28.86 ; 7.67 | 34/40 ; 34/40 ; 30.25 ; 11.54 | 0/40 ; 0/40 ; 26.98 ; 6.06 | 0/40 ; 0/40 ; 24.71 ; 6.49 | 0/40 ; n/a ; 24.71 ; 6.46 | 0/40 ; 0/40 ; 24.66 ; 6.40 | 0/40 ; 0/40 ; 25.77 ; 6.43 |
| tiles-schiphol | 0/40 ; 0/40 ; 20.30 ; 2.57 | 29/40 ; 5/40 ; 27.34 ; 3.13 | 40/40 ; 40/40 ; 28.16 ; 12.77 | 0/40 ; 0/40 ; 22.45 ; 2.64 | 0/40 ; 0/40 ; 20.26 ; 2.47 | 0/40 ; n/a ; 20.48 ; 2.63 | 0/40 ; 0/40 ; 20.47 ; 2.50 | 0/40 ; 0/40 ; 21.79 ; 2.46 |
| building | 0/40 ; 0/40 ; 20.71 ; 5.95 | 22/40 ; 1/40 ; 27.27 ; 9.77 | 29/40 ; 29/40 ; 28.61 ; 10.31 | 0/40 ; 0/40 ; 24.22 ; 5.43 | 0/40 ; 0/40 ; 20.62 ; 5.84 | 0/40 ; n/a ; 20.79 ; 6.07 | 0/40 ; 0/40 ; 20.80 ; 6.28 | 0/40 ; 0/40 ; 20.30 ; 5.82 |
| mesh | 0/40 ; 0/40 ; 0.37 ; 0.37 | 9/40 ; 8/40 ; 1.62 ; 0.43 | 32/40 ; 32/40 ; 21.77 ; 1.02 | 0/40 ; 0/40 ; 0.37 ; 0.37 | 0/40 ; 0/40 ; 0.37 ; 0.37 | 0/40 ; n/a ; 0.37 ; 0.34 | 0/40 ; 0/40 ; 0.37 ; 0.37 | 0/40 ; 0/40 ; 0.37 ; 0.37 |
| phase | 0/40 ; 0/40 ; 1.13 ; 0.65 | 35/40 ; 0/40 ; 19.82 ; 1.49 | 40/40 ; 40/40 ; 24.05 ; 2.22 | 0/40 ; 0/40 ; 1.82 ; 0.61 | 0/40 ; 0/40 ; 1.14 ; 0.69 | 0/40 ; n/a ; 1.37 ; 0.56 | 0/40 ; 0/40 ; 1.14 ; 0.68 | 0/40 ; 0/40 ; 1.36 ; 0.64 |

### Group R, unit 4 B, every fourth request aligned to 3 units (12 B)

Fill in %, mean of the seeds (least seed). Then the difference to playcanvas in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

| Trace | Label | Use | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | golden | 94.23 (85.68) reference | 77.75 (70.81) -16.48 +-0.68 worse | 74.86 (68.48) -19.37 +-0.73 worse | 90.59 (78.74) -3.65 +-0.71 worse | 94.12 (85.68) -0.11 +-0.35 tie | 94.27 (85.68) +0.04 +-0.40 tie | 92.74 (85.49) -1.49 +-0.52 tie | -1.53 +-0.43 holds |
| tiles-dingo | sizes measured, order assumed | golden | 92.25 (86.75) reference | 81.60 (72.72) -10.65 +-0.88 worse | 75.08 (70.31) -17.17 +-0.79 worse | 88.88 (85.27) -3.37 +-0.40 worse | 92.57 (86.65) +0.32 +-0.19 tie | 92.41 (87.03) +0.16 +-0.19 tie | 88.37 (81.45) -3.88 +-0.48 worse | -4.04 +-0.49 holds |
| nodeperf | sizes measured, order assumed | golden | 96.54 (95.74) reference | 86.28 (85.25) -10.26 +-0.09 worse | 77.00 (76.92) -19.54 +-0.06 worse | 89.89 (88.50) -6.66 +-0.10 worse | 96.72 (95.96) +0.18 +-0.06 tie | 96.76 (95.75) +0.22 +-0.05 tie | 86.87 (85.22) -9.67 +-0.13 worse | -9.89 +-0.14 holds |
| phase-6M | synthetic | golden | 99.58 (99.35) reference | 58.63 (53.10) -40.95 +-0.40 worse | 51.37 (46.74) -48.21 +-0.41 worse | 90.71 (84.92) -8.87 +-0.34 worse | 99.55 (99.18) -0.02 +-0.01 tie | 99.65 (99.49) +0.07 +-0.02 tie | 95.76 (87.22) -3.82 +-0.31 worse | -3.89 +-0.31 holds |
| mesh-32M | synthetic | golden | 98.97 (98.46) reference | 93.58 (83.54) -5.40 +-0.33 worse | 58.29 (56.50) -40.68 +-0.13 worse | 96.24 (92.35) -2.74 +-0.22 worse | 98.98 (98.72) +0.01 +-0.02 tie | 98.85 (97.71) -0.13 +-0.03 tie | 90.66 (81.75) -8.32 +-0.59 worse | -8.19 +-0.58 holds |
| msg | synthetic | golden | 97.51 (95.70) reference | 49.72 (42.74) -47.78 +-0.59 worse | 20.46 (15.86) -77.04 +-0.40 worse | 86.02 (82.31) -11.48 +-0.29 worse | 97.77 (95.98) +0.26 +-0.13 tie | 98.16 (97.20) +0.66 +-0.12 better | 96.41 (94.26) -1.10 +-0.13 worse | -1.75 +-0.12 holds |
| repeat-prim | synthetic | golden | 92.88 (90.04) reference | 78.40 (74.05) -14.48 +-0.45 worse | 72.25 (71.73) -20.63 +-0.18 worse | 78.53 (76.61) -14.36 +-0.21 worse | 93.82 (91.05) +0.93 +-0.20 better | 92.57 (89.57) -0.31 +-0.17 tie | 84.57 (82.59) -8.31 +-0.21 worse | -8.00 +-0.22 holds |
| repeat-near | synthetic | golden | 92.63 (91.04) reference | 85.23 (79.42) -7.40 +-0.47 worse | 71.14 (70.87) -21.49 +-0.13 worse | 81.78 (79.57) -10.85 +-0.19 worse | 93.51 (91.76) +0.88 +-0.16 better | 91.97 (88.45) -0.66 +-0.18 worse | 83.97 (80.76) -8.67 +-0.24 worse | -8.00 +-0.28 holds |
| grow | synthetic | golden | 90.71 (85.03) reference | 66.03 (63.73) -24.68 +-0.35 worse | 52.56 (51.10) -38.15 +-0.32 worse | 86.87 (83.60) -3.84 +-0.32 worse | 90.78 (86.07) +0.06 +-0.10 tie | 90.84 (85.03) +0.13 +-0.11 tie | 90.46 (85.03) -0.25 +-0.16 tie | -0.38 +-0.12 holds |
| khronos-156 | sizes measured, order assumed | fill | 92.77 (74.46) reference | 77.13 (61.58) -15.64 +-1.13 VOID | 75.40 (60.61) -17.37 +-1.46 VOID | 88.32 (74.46) -4.45 +-0.96 VOID | 92.37 (74.46) -0.40 +-0.49 VOID | 92.47 (74.46) -0.30 +-0.42 VOID | 92.11 (74.46) -0.66 +-0.57 VOID | -0.36 +-0.58 VOID |
| tiles-legion | sizes measured, order assumed | fill | 79.01 (73.74) reference | 72.37 (69.26) -6.64 +-0.48 worse | 71.06 (67.68) -7.96 +-0.48 worse | 76.81 (72.64) -2.20 +-0.46 worse | 79.61 (75.46) +0.59 +-0.47 tie | 79.63 (75.93) +0.62 +-0.48 tie | 76.64 (71.45) -2.38 +-0.50 worse | -3.00 +-0.48 holds |
| tiles-m20 | sizes measured, order assumed | fill | 74.31 (69.30) reference | 71.09 (66.61) -3.22 +-0.50 VOID | 69.75 (62.67) -4.55 +-0.69 VOID | 73.02 (67.74) -1.29 +-0.52 VOID | 75.00 (69.30) +0.69 +-0.34 VOID | 75.17 (69.30) +0.86 +-0.39 VOID | 74.12 (68.55) -0.18 +-0.51 VOID | -1.05 +-0.41 VOID |
| tiles-schiphol | sizes measured, order assumed | fill | 79.32 (74.42) reference | 72.66 (71.01) -6.66 +-0.38 VOID | 71.84 (69.68) -7.48 +-0.42 VOID | 77.52 (74.25) -1.80 +-0.42 VOID | 79.45 (74.42) +0.13 +-0.39 VOID | 79.65 (74.80) +0.33 +-0.41 VOID | 78.44 (74.89) -0.87 +-0.42 VOID | -1.21 +-0.43 VOID |
| building | sizes measured, order assumed | no verdict: 40 seeds hardly separate anybody here; it stands for the overhead only | 79.00 (72.28) reference | 73.02 (64.21) -5.98 +-0.84 | 71.38 (60.59) -7.62 +-0.80 | 75.80 (65.93) -3.20 +-0.49 | 79.30 (72.28) +0.30 +-0.42 | 79.22 (72.28) +0.22 +-0.41 | 80.39 (72.28) +1.39 +-0.60 | not judged |
| mesh | synthetic | no verdict: too few blocks at this old size | 99.62 (98.88) reference | 98.33 (97.46) -1.29 +-0.09 | 78.20 (75.14) -21.42 +-0.27 | 99.62 (98.88) +0.00 +-0.00 | 99.62 (98.88) +0.00 +-0.00 | 99.63 (98.88) +0.02 +-0.01 | 99.63 (98.88) +0.02 +-0.01 | not judged |
| phase | synthetic | no verdict: too few blocks at this old size | 98.75 (97.44) reference | 80.12 (69.69) -18.63 +-0.59 | 75.84 (64.71) -22.91 +-0.64 | 98.09 (96.28) -0.66 +-0.12 | 98.77 (97.44) +0.01 +-0.01 | 98.82 (97.44) +0.07 +-0.03 | 98.62 (96.28) -0.14 +-0.08 | not judged |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | playcanvas | whole | bump | firstFit | bestFit |
|---|---|---|---|---|---|---|
| khronos-real | holds | +0.04 +-0.40 tie | +16.52 +-0.72 better | +19.41 +-0.68 better | +3.69 +-0.70 better | +0.15 +-0.25 tie |
| tiles-dingo | holds | +0.16 +-0.19 tie | +10.81 +-0.86 better | +17.33 +-0.81 better | +3.53 +-0.42 better | -0.16 +-0.12 tie |
| nodeperf | holds | +0.22 +-0.05 tie | +10.48 +-0.09 better | +19.76 +-0.07 better | +6.88 +-0.11 better | +0.04 +-0.06 tie |
| phase-6M | holds | +0.07 +-0.02 tie | +41.02 +-0.40 better | +48.28 +-0.41 better | +8.94 +-0.34 better | +0.09 +-0.02 tie |
| mesh-32M | holds | -0.13 +-0.03 tie | +5.27 +-0.33 better | +40.56 +-0.12 better | +2.61 +-0.22 better | -0.13 +-0.03 tie |
| msg | holds | +0.66 +-0.12 better | +48.44 +-0.60 better | +77.70 +-0.41 better | +12.14 +-0.27 better | +0.39 +-0.11 tie |
| repeat-prim | holds | -0.31 +-0.17 tie | +14.17 +-0.41 better | +20.32 +-0.18 better | +14.05 +-0.26 better | -1.24 +-0.22 worse |
| repeat-near | holds | -0.66 +-0.18 worse | +6.74 +-0.51 better | +20.83 +-0.18 better | +10.19 +-0.24 better | -1.54 +-0.19 worse |
| grow | holds | +0.13 +-0.11 tie | +24.81 +-0.35 better | +38.29 +-0.33 better | +3.97 +-0.34 better | +0.07 +-0.15 tie |
| khronos-156 | VOID | -0.30 +-0.42 | +15.34 +-1.34 | +17.07 +-1.57 | +4.15 +-0.95 | +0.10 +-0.26 |
| tiles-legion | holds | +0.62 +-0.48 tie | +7.26 +-0.46 better | +8.58 +-0.47 better | +2.82 +-0.59 better | +0.03 +-0.36 tie |
| tiles-m20 | VOID | +0.86 +-0.39 | +4.08 +-0.55 | +5.42 +-0.73 | +2.15 +-0.42 | +0.17 +-0.31 |
| tiles-schiphol | VOID | +0.33 +-0.41 | +6.99 +-0.42 | +7.81 +-0.38 | +2.13 +-0.35 | +0.20 +-0.25 |
| building | not judged | +0.22 +-0.41 | +6.20 +-0.89 | +7.85 +-0.75 | +3.43 +-0.57 | -0.07 +-0.10 |
| mesh | not judged | +0.02 +-0.01 | +1.30 +-0.09 | +21.43 +-0.28 | +0.02 +-0.01 | +0.02 +-0.01 |
| phase | not judged | +0.07 +-0.03 | +18.70 +-0.59 | +22.98 +-0.65 | +0.73 +-0.13 | +0.06 +-0.03 |

pool and halfFit align inside the module: nobody pads for them, and what they skip in front stays free. For them the third number below means that a free range of n + stride - 1 units was there.

The refusals behind it. Each cell: space was there ; search missed ; search missed what the adapter asked for, padding included ; refused request was an aligned one ; free in % ; largest gap in %.

| Trace | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|
| khronos-real | 1/40 ; 1/40 ; 0/40 ; 11/40 ; 5.77 ; 1.46 | 39/40 ; 12/40 ; 12/40 ; 5/40 ; 22.25 ; 2.60 | 40/40 ; 40/40 ; 40/40 ; 6/40 ; 25.14 ; 8.86 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 9.41 ; 1.68 | 1/40 ; 1/40 ; 0/40 ; 9/40 ; 5.88 ; 1.62 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 5.73 ; 1.54 | 5/40 ; 5/40 ; 4/40 ; 13/40 ; 7.26 ; 1.73 |
| tiles-dingo | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 7.75 ; 0.19 | 37/40 ; 31/40 ; 31/40 ; 12/40 ; 18.40 ; 1.40 | 40/40 ; 40/40 ; 40/40 ; 9/40 ; 24.92 ; 3.30 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 11.12 ; 0.19 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 7.43 ; 0.19 | 1/40 ; 1/40 ; 1/40 ; 12/40 ; 7.59 ; 0.19 | 10/40 ; 10/40 ; 10/40 ; 16/40 ; 11.63 ; 0.22 |
| nodeperf | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 3.46 ; 0.12 | 29/40 ; 4/40 ; 3/40 ; 9/40 ; 13.72 ; 0.13 | 40/40 ; 40/40 ; 40/40 ; 4/40 ; 23.00 ; 0.55 | 1/40 ; 0/40 ; 0/40 ; 7/40 ; 10.11 ; 0.12 | 3/40 ; 2/40 ; 0/40 ; 8/40 ; 3.28 ; 0.12 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 3.24 ; 0.12 | 18/40 ; 18/40 ; 18/40 ; 18/40 ; 13.13 ; 0.14 |
| phase-6M | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 0.42 ; 0.10 | 39/40 ; 0/40 ; 0/40 ; 14/40 ; 41.37 ; 0.27 | 40/40 ; 40/40 ; 40/40 ; 9/40 ; 48.63 ; 0.85 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 9.29 ; 0.14 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 0.45 ; 0.09 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 0.35 ; 0.08 | 2/40 ; 2/40 ; 2/40 ; 8/40 ; 4.24 ; 0.16 |
| mesh-32M | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 1.03 ; 0.05 | 33/40 ; 5/40 ; 5/40 ; 13/40 ; 6.42 ; 0.16 | 40/40 ; 40/40 ; 40/40 ; 14/40 ; 41.71 ; 0.60 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 3.76 ; 0.09 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 1.02 ; 0.05 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 1.15 ; 0.06 | 17/40 ; 17/40 ; 17/40 ; 27/40 ; 9.34 ; 0.15 |
| msg | 1/40 ; 1/40 ; 0/40 ; 8/40 ; 2.49 ; 0.50 | 38/40 ; 4/40 ; 4/40 ; 11/40 ; 50.28 ; 0.85 | 40/40 ; 40/40 ; 40/40 ; 11/40 ; 79.54 ; 6.39 | 1/40 ; 0/40 ; 0/40 ; 13/40 ; 13.98 ; 0.56 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 2.23 ; 0.47 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 1.84 ; 0.41 | 2/40 ; 2/40 ; 2/40 ; 4/40 ; 3.59 ; 0.42 |
| repeat-prim | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 7.12 ; 0.42 | 36/40 ; 3/40 ; 3/40 ; 1/40 ; 21.60 ; 0.50 | 40/40 ; 40/40 ; 40/40 ; 3/40 ; 27.75 ; 1.32 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 21.47 ; 0.42 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 6.18 ; 0.42 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 7.43 ; 0.40 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 15.43 ; 0.44 |
| repeat-near | 3/40 ; 1/40 ; 0/40 ; 12/40 ; 7.37 ; 0.40 | 28/40 ; 12/40 ; 9/40 ; 22/40 ; 14.77 ; 0.52 | 40/40 ; 40/40 ; 40/40 ; 14/40 ; 28.86 ; 1.47 | 1/40 ; 1/40 ; 0/40 ; 9/40 ; 18.22 ; 0.39 | 6/40 ; 3/40 ; 0/40 ; 15/40 ; 6.49 ; 0.40 | 9/40 ; 9/40 ; 7/40 ; 16/40 ; 8.03 ; 0.40 | 39/40 ; 39/40 ; 39/40 ; 39/40 ; 16.03 ; 0.61 |
| grow | 1/40 ; 1/40 ; 0/40 ; 9/40 ; 9.29 ; 1.49 | 27/40 ; 0/40 ; 0/40 ; 8/40 ; 33.97 ; 1.59 | 38/40 ; 38/40 ; 38/40 ; 11/40 ; 47.44 ; 2.28 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 13.13 ; 0.90 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 9.22 ; 1.44 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 9.16 ; 1.40 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 9.54 ; 1.26 |
| khronos-156 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 7.23 ; 2.34 | 30/40 ; 11/40 ; 11/40 ; 8/40 ; 22.87 ; 4.60 | 40/40 ; 40/40 ; 40/40 ; 13/40 ; 24.60 ; 13.47 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 11.68 ; 2.90 | 1/40 ; 1/40 ; 0/40 ; 15/40 ; 7.63 ; 2.49 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 7.53 ; 2.32 | 1/40 ; 1/40 ; 1/40 ; 16/40 ; 7.89 ; 2.69 |
| tiles-legion | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 20.99 ; 3.43 | 28/40 ; 9/40 ; 9/40 ; 10/40 ; 27.63 ; 4.54 | 40/40 ; 40/40 ; 40/40 ; 10/40 ; 28.94 ; 13.27 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 23.19 ; 3.22 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 20.39 ; 3.29 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 20.37 ; 3.40 | 6/40 ; 6/40 ; 6/40 ; 12/40 ; 23.36 ; 3.64 |
| tiles-m20 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 25.69 ; 6.74 | 22/40 ; 11/40 ; 11/40 ; 15/40 ; 28.91 ; 7.81 | 34/40 ; 34/40 ; 34/40 ; 4/40 ; 30.25 ; 11.54 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 26.98 ; 6.06 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 25.00 ; 6.53 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 24.83 ; 6.44 | 2/40 ; 2/40 ; 2/40 ; 9/40 ; 25.88 ; 6.57 |
| tiles-schiphol | 1/40 ; 0/40 ; 0/40 ; 9/40 ; 20.68 ; 2.50 | 29/40 ; 6/40 ; 6/40 ; 9/40 ; 27.34 ; 3.11 | 40/40 ; 40/40 ; 40/40 ; 15/40 ; 28.16 ; 12.77 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 22.48 ; 2.62 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 20.55 ; 2.55 | 0/40 ; 0/40 ; 0/40 ; 4/40 ; 20.35 ; 2.52 | 2/40 ; 2/40 ; 2/40 ; 12/40 ; 21.56 ; 2.50 |
| building | 0/40 ; 0/40 ; 0/40 ; 1/40 ; 21.00 ; 6.02 | 24/40 ; 1/40 ; 1/40 ; 1/40 ; 26.98 ; 9.62 | 29/40 ; 29/40 ; 29/40 ; 2/40 ; 28.62 ; 10.30 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 24.20 ; 5.28 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.70 ; 5.94 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.78 ; 6.24 | 0/40 ; 0/40 ; 0/40 ; 3/40 ; 19.61 ; 5.22 |
| mesh | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 0.38 ; 0.37 | 9/40 ; 8/40 ; 8/40 ; 9/40 ; 1.67 ; 0.46 | 31/40 ; 31/40 ; 31/40 ; 15/40 ; 21.80 ; 1.03 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 0.38 ; 0.37 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 0.38 ; 0.37 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.36 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.36 |
| phase | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 1.25 ; 0.67 | 35/40 ; 0/40 ; 0/40 ; 7/40 ; 19.88 ; 1.49 | 40/40 ; 40/40 ; 40/40 ; 11/40 ; 24.16 ; 2.22 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 1.91 ; 0.60 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 1.23 ; 0.66 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 1.18 ; 0.67 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 1.38 ; 0.60 |

### Group R, unit 4 B, every fourth request aligned to 6 units (24 B)

Fill in %, mean of the seeds (least seed). Then the difference to playcanvas in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

| Trace | Label | Use | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | golden | 94.09 (85.68) reference | 77.76 (70.81) -16.33 +-0.68 VOID | 74.86 (68.48) -19.23 +-0.76 VOID | 90.57 (78.74) -3.52 +-0.74 VOID | 94.50 (85.68) +0.42 +-0.51 VOID | 94.24 (85.68) +0.15 +-0.48 VOID | 93.33 (85.49) -0.76 +-0.57 VOID | -0.91 +-0.48 VOID |
| tiles-dingo | sizes measured, order assumed | golden | 92.08 (86.67) reference | 81.61 (72.72) -10.47 +-0.87 worse | 75.08 (70.31) -17.00 +-0.78 worse | 88.88 (85.25) -3.20 +-0.40 worse | 92.47 (86.88) +0.39 +-0.29 tie | 92.63 (88.55) +0.55 +-0.37 tie | 88.14 (81.45) -3.94 +-0.51 worse | -4.49 +-0.52 holds |
| nodeperf | sizes measured, order assumed | golden | 96.44 (95.31) reference | 86.27 (84.15) -10.18 +-0.10 worse | 76.98 (76.91) -19.46 +-0.07 worse | 89.87 (88.43) -6.58 +-0.11 worse | 96.52 (95.71) +0.08 +-0.05 tie | 96.67 (95.75) +0.23 +-0.05 tie | 86.59 (84.98) -9.85 +-0.15 worse | -10.08 +-0.14 holds |
| phase-6M | synthetic | golden | 99.38 (99.07) reference | 58.69 (53.19) -40.69 +-0.40 worse | 51.35 (46.73) -48.04 +-0.41 worse | 90.21 (84.64) -9.17 +-0.36 worse | 99.34 (99.07) -0.04 +-0.01 tie | 99.52 (99.17) +0.14 +-0.02 tie | 95.49 (88.15) -3.89 +-0.33 worse | -4.03 +-0.33 holds |
| mesh-32M | synthetic | golden | 98.96 (98.51) reference | 93.73 (89.57) -5.23 +-0.22 worse | 58.26 (56.50) -40.70 +-0.13 worse | 96.21 (91.10) -2.74 +-0.22 worse | 98.97 (98.69) +0.01 +-0.02 tie | 98.86 (98.46) -0.10 +-0.02 tie | 91.17 (82.25) -7.79 +-0.57 worse | -7.70 +-0.57 holds |
| msg | synthetic | golden | 97.43 (96.01) reference | 49.25 (41.51) -48.18 +-0.56 worse | 20.42 (15.58) -77.01 +-0.43 worse | 85.85 (81.35) -11.58 +-0.31 worse | 97.69 (96.27) +0.25 +-0.11 tie | 97.86 (96.35) +0.43 +-0.13 tie | 96.07 (93.24) -1.36 +-0.19 worse | -1.79 +-0.20 holds |
| repeat-prim | synthetic | golden | 92.80 (91.03) reference | 78.42 (74.05) -14.38 +-0.47 worse | 72.29 (71.70) -20.50 +-0.16 worse | 78.24 (76.36) -14.55 +-0.22 worse | 93.38 (89.73) +0.59 +-0.17 better | 92.27 (89.63) -0.53 +-0.17 worse | 84.25 (81.84) -8.54 +-0.20 worse | -8.02 +-0.23 holds |
| repeat-near | synthetic | golden | 92.23 (90.48) reference | 85.39 (80.84) -6.84 +-0.42 worse | 71.13 (70.87) -21.10 +-0.13 worse | 81.98 (80.07) -10.25 +-0.19 worse | 93.42 (91.40) +1.19 +-0.20 better | 92.45 (90.49) +0.22 +-0.18 tie | 83.34 (79.55) -8.89 +-0.33 worse | -9.10 +-0.35 holds |
| grow | synthetic | golden | 90.74 (85.03) reference | 65.94 (62.25) -24.80 +-0.37 VOID | 52.47 (51.10) -38.27 +-0.32 VOID | 86.80 (83.60) -3.94 +-0.32 VOID | 90.61 (85.03) -0.13 +-0.08 VOID | 90.66 (85.03) -0.08 +-0.09 VOID | 90.34 (85.03) -0.40 +-0.19 VOID | -0.32 +-0.18 VOID |
| khronos-156 | sizes measured, order assumed | fill | 92.80 (74.46) reference | 77.13 (61.58) -15.66 +-1.13 VOID | 75.40 (60.61) -17.39 +-1.46 VOID | 88.32 (74.46) -4.48 +-0.96 VOID | 92.70 (74.46) -0.09 +-0.40 VOID | 92.30 (80.36) -0.49 +-0.63 VOID | 91.80 (74.46) -1.00 +-0.57 VOID | -0.50 +-0.58 VOID |
| tiles-legion | sizes measured, order assumed | fill | 78.96 (73.74) reference | 72.37 (69.26) -6.59 +-0.46 worse | 71.05 (67.68) -7.91 +-0.48 worse | 76.81 (72.64) -2.14 +-0.46 worse | 79.74 (75.46) +0.78 +-0.46 tie | 79.88 (75.93) +0.92 +-0.43 tie | 76.70 (71.45) -2.26 +-0.50 worse | -3.17 +-0.49 holds |
| tiles-m20 | sizes measured, order assumed | fill | 74.31 (69.30) reference | 71.09 (66.61) -3.22 +-0.50 VOID | 69.75 (62.67) -4.55 +-0.69 VOID | 73.02 (67.74) -1.29 +-0.52 VOID | 74.93 (69.30) +0.63 +-0.34 VOID | 75.03 (69.30) +0.72 +-0.33 VOID | 74.12 (68.55) -0.18 +-0.51 VOID | -0.90 +-0.45 VOID |
| tiles-schiphol | sizes measured, order assumed | fill | 79.97 (74.42) reference | 72.65 (71.01) -7.32 +-0.37 worse | 71.84 (69.68) -8.13 +-0.39 worse | 77.37 (74.13) -2.60 +-0.35 worse | 79.71 (74.42) -0.26 +-0.34 tie | 79.46 (74.81) -0.51 +-0.43 tie | 78.07 (74.75) -1.90 +-0.50 worse | -1.39 +-0.35 holds |
| building | sizes measured, order assumed | no verdict: 40 seeds hardly separate anybody here; it stands for the overhead only | 78.81 (72.28) reference | 73.03 (64.21) -5.78 +-0.76 | 71.20 (60.59) -7.61 +-0.74 | 75.80 (65.93) -3.01 +-0.44 | 79.30 (72.28) +0.49 +-0.29 | 79.22 (72.28) +0.41 +-0.29 | 80.12 (72.28) +1.31 +-0.60 | not judged |
| mesh | synthetic | no verdict: too few blocks at this old size | 99.63 (98.88) reference | 98.32 (97.46) -1.32 +-0.08 | 78.17 (75.14) -21.46 +-0.27 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) +0.00 +-0.00 | 99.61 (98.88) -0.02 +-0.02 | 99.61 (98.88) -0.02 +-0.02 | not judged |
| phase | synthetic | no verdict: too few blocks at this old size | 98.59 (96.28) reference | 79.98 (68.77) -18.61 +-0.61 | 75.60 (64.71) -23.00 +-0.66 | 97.90 (96.28) -0.70 +-0.13 | 98.64 (97.18) +0.05 +-0.06 | 98.76 (97.44) +0.17 +-0.07 | 98.55 (97.05) -0.04 +-0.09 | not judged |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | playcanvas | whole | bump | firstFit | bestFit |
|---|---|---|---|---|---|---|
| khronos-real | VOID | +0.15 +-0.48 | +16.48 +-0.71 | +19.38 +-0.72 | +3.67 +-0.75 | -0.27 +-0.23 |
| tiles-dingo | holds | +0.55 +-0.37 tie | +11.03 +-0.81 better | +17.55 +-0.71 better | +3.75 +-0.40 better | +0.16 +-0.29 tie |
| nodeperf | holds | +0.23 +-0.05 tie | +10.40 +-0.10 better | +19.69 +-0.06 better | +6.80 +-0.11 better | +0.15 +-0.06 tie |
| phase-6M | holds | +0.14 +-0.02 tie | +40.84 +-0.40 better | +48.18 +-0.42 better | +9.31 +-0.36 better | +0.18 +-0.02 tie |
| mesh-32M | holds | -0.10 +-0.02 tie | +5.14 +-0.22 better | +40.61 +-0.13 better | +2.65 +-0.21 better | -0.11 +-0.02 tie |
| msg | holds | +0.43 +-0.13 tie | +48.61 +-0.57 better | +77.44 +-0.44 better | +12.01 +-0.30 better | +0.18 +-0.11 tie |
| repeat-prim | holds | -0.53 +-0.17 worse | +13.85 +-0.44 better | +19.98 +-0.18 better | +14.03 +-0.23 better | -1.12 +-0.16 worse |
| repeat-near | holds | +0.22 +-0.18 tie | +7.06 +-0.46 better | +21.31 +-0.14 better | +10.47 +-0.19 better | -0.98 +-0.16 worse |
| grow | VOID | -0.08 +-0.09 | +24.72 +-0.38 | +38.19 +-0.32 | +3.86 +-0.34 | +0.06 +-0.11 |
| khronos-156 | VOID | -0.49 +-0.63 | +15.17 +-1.25 | +16.90 +-1.43 | +3.98 +-1.01 | -0.40 +-0.55 |
| tiles-legion | holds | +0.92 +-0.43 tie | +7.50 +-0.48 better | +8.82 +-0.48 better | +3.06 +-0.60 better | +0.13 +-0.39 tie |
| tiles-m20 | VOID | +0.72 +-0.33 | +3.94 +-0.48 | +5.27 +-0.70 | +2.01 +-0.45 | +0.09 +-0.18 |
| tiles-schiphol | holds | -0.51 +-0.43 tie | +6.81 +-0.40 better | +7.62 +-0.37 better | +2.09 +-0.40 better | -0.25 +-0.32 tie |
| building | not judged | +0.41 +-0.29 | +6.19 +-0.89 | +8.02 +-0.77 | +3.43 +-0.57 | -0.07 +-0.10 |
| mesh | not judged | -0.02 +-0.02 | +1.30 +-0.08 | +21.44 +-0.27 | -0.02 +-0.02 | -0.02 +-0.02 |
| phase | not judged | +0.17 +-0.07 | +18.78 +-0.60 | +23.17 +-0.65 | +0.87 +-0.14 | +0.12 +-0.06 |

pool and halfFit align inside the module: nobody pads for them, and what they skip in front stays free. For them the third number below means that a free range of n + stride - 1 units was there.

The refusals behind it. Each cell: space was there ; search missed ; search missed what the adapter asked for, padding included ; refused request was an aligned one ; free in % ; largest gap in %.

| Trace | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|
| khronos-real | 1/40 ; 1/40 ; 0/40 ; 10/40 ; 5.91 ; 1.56 | 39/40 ; 12/40 ; 12/40 ; 5/40 ; 22.24 ; 2.59 | 40/40 ; 40/40 ; 40/40 ; 5/40 ; 25.14 ; 8.86 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 9.43 ; 1.72 | 1/40 ; 1/40 ; 0/40 ; 8/40 ; 5.50 ; 1.46 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 5.76 ; 1.45 | 5/40 ; 5/40 ; 4/40 ; 15/40 ; 6.67 ; 1.58 |
| tiles-dingo | 1/40 ; 0/40 ; 0/40 ; 12/40 ; 7.92 ; 0.20 | 37/40 ; 31/40 ; 31/40 ; 10/40 ; 18.39 ; 1.38 | 40/40 ; 40/40 ; 40/40 ; 10/40 ; 24.92 ; 3.30 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 11.12 ; 0.19 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 7.53 ; 0.19 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 7.37 ; 0.19 | 13/40 ; 13/40 ; 13/40 ; 19/40 ; 11.86 ; 0.22 |
| nodeperf | 1/40 ; 0/40 ; 0/40 ; 6/40 ; 3.56 ; 0.12 | 28/40 ; 7/40 ; 6/40 ; 4/40 ; 13.73 ; 0.14 | 40/40 ; 40/40 ; 40/40 ; 5/40 ; 23.02 ; 0.55 | 2/40 ; 1/40 ; 0/40 ; 10/40 ; 10.13 ; 0.11 | 1/40 ; 0/40 ; 0/40 ; 6/40 ; 3.48 ; 0.12 | 0/40 ; 0/40 ; 0/40 ; 4/40 ; 3.33 ; 0.12 | 16/40 ; 16/40 ; 16/40 ; 17/40 ; 13.41 ; 0.14 |
| phase-6M | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 0.62 ; 0.09 | 38/40 ; 1/40 ; 0/40 ; 11/40 ; 41.31 ; 0.27 | 40/40 ; 40/40 ; 40/40 ; 12/40 ; 48.65 ; 0.85 | 1/40 ; 1/40 ; 0/40 ; 14/40 ; 9.79 ; 0.15 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 0.66 ; 0.11 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 0.48 ; 0.09 | 2/40 ; 2/40 ; 2/40 ; 9/40 ; 4.51 ; 0.15 |
| mesh-32M | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 1.04 ; 0.07 | 30/40 ; 4/40 ; 4/40 ; 10/40 ; 6.27 ; 0.16 | 40/40 ; 40/40 ; 40/40 ; 10/40 ; 41.74 ; 0.60 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 3.79 ; 0.10 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 1.03 ; 0.06 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 1.14 ; 0.06 | 13/40 ; 13/40 ; 13/40 ; 18/40 ; 8.83 ; 0.13 |
| msg | 0/40 ; 0/40 ; 0/40 ; 5/40 ; 2.57 ; 0.46 | 34/40 ; 3/40 ; 3/40 ; 12/40 ; 50.75 ; 0.82 | 40/40 ; 40/40 ; 40/40 ; 9/40 ; 79.58 ; 6.40 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 14.15 ; 0.54 | 1/40 ; 0/40 ; 0/40 ; 4/40 ; 2.31 ; 0.44 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 2.14 ; 0.44 | 3/40 ; 3/40 ; 3/40 ; 11/40 ; 3.93 ; 0.47 |
| repeat-prim | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 7.20 ; 0.42 | 36/40 ; 4/40 ; 4/40 ; 3/40 ; 21.58 ; 0.50 | 40/40 ; 40/40 ; 40/40 ; 5/40 ; 27.71 ; 1.32 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 21.76 ; 0.42 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 6.62 ; 0.40 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 7.73 ; 0.41 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 15.75 ; 0.43 |
| repeat-near | 5/40 ; 3/40 ; 0/40 ; 14/40 ; 7.77 ; 0.40 | 26/40 ; 9/40 ; 8/40 ; 22/40 ; 14.61 ; 0.50 | 40/40 ; 40/40 ; 40/40 ; 11/40 ; 28.87 ; 1.47 | 5/40 ; 3/40 ; 0/40 ; 18/40 ; 18.02 ; 0.39 | 3/40 ; 2/40 ; 0/40 ; 13/40 ; 6.58 ; 0.40 | 5/40 ; 5/40 ; 4/40 ; 18/40 ; 7.55 ; 0.40 | 39/40 ; 39/40 ; 39/40 ; 39/40 ; 16.66 ; 0.63 |
| grow | 1/40 ; 1/40 ; 0/40 ; 10/40 ; 9.26 ; 1.51 | 25/40 ; 0/40 ; 0/40 ; 8/40 ; 34.06 ; 1.62 | 38/40 ; 38/40 ; 38/40 ; 6/40 ; 47.53 ; 2.28 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 13.20 ; 0.88 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 9.39 ; 1.50 | 1/40 ; 1/40 ; 1/40 ; 9/40 ; 9.34 ; 1.25 | 2/40 ; 2/40 ; 2/40 ; 16/40 ; 9.66 ; 1.22 |
| khronos-156 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 7.20 ; 2.34 | 30/40 ; 11/40 ; 11/40 ; 7/40 ; 22.87 ; 4.60 | 40/40 ; 40/40 ; 40/40 ; 13/40 ; 24.60 ; 13.47 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 11.68 ; 2.90 | 0/40 ; 0/40 ; 0/40 ; 16/40 ; 7.30 ; 2.39 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 7.70 ; 2.31 | 1/40 ; 1/40 ; 1/40 ; 14/40 ; 8.20 ; 2.32 |
| tiles-legion | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 21.04 ; 3.34 | 28/40 ; 9/40 ; 9/40 ; 10/40 ; 27.63 ; 4.54 | 40/40 ; 40/40 ; 40/40 ; 10/40 ; 28.95 ; 13.27 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 23.19 ; 3.22 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 20.26 ; 3.33 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 20.12 ; 3.16 | 6/40 ; 6/40 ; 6/40 ; 12/40 ; 23.30 ; 3.68 |
| tiles-m20 | 1/40 ; 0/40 ; 0/40 ; 10/40 ; 25.69 ; 6.73 | 22/40 ; 11/40 ; 11/40 ; 15/40 ; 28.91 ; 7.81 | 34/40 ; 34/40 ; 34/40 ; 4/40 ; 30.25 ; 11.54 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 26.98 ; 6.06 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 25.07 ; 6.59 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 24.97 ; 6.51 | 2/40 ; 2/40 ; 2/40 ; 10/40 ; 25.88 ; 6.62 |
| tiles-schiphol | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 20.03 ; 2.48 | 29/40 ; 6/40 ; 6/40 ; 10/40 ; 27.35 ; 3.09 | 40/40 ; 40/40 ; 40/40 ; 13/40 ; 28.16 ; 12.77 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 22.63 ; 2.63 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 20.29 ; 2.55 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 20.54 ; 2.40 | 7/40 ; 7/40 ; 7/40 ; 17/40 ; 21.93 ; 2.84 |
| building | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 21.19 ; 6.14 | 24/40 ; 1/40 ; 1/40 ; 1/40 ; 26.97 ; 9.60 | 29/40 ; 29/40 ; 29/40 ; 1/40 ; 28.80 ; 10.29 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 24.20 ; 5.17 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.70 ; 5.87 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.78 ; 6.14 | 0/40 ; 0/40 ; 0/40 ; 2/40 ; 19.88 ; 5.31 |
| mesh | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.34 | 8/40 ; 7/40 ; 7/40 ; 9/40 ; 1.68 ; 0.45 | 31/40 ; 31/40 ; 31/40 ; 14/40 ; 21.83 ; 1.03 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.34 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.34 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 0.39 ; 0.37 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 0.39 ; 0.37 |
| phase | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 1.41 ; 0.60 | 34/40 ; 0/40 ; 0/40 ; 7/40 ; 20.02 ; 1.50 | 40/40 ; 40/40 ; 40/40 ; 8/40 ; 24.40 ; 2.22 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 2.10 ; 0.59 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 1.36 ; 0.59 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 1.24 ; 0.64 | 1/40 ; 1/40 ; 1/40 ; 9/40 ; 1.45 ; 0.58 |

### Group R, unit 4 B, every fourth request aligned to 12 units (48 B)

Fill in %, mean of the seeds (least seed). Then the difference to playcanvas in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

| Trace | Label | Use | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | golden | 94.12 (85.68) reference | 77.75 (70.81) -16.36 +-0.69 VOID | 74.86 (68.48) -19.26 +-0.77 VOID | 90.77 (78.74) -3.34 +-0.71 VOID | 94.26 (85.68) +0.14 +-0.49 VOID | 93.19 (85.52) -0.93 +-0.66 VOID | 92.80 (82.47) -1.32 +-0.62 VOID | -0.39 +-0.55 VOID |
| tiles-dingo | sizes measured, order assumed | golden | 92.51 (87.69) reference | 81.61 (72.61) -10.91 +-0.87 worse | 75.08 (70.29) -17.44 +-0.79 worse | 89.01 (85.25) -3.50 +-0.42 worse | 92.54 (88.32) +0.03 +-0.14 tie | 91.85 (86.62) -0.66 +-0.36 tie | 87.99 (82.42) -4.52 +-0.53 worse | -3.86 +-0.48 holds |
| nodeperf | sizes measured, order assumed | golden | 95.93 (94.99) reference | 86.03 (82.13) -9.90 +-0.15 worse | 76.94 (76.85) -18.99 +-0.07 worse | 89.46 (88.58) -6.48 +-0.10 worse | 96.18 (94.99) +0.24 +-0.06 tie | 96.52 (95.81) +0.59 +-0.07 better | 86.58 (84.57) -9.35 +-0.14 worse | -9.94 +-0.14 holds |
| phase-6M | synthetic | golden | 98.99 (98.77) reference | 58.44 (52.83) -40.55 +-0.41 worse | 51.21 (46.31) -47.78 +-0.42 worse | 89.92 (82.80) -9.07 +-0.34 worse | 98.95 (98.76) -0.04 +-0.01 tie | 99.33 (99.07) +0.34 +-0.02 tie | 95.37 (87.22) -3.62 +-0.33 worse | -3.97 +-0.33 holds |
| mesh-32M | synthetic | golden | 98.93 (98.64) reference | 93.65 (89.67) -5.28 +-0.23 worse | 58.18 (56.54) -40.74 +-0.13 worse | 96.07 (91.84) -2.86 +-0.21 worse | 98.93 (98.72) +0.00 +-0.02 tie | 98.87 (98.68) -0.06 +-0.02 tie | 91.11 (79.27) -7.81 +-0.66 worse | -7.75 +-0.66 holds |
| msg | synthetic | golden | 97.01 (95.65) reference | 49.24 (41.85) -47.77 +-0.64 worse | 20.15 (15.51) -76.86 +-0.42 worse | 84.99 (79.17) -12.02 +-0.34 worse | 97.15 (96.12) +0.14 +-0.09 tie | 97.64 (96.55) +0.64 +-0.11 better | 95.94 (94.13) -1.07 +-0.16 worse | -1.70 +-0.15 holds |
| repeat-prim | synthetic | golden | 92.58 (89.25) reference | 78.11 (74.01) -14.48 +-0.39 worse | 72.23 (71.68) -20.35 +-0.21 worse | 78.13 (76.20) -14.45 +-0.26 worse | 93.17 (90.04) +0.59 +-0.18 better | 91.85 (89.25) -0.73 +-0.19 worse | 83.77 (82.11) -8.81 +-0.24 worse | -8.08 +-0.25 holds |
| repeat-near | synthetic | golden | 92.17 (89.16) reference | 85.04 (79.18) -7.13 +-0.47 worse | 71.13 (70.88) -21.04 +-0.15 worse | 81.34 (78.75) -10.83 +-0.25 worse | 93.26 (91.30) +1.09 +-0.17 better | 92.32 (87.26) +0.15 +-0.20 tie | 83.03 (80.00) -9.14 +-0.28 worse | -9.29 +-0.30 holds |
| grow | synthetic | golden | 90.71 (85.03) reference | 65.81 (62.25) -24.90 +-0.37 VOID | 52.34 (51.10) -38.37 +-0.31 VOID | 86.88 (83.60) -3.83 +-0.32 VOID | 90.66 (85.03) -0.04 +-0.11 VOID | 90.64 (85.03) -0.07 +-0.13 VOID | 90.31 (85.03) -0.40 +-0.13 VOID | -0.33 +-0.18 VOID |
| khronos-156 | sizes measured, order assumed | fill | 92.80 (74.46) reference | 77.13 (61.58) -15.66 +-1.13 VOID | 75.27 (60.61) -17.52 +-1.45 VOID | 88.32 (74.46) -4.48 +-0.96 VOID | 92.53 (74.46) -0.27 +-0.44 VOID | 91.23 (74.46) -1.57 +-0.74 VOID | 89.68 (74.46) -3.12 +-0.86 VOID | -1.55 +-0.85 VOID |
| tiles-legion | sizes measured, order assumed | fill | 79.10 (73.74) reference | 72.37 (69.26) -6.72 +-0.49 worse | 71.16 (68.97) -7.93 +-0.48 worse | 76.85 (72.64) -2.25 +-0.45 worse | 79.57 (75.46) +0.47 +-0.45 tie | 79.96 (75.93) +0.86 +-0.44 tie | 76.79 (71.45) -2.31 +-0.51 worse | -3.17 +-0.49 holds |
| tiles-m20 | sizes measured, order assumed | fill | 74.35 (69.30) reference | 71.09 (66.61) -3.26 +-0.51 VOID | 69.75 (62.67) -4.60 +-0.70 VOID | 73.02 (67.74) -1.33 +-0.53 VOID | 74.93 (69.30) +0.58 +-0.34 VOID | 75.01 (69.30) +0.66 +-0.33 VOID | 74.01 (68.55) -0.34 +-0.52 VOID | -1.00 +-0.45 VOID |
| tiles-schiphol | sizes measured, order assumed | fill | 79.65 (74.42) reference | 72.64 (71.01) -7.01 +-0.39 worse | 71.80 (69.68) -7.85 +-0.38 worse | 77.27 (74.25) -2.38 +-0.36 worse | 79.67 (74.81) +0.02 +-0.39 tie | 79.64 (74.42) -0.01 +-0.41 tie | 78.12 (74.52) -1.53 +-0.42 worse | -1.52 +-0.49 holds |
| building | sizes measured, order assumed | no verdict: 40 seeds hardly separate anybody here; it stands for the overhead only | 79.99 (72.28) reference | 72.91 (64.21) -7.07 +-0.99 | 71.07 (60.59) -8.92 +-0.89 | 75.80 (65.93) -4.19 +-0.77 | 79.52 (72.28) -0.47 +-0.61 | 79.31 (72.28) -0.68 +-0.57 | 80.10 (72.28) +0.11 +-0.62 | not judged |
| mesh | synthetic | no verdict: too few blocks at this old size | 99.63 (98.88) reference | 98.31 (97.35) -1.32 +-0.09 | 78.16 (75.14) -21.47 +-0.28 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) +0.00 +-0.00 | 99.63 (98.88) -0.00 +-0.01 | 99.63 (98.88) -0.00 +-0.01 | not judged |
| phase | synthetic | no verdict: too few blocks at this old size | 98.29 (96.45) reference | 79.80 (68.77) -18.49 +-0.60 | 75.22 (64.91) -23.07 +-0.68 | 97.35 (95.40) -0.94 +-0.14 | 98.29 (96.45) -0.00 +-0.04 | 98.65 (97.18) +0.35 +-0.09 | 98.36 (96.93) +0.07 +-0.10 | not judged |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | playcanvas | whole | bump | firstFit | bestFit |
|---|---|---|---|---|---|---|
| khronos-real | VOID | -0.93 +-0.66 | +15.44 +-0.68 | +18.33 +-0.71 | +2.42 +-0.70 | -1.07 +-0.53 |
| tiles-dingo | holds | -0.66 +-0.36 tie | +10.24 +-0.81 better | +16.78 +-0.72 better | +2.84 +-0.34 better | -0.69 +-0.35 tie |
| nodeperf | holds | +0.59 +-0.07 better | +10.49 +-0.13 better | +19.58 +-0.07 better | +7.06 +-0.09 better | +0.34 +-0.05 tie |
| phase-6M | holds | +0.34 +-0.02 tie | +40.89 +-0.41 better | +48.13 +-0.42 better | +9.42 +-0.34 better | +0.38 +-0.02 tie |
| mesh-32M | holds | -0.06 +-0.02 tie | +5.22 +-0.23 better | +40.68 +-0.13 better | +2.80 +-0.21 better | -0.07 +-0.01 tie |
| msg | holds | +0.64 +-0.11 better | +48.40 +-0.66 better | +77.50 +-0.41 better | +12.65 +-0.33 better | +0.49 +-0.11 tie |
| repeat-prim | holds | -0.73 +-0.19 worse | +13.74 +-0.37 better | +19.62 +-0.19 better | +13.72 +-0.26 better | -1.32 +-0.22 worse |
| repeat-near | holds | +0.15 +-0.20 tie | +7.27 +-0.43 better | +21.19 +-0.21 better | +10.98 +-0.27 better | -0.95 +-0.23 worse |
| grow | VOID | -0.07 +-0.13 | +24.84 +-0.35 | +38.30 +-0.31 | +3.76 +-0.32 | -0.02 +-0.14 |
| khronos-156 | VOID | -1.57 +-0.74 | +14.10 +-1.35 | +15.96 +-1.58 | +2.92 +-1.00 | -1.30 +-0.72 |
| tiles-legion | holds | +0.86 +-0.44 tie | +7.59 +-0.50 better | +8.80 +-0.52 better | +3.11 +-0.61 better | +0.39 +-0.38 tie |
| tiles-m20 | VOID | +0.66 +-0.33 | +3.92 +-0.48 | +5.26 +-0.69 | +1.99 +-0.45 | +0.08 +-0.18 |
| tiles-schiphol | holds | -0.01 +-0.41 tie | +7.01 +-0.45 better | +7.84 +-0.42 better | +2.37 +-0.41 better | -0.03 +-0.30 tie |
| building | not judged | -0.68 +-0.57 | +6.39 +-0.90 | +8.24 +-0.77 | +3.51 +-0.59 | -0.21 +-0.22 |
| mesh | not judged | -0.00 +-0.01 | +1.32 +-0.09 | +21.47 +-0.28 | -0.00 +-0.01 | -0.00 +-0.01 |
| phase | not judged | +0.35 +-0.09 | +18.85 +-0.59 | +23.42 +-0.67 | +1.30 +-0.13 | +0.36 +-0.10 |

pool and halfFit align inside the module: nobody pads for them, and what they skip in front stays free. For them the third number below means that a free range of n + stride - 1 units was there.

The refusals behind it. Each cell: space was there ; search missed ; search missed what the adapter asked for, padding included ; refused request was an aligned one ; free in % ; largest gap in %.

| Trace | playcanvas | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|
| khronos-real | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 5.88 ; 1.58 | 39/40 ; 12/40 ; 12/40 ; 5/40 ; 22.25 ; 2.61 | 40/40 ; 40/40 ; 40/40 ; 5/40 ; 25.14 ; 8.86 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 9.23 ; 1.66 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 5.74 ; 1.57 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 6.81 ; 1.63 | 4/40 ; 4/40 ; 4/40 ; 16/40 ; 7.20 ; 1.46 |
| tiles-dingo | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 7.49 ; 0.19 | 37/40 ; 31/40 ; 31/40 ; 9/40 ; 18.39 ; 1.43 | 40/40 ; 40/40 ; 40/40 ; 9/40 ; 24.92 ; 3.30 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 10.99 ; 0.19 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 7.46 ; 0.19 | 1/40 ; 1/40 ; 1/40 ; 12/40 ; 8.15 ; 0.19 | 9/40 ; 9/40 ; 9/40 ; 17/40 ; 12.01 ; 0.21 |
| nodeperf | 2/40 ; 0/40 ; 0/40 ; 10/40 ; 4.07 ; 0.12 | 28/40 ; 10/40 ; 9/40 ; 12/40 ; 13.97 ; 0.14 | 40/40 ; 40/40 ; 40/40 ; 6/40 ; 23.06 ; 0.55 | 2/40 ; 1/40 ; 0/40 ; 10/40 ; 10.54 ; 0.12 | 4/40 ; 0/40 ; 0/40 ; 8/40 ; 3.82 ; 0.12 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 3.48 ; 0.12 | 17/40 ; 17/40 ; 16/40 ; 17/40 ; 13.42 ; 0.14 |
| phase-6M | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 1.01 ; 0.09 | 38/40 ; 0/40 ; 0/40 ; 12/40 ; 41.56 ; 0.27 | 40/40 ; 40/40 ; 40/40 ; 12/40 ; 48.79 ; 0.85 | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 10.08 ; 0.14 | 1/40 ; 1/40 ; 0/40 ; 11/40 ; 1.05 ; 0.10 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 0.67 ; 0.11 | 3/40 ; 3/40 ; 3/40 ; 15/40 ; 4.63 ; 0.15 |
| mesh-32M | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 1.07 ; 0.05 | 31/40 ; 2/40 ; 2/40 ; 9/40 ; 6.35 ; 0.16 | 40/40 ; 40/40 ; 40/40 ; 13/40 ; 41.82 ; 0.60 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 3.93 ; 0.10 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 1.07 ; 0.05 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 1.13 ; 0.05 | 17/40 ; 17/40 ; 17/40 ; 21/40 ; 8.89 ; 0.14 |
| msg | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 2.99 ; 0.44 | 39/40 ; 5/40 ; 4/40 ; 15/40 ; 50.76 ; 0.83 | 40/40 ; 40/40 ; 40/40 ; 12/40 ; 79.85 ; 6.43 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 15.01 ; 0.54 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 2.85 ; 0.45 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 2.36 ; 0.45 | 1/40 ; 1/40 ; 1/40 ; 7/40 ; 4.06 ; 0.48 |
| repeat-prim | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 7.42 ; 0.41 | 33/40 ; 5/40 ; 5/40 ; 0/40 ; 21.89 ; 0.50 | 40/40 ; 40/40 ; 40/40 ; 3/40 ; 27.77 ; 1.31 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 21.87 ; 0.42 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 6.83 ; 0.39 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 8.15 ; 0.40 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 16.23 ; 0.43 |
| repeat-near | 9/40 ; 3/40 ; 0/40 ; 14/40 ; 7.83 ; 0.40 | 28/40 ; 10/40 ; 7/40 ; 18/40 ; 14.96 ; 0.53 | 40/40 ; 40/40 ; 40/40 ; 6/40 ; 28.87 ; 1.45 | 5/40 ; 2/40 ; 0/40 ; 14/40 ; 18.66 ; 0.39 | 12/40 ; 5/40 ; 0/40 ; 17/40 ; 6.74 ; 0.40 | 2/40 ; 2/40 ; 2/40 ; 16/40 ; 7.68 ; 0.40 | 39/40 ; 39/40 ; 39/40 ; 40/40 ; 16.97 ; 0.62 |
| grow | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 9.29 ; 1.42 | 25/40 ; 0/40 ; 0/40 ; 10/40 ; 34.19 ; 1.65 | 38/40 ; 38/40 ; 38/40 ; 5/40 ; 47.66 ; 2.28 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 13.12 ; 0.85 | 1/40 ; 0/40 ; 0/40 ; 10/40 ; 9.34 ; 1.40 | 0/40 ; 0/40 ; 0/40 ; 7/40 ; 9.36 ; 1.39 | 2/40 ; 2/40 ; 2/40 ; 14/40 ; 9.69 ; 1.15 |
| khronos-156 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 7.20 ; 2.36 | 30/40 ; 11/40 ; 11/40 ; 7/40 ; 22.87 ; 4.60 | 40/40 ; 40/40 ; 40/40 ; 14/40 ; 24.73 ; 13.47 | 0/40 ; 0/40 ; 0/40 ; 14/40 ; 11.68 ; 2.89 | 0/40 ; 0/40 ; 0/40 ; 16/40 ; 7.47 ; 2.47 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 8.77 ; 2.49 | 2/40 ; 2/40 ; 2/40 ; 12/40 ; 10.32 ; 3.09 |
| tiles-legion | 0/40 ; 0/40 ; 0/40 ; 15/40 ; 20.90 ; 3.23 | 28/40 ; 9/40 ; 9/40 ; 10/40 ; 27.63 ; 4.54 | 40/40 ; 40/40 ; 40/40 ; 11/40 ; 28.84 ; 13.27 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 23.15 ; 3.21 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 20.43 ; 3.26 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 20.04 ; 3.22 | 7/40 ; 7/40 ; 7/40 ; 12/40 ; 23.21 ; 3.72 |
| tiles-m20 | 1/40 ; 0/40 ; 0/40 ; 10/40 ; 25.65 ; 6.82 | 22/40 ; 11/40 ; 11/40 ; 15/40 ; 28.91 ; 7.81 | 34/40 ; 34/40 ; 34/40 ; 4/40 ; 30.25 ; 11.54 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 26.98 ; 6.06 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 25.07 ; 6.51 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 24.99 ; 6.48 | 2/40 ; 2/40 ; 2/40 ; 10/40 ; 25.99 ; 6.57 |
| tiles-schiphol | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 20.35 ; 2.51 | 30/40 ; 6/40 ; 6/40 ; 10/40 ; 27.36 ; 3.10 | 40/40 ; 40/40 ; 40/40 ; 16/40 ; 28.20 ; 12.78 | 0/40 ; 0/40 ; 0/40 ; 10/40 ; 22.73 ; 2.66 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 20.33 ; 2.48 | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 20.36 ; 2.48 | 3/40 ; 3/40 ; 3/40 ; 12/40 ; 21.88 ; 2.78 |
| building | 0/40 ; 0/40 ; 0/40 ; 2/40 ; 20.01 ; 5.66 | 24/40 ; 1/40 ; 1/40 ; 1/40 ; 27.09 ; 9.58 | 30/40 ; 30/40 ; 30/40 ; 4/40 ; 28.93 ; 10.26 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 24.20 ; 5.16 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.48 ; 5.74 | 0/40 ; 0/40 ; 0/40 ; 0/40 ; 20.69 ; 5.97 | 0/40 ; 0/40 ; 0/40 ; 2/40 ; 19.90 ; 5.16 |
| mesh | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 0.37 ; 0.31 | 7/40 ; 7/40 ; 7/40 ; 15/40 ; 1.69 ; 0.44 | 32/40 ; 32/40 ; 32/40 ; 15/40 ; 21.84 ; 1.03 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 0.37 ; 0.31 | 0/40 ; 0/40 ; 0/40 ; 12/40 ; 0.37 ; 0.31 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.34 | 0/40 ; 0/40 ; 0/40 ; 13/40 ; 0.37 ; 0.34 |
| phase | 0/40 ; 0/40 ; 0/40 ; 8/40 ; 1.71 ; 0.57 | 33/40 ; 1/40 ; 0/40 ; 7/40 ; 20.20 ; 1.49 | 40/40 ; 40/40 ; 40/40 ; 15/40 ; 24.78 ; 2.22 | 0/40 ; 0/40 ; 0/40 ; 11/40 ; 2.65 ; 0.76 | 0/40 ; 0/40 ; 0/40 ; 6/40 ; 1.71 ; 0.58 | 0/40 ; 0/40 ; 0/40 ; 9/40 ; 1.35 ; 0.59 | 1/40 ; 1/40 ; 1/40 ; 9/40 ; 1.64 ; 0.60 |

### Group R, unit 32 B (one vertex), index blocks rounded up to it too

Fill in %, mean of the seeds (least seed). Then the difference to playcanvas in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

Not the same rounding: draft4 keeps a 4 B header in the range and rounds every block up to 8 B (at least 16).

| Trace | Label | Use | playcanvas | whole | bump | firstFit | bestFit | draft4 | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|---|
| mesh-32M | synthetic | golden | 99.04 (98.73) reference | 93.64 (83.61) -5.39 +-0.33 worse | 58.19 (56.55) -40.85 +-0.13 worse | 96.24 (94.12) -2.80 +-0.16 worse | 99.02 (98.71) -0.02 +-0.02 tie | 98.85 (98.54) -0.19 +-0.02 tie | 98.90 (98.54) -0.13 +-0.02 tie | 92.03 (81.85) -7.01 +-0.50 worse | -6.87 +-0.51 holds |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | playcanvas | whole | bump | firstFit | bestFit | draft4 |
|---|---|---|---|---|---|---|---|
| mesh-32M | holds | -0.13 +-0.02 tie | +5.26 +-0.33 better | +40.72 +-0.13 better | +2.67 +-0.17 better | -0.11 +-0.02 tie | +0.06 +-0.02 tie |

The refusals behind it. Each cell: space was there ; search missed ; free in % ; largest gap in %.

| Trace | playcanvas | whole | bump | firstFit | bestFit | draft4 | pool | halfFit |
|---|---|---|---|---|---|---|---|---|
| mesh-32M | 0/40 ; 0/40 ; 0.96 ; 0.05 | 32/40 ; 4/40 ; 6.36 ; 0.16 | 40/40 ; 40/40 ; 41.81 ; 0.60 | 0/40 ; 0/40 ; 3.76 ; 0.10 | 0/40 ; 0/40 ; 0.98 ; 0.07 | 0/40 ; n/a ; 1.15 ; 0.06 | 0/40 ; 0/40 ; 1.10 ; 0.06 | 0/40 ; 0/40 ; 7.97 ; 0.12 |

### Group B, bytes, everything aligned to 8 B

Fill in %, mean of the seeds (least seed). Then the difference to thingCompact in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. Where it does not hold the row is VOID: its numbers stay, its words do not count.

Not the same rounding: firstFit, bestFit, pool, halfFit work in units of 8 B; the others round inside, each in its own way. Fill counts the bytes asked for in every column.

| Trace | Label | Use | thingCompact | thingNoCompact | memoryAllocator | humanwhocodes | firstFit | bestFit | pool | halfFit | V2: halfFit less pool |
|---|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | golden | 92.05 (85.68) reference | 79.95 (75.10) -12.10 +-0.72 VOID | 85.83 (78.17) -6.22 +-0.79 VOID | 76.75 (70.69) -15.31 +-0.75 VOID | 90.87 (78.74) -1.18 +-0.69 VOID | 94.29 (85.68) +2.24 +-0.58 VOID | 94.69 (85.68) +2.64 +-0.63 VOID | 93.27 (85.68) +1.22 +-0.63 VOID | -1.42 +-0.51 VOID |
| tiles-dingo | sizes measured, order assumed | golden | 90.17 (85.37) reference | 78.11 (71.30) -12.06 +-0.81 worse | 84.78 (74.94) -5.40 +-0.77 worse | 78.35 (71.36) -11.82 +-0.70 worse | 88.93 (85.29) -1.24 +-0.27 worse | 92.58 (88.36) +2.41 +-0.41 better | 92.63 (88.36) +2.46 +-0.41 better | 88.31 (80.39) -1.86 +-0.37 worse | -4.32 +-0.52 holds |
| nodeperf | sizes measured, order assumed | golden | 92.46 (91.46) reference | 85.34 (83.78) -7.11 +-0.11 worse | 96.40 (95.57) +3.95 +-0.08 better | 82.02 (81.20) -10.44 +-0.07 worse | 90.01 (88.50) -2.45 +-0.10 worse | 96.85 (95.74) +4.40 +-0.08 better | 96.85 (96.16) +4.40 +-0.08 better | 87.12 (85.31) -5.34 +-0.13 worse | -9.73 +-0.14 holds |
| phase-6M | synthetic | golden | 98.49 (97.34) reference | 89.90 (86.47) -8.59 +-0.21 worse | 99.26 (98.97) +0.76 +-0.06 better | 54.98 (50.72) -43.51 +-0.37 worse | 90.56 (84.97) -7.93 +-0.30 worse | 99.46 (99.09) +0.97 +-0.06 better | 99.48 (99.09) +0.98 +-0.06 better | 95.59 (90.51) -2.90 +-0.24 worse | -3.89 +-0.26 holds |
| mesh-32M | synthetic | golden | 97.28 (95.28) reference | 90.68 (72.92) -6.60 +-0.48 worse | 97.56 (91.11) +0.28 +-0.19 tie | 86.91 (74.16) -10.37 +-0.52 worse | 96.15 (91.10) -1.13 +-0.17 worse | 99.00 (98.71) +1.72 +-0.09 better | 98.89 (98.68) +1.61 +-0.09 better | 91.61 (81.78) -5.67 +-0.60 worse | -7.28 +-0.57 holds |
| msg | synthetic | golden | 95.96 (94.14) reference | 74.35 (70.51) -21.61 +-0.33 worse | 93.52 (90.19) -2.44 +-0.23 worse | 41.50 (36.10) -54.46 +-0.41 worse | 85.57 (81.63) -10.39 +-0.31 worse | 97.63 (96.52) +1.67 +-0.14 better | 97.90 (96.35) +1.94 +-0.17 better | 96.11 (94.59) +0.15 +-0.14 tie | -1.80 +-0.16 holds |
| repeat-prim | synthetic | golden | 88.86 (86.15) reference | 77.45 (76.12) -11.42 +-0.23 worse | 90.10 (86.18) +1.24 +-0.28 better | 73.81 (73.03) -15.05 +-0.21 worse | 78.16 (76.54) -10.70 +-0.25 worse | 93.98 (91.42) +5.12 +-0.23 better | 93.76 (89.73) +4.90 +-0.27 better | 85.91 (83.67) -2.95 +-0.23 worse | -7.85 +-0.24 holds |
| repeat-near | synthetic | golden | 90.11 (86.00) reference | 74.89 (73.88) -15.21 +-0.25 worse | 92.81 (90.05) +2.71 +-0.24 better | 76.52 (73.55) -13.58 +-0.29 worse | 81.55 (79.52) -8.55 +-0.32 worse | 93.74 (91.06) +3.63 +-0.24 better | 91.86 (87.46) +1.75 +-0.32 better | 86.32 (83.33) -3.79 +-0.31 worse | -5.54 +-0.35 holds |
| grow | synthetic | golden | 88.12 (84.85) reference | 87.01 (83.60) -1.12 +-0.18 VOID | 91.62 (85.03) +3.49 +-0.29 VOID | 64.97 (62.25) -23.15 +-0.21 VOID | 87.09 (84.16) -1.03 +-0.21 VOID | 92.07 (87.63) +3.94 +-0.31 VOID | 91.86 (85.03) +3.74 +-0.35 VOID | 92.00 (85.03) +3.87 +-0.34 VOID | +0.13 +-0.14 VOID |
| khronos-156 | sizes measured, order assumed | fill | 89.68 (74.46) reference | 81.84 (62.44) -7.83 +-1.48 VOID | 82.04 (71.71) -7.63 +-1.38 VOID | 76.00 (61.58) -13.68 +-1.61 VOID | 88.24 (74.46) -1.43 +-0.95 VOID | 92.53 (74.46) +2.86 +-0.86 VOID | 92.58 (74.46) +2.90 +-0.83 VOID | 92.48 (74.46) +2.81 +-0.80 VOID | -0.09 +-0.40 VOID |
| tiles-legion | sizes measured, order assumed | fill | 79.33 (73.85) reference | 73.11 (69.81) -6.22 +-0.48 worse | 74.44 (70.32) -4.89 +-0.49 worse | 72.05 (69.26) -7.28 +-0.46 worse | 76.89 (72.64) -2.44 +-0.45 worse | 79.99 (75.86) +0.66 +-0.42 tie | 79.91 (75.93) +0.58 +-0.44 tie | 77.02 (72.37) -2.31 +-0.46 worse | -2.88 +-0.46 holds |
| tiles-m20 | sizes measured, order assumed | fill | 74.75 (69.18) reference | 72.24 (68.55) -2.51 +-0.37 worse | 73.39 (69.19) -1.36 +-0.39 worse | 70.43 (64.44) -4.32 +-0.54 worse | 73.02 (67.74) -1.74 +-0.39 worse | 75.29 (69.30) +0.54 +-0.45 tie | 75.35 (69.30) +0.60 +-0.38 tie | 74.23 (69.18) -0.52 +-0.40 tie | -1.12 +-0.37 holds |
| tiles-schiphol | sizes measured, order assumed | fill | 81.15 (75.96) reference | 73.77 (71.69) -7.39 +-0.42 worse | 76.10 (71.71) -5.05 +-0.51 worse | 72.03 (69.91) -9.12 +-0.38 worse | 77.55 (74.24) -3.60 +-0.48 worse | 80.15 (74.89) -1.01 +-0.47 tie | 79.74 (74.79) -1.42 +-0.45 worse | 78.45 (74.42) -2.70 +-0.47 worse | -1.28 +-0.30 holds |
| audio | sizes measured, order assumed | fill | 77.97 (72.80) reference | 75.79 (72.53) -2.18 +-0.49 worse | 77.54 (74.19) -0.42 +-0.36 tie | 74.09 (72.15) -3.88 +-0.57 worse | 76.27 (72.53) -1.69 +-0.50 worse | 79.62 (75.11) +1.65 +-0.55 tie | 79.58 (75.11) +1.62 +-0.58 tie | 77.76 (72.74) -0.21 +-0.41 tie | -1.83 +-0.55 holds |
| building | sizes measured, order assumed | no verdict: 40 seeds hardly separate anybody here; it stands for the overhead only | 78.74 (70.16) reference | 76.11 (65.93) -2.63 +-0.77 | 78.81 (72.28) +0.07 +-0.61 | 72.07 (64.08) -6.67 +-0.89 | 75.80 (65.93) -2.94 +-0.72 | 79.38 (72.28) +0.65 +-0.65 | 79.30 (72.28) +0.56 +-0.65 | 79.50 (72.28) +0.76 +-0.70 | not judged |
| mesh | synthetic | no verdict: too few blocks at this old size | 99.62 (98.87) reference | 95.68 (94.49) -3.94 +-0.08 | 98.24 (97.45) -1.38 +-0.09 | 98.06 (96.91) -1.56 +-0.09 | 99.61 (98.87) -0.01 +-0.02 | 99.61 (98.87) -0.01 +-0.02 | 99.61 (98.87) -0.01 +-0.02 | 99.61 (98.87) -0.01 +-0.02 | not judged |
| phase | synthetic | no verdict: too few blocks at this old size | 97.67 (96.01) reference | 97.53 (96.01) -0.14 +-0.07 | 98.68 (97.34) +1.00 +-0.14 | 79.26 (69.37) -18.41 +-0.62 | 97.92 (96.20) +0.25 +-0.11 | 98.71 (97.34) +1.04 +-0.13 | 98.73 (97.34) +1.06 +-0.13 | 98.47 (96.20) +0.79 +-0.13 | not judged |

The pool less each of the others, in points, with the standard error and the word seen from the pool. A row that is VOID by V2 or has no verdict gets no word.

| Trace | V2 | thingCompact | thingNoCompact | memoryAllocator | humanwhocodes | firstFit | bestFit |
|---|---|---|---|---|---|---|---|
| khronos-real | VOID | +2.64 +-0.63 | +14.74 +-0.82 | +8.85 +-0.79 | +17.94 +-0.79 | +3.82 +-0.64 | +0.40 +-0.28 |
| tiles-dingo | holds | +2.46 +-0.41 better | +14.53 +-0.81 better | +7.86 +-0.77 better | +14.28 +-0.76 better | +3.70 +-0.40 better | +0.05 +-0.10 tie |
| nodeperf | holds | +4.40 +-0.08 better | +11.51 +-0.12 better | +0.45 +-0.06 tie | +14.83 +-0.07 better | +6.84 +-0.13 better | -0.00 +-0.06 tie |
| phase-6M | holds | +0.98 +-0.06 better | +9.57 +-0.22 better | +0.22 +-0.02 tie | +44.49 +-0.34 better | +8.91 +-0.32 better | +0.01 +-0.01 tie |
| mesh-32M | holds | +1.61 +-0.09 better | +8.20 +-0.48 better | +1.33 +-0.19 better | +11.98 +-0.51 better | +2.74 +-0.23 better | -0.12 +-0.02 tie |
| msg | holds | +1.94 +-0.17 better | +23.56 +-0.32 better | +4.39 +-0.28 better | +56.40 +-0.41 better | +12.33 +-0.34 better | +0.27 +-0.09 tie |
| repeat-prim | holds | +4.90 +-0.27 better | +16.32 +-0.23 better | +3.66 +-0.27 better | +19.95 +-0.19 better | +15.61 +-0.23 better | -0.22 +-0.19 tie |
| repeat-near | holds | +1.75 +-0.32 better | +16.97 +-0.24 better | -0.96 +-0.20 worse | +15.33 +-0.30 better | +10.31 +-0.27 better | -1.88 +-0.27 worse |
| grow | VOID | +3.74 +-0.35 | +4.86 +-0.30 | +0.25 +-0.17 | +26.89 +-0.33 | +4.77 +-0.29 | -0.20 +-0.21 |
| khronos-156 | VOID | +2.90 +-0.83 | +10.73 +-1.37 | +10.53 +-1.33 | +16.58 +-1.40 | +4.33 +-0.95 | +0.04 +-0.28 |
| tiles-legion | holds | +0.58 +-0.44 tie | +6.80 +-0.51 better | +5.47 +-0.56 better | +7.86 +-0.46 better | +3.02 +-0.61 better | -0.09 +-0.30 tie |
| tiles-m20 | holds | +0.60 +-0.38 tie | +3.11 +-0.43 better | +1.96 +-0.38 better | +4.92 +-0.61 better | +2.34 +-0.43 better | +0.06 +-0.19 tie |
| tiles-schiphol | holds | -1.42 +-0.45 worse | +5.97 +-0.40 better | +3.63 +-0.42 better | +7.71 +-0.38 better | +2.19 +-0.35 better | -0.41 +-0.30 tie |
| audio | holds | +1.62 +-0.58 tie | +3.79 +-0.58 better | +2.04 +-0.52 better | +5.50 +-0.60 better | +3.31 +-0.59 better | -0.04 +-0.27 tie |
| building | not judged | +0.56 +-0.65 | +3.18 +-0.64 | +0.49 +-0.27 | +7.23 +-0.82 | +3.50 +-0.59 | -0.09 +-0.08 |
| mesh | not judged | -0.01 +-0.02 | +3.93 +-0.08 | +1.37 +-0.09 | +1.54 +-0.09 | +0.00 +-0.00 | +0.00 +-0.00 |
| phase | not judged | +1.06 +-0.13 | +1.20 +-0.13 | +0.05 +-0.03 | +19.47 +-0.61 | +0.81 +-0.12 | +0.02 +-0.02 |

The refusals behind it. Each cell: space was there ; search missed ; free in % ; largest gap in %.

| Trace | thingCompact | thingNoCompact | memoryAllocator | humanwhocodes | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|---|
| khronos-real | 0/40 ; n/a ; 7.95 ; 1.58 | 38/40 ; n/a ; 20.05 ; 3.30 | 17/40 ; 17/40 ; 14.17 ; 2.11 | 38/40 ; n/a ; 23.25 ; 2.71 | 0/40 ; 0/40 ; 9.13 ; 1.56 | 0/40 ; 0/40 ; 5.71 ; 1.45 | 0/40 ; 0/40 ; 5.31 ; 1.36 | 0/40 ; 0/40 ; 6.73 ; 1.53 |
| tiles-dingo | 0/40 ; n/a ; 9.83 ; 0.19 | 39/40 ; n/a ; 21.89 ; 2.76 | 37/40 ; 37/40 ; 15.22 ; 0.72 | 39/40 ; n/a ; 21.65 ; 2.14 | 0/40 ; 0/40 ; 11.07 ; 0.19 | 0/40 ; 0/40 ; 7.42 ; 0.19 | 0/40 ; 0/40 ; 7.37 ; 0.19 | 0/40 ; 0/40 ; 11.69 ; 0.19 |
| nodeperf | 0/40 ; n/a ; 7.54 ; 0.12 | 40/40 ; n/a ; 14.66 ; 0.38 | 9/40 ; 9/40 ; 3.60 ; 0.13 | 30/40 ; n/a ; 17.98 ; 0.15 | 0/40 ; 0/40 ; 9.99 ; 0.12 | 0/40 ; 0/40 ; 3.15 ; 0.12 | 0/40 ; 0/40 ; 3.15 ; 0.12 | 0/40 ; 0/40 ; 12.88 ; 0.13 |
| phase-6M | 0/40 ; n/a ; 1.51 ; 0.10 | 13/40 ; n/a ; 10.10 ; 0.18 | 0/40 ; 0/40 ; 0.74 ; 0.10 | 38/40 ; n/a ; 45.02 ; 0.27 | 0/40 ; 0/40 ; 9.44 ; 0.14 | 0/40 ; 0/40 ; 0.54 ; 0.11 | 0/40 ; 0/40 ; 0.52 ; 0.10 | 0/40 ; 0/40 ; 4.41 ; 0.14 |
| mesh-32M | 0/40 ; n/a ; 2.72 ; 0.06 | 19/40 ; n/a ; 9.32 ; 0.15 | 5/40 ; 5/40 ; 2.44 ; 0.06 | 29/40 ; n/a ; 13.09 ; 0.17 | 0/40 ; 0/40 ; 3.85 ; 0.09 | 0/40 ; 0/40 ; 1.00 ; 0.04 | 0/40 ; 0/40 ; 1.11 ; 0.05 | 0/40 ; 0/40 ; 8.39 ; 0.13 |
| msg | 0/40 ; n/a ; 4.04 ; 0.44 | 38/40 ; n/a ; 25.65 ; 1.52 | 8/40 ; 8/40 ; 6.48 ; 0.59 | 39/40 ; n/a ; 58.50 ; 0.85 | 0/40 ; 0/40 ; 14.43 ; 0.52 | 0/40 ; 0/40 ; 2.37 ; 0.51 | 0/40 ; 0/40 ; 2.10 ; 0.40 | 0/40 ; 0/40 ; 3.89 ; 0.44 |
| repeat-prim | 0/40 ; n/a ; 11.14 ; 0.42 | 40/40 ; n/a ; 22.55 ; 0.75 | 13/40 ; 13/40 ; 9.90 ; 0.41 | 38/40 ; n/a ; 26.19 ; 0.49 | 0/40 ; 0/40 ; 21.84 ; 0.42 | 0/40 ; 0/40 ; 6.02 ; 0.40 | 0/40 ; 0/40 ; 6.24 ; 0.39 | 0/40 ; 0/40 ; 14.09 ; 0.42 |
| repeat-near | 0/40 ; n/a ; 9.89 ; 0.40 | 40/40 ; n/a ; 25.11 ; 1.71 | 29/40 ; 29/40 ; 7.19 ; 0.50 | 40/40 ; n/a ; 23.48 ; 0.84 | 0/40 ; 0/40 ; 18.45 ; 0.39 | 0/40 ; 0/40 ; 6.26 ; 0.39 | 0/40 ; 0/40 ; 8.14 ; 0.40 | 0/40 ; 0/40 ; 13.68 ; 0.40 |
| grow | 0/40 ; n/a ; 11.88 ; 1.10 | 4/40 ; n/a ; 12.99 ; 1.01 | 2/40 ; 2/40 ; 8.38 ; 1.26 | 30/40 ; n/a ; 35.03 ; 1.57 | 0/40 ; 0/40 ; 12.91 ; 0.87 | 0/40 ; 0/40 ; 7.93 ; 1.29 | 0/40 ; 0/40 ; 8.14 ; 1.23 | 0/40 ; 0/40 ; 8.00 ; 1.24 |
| khronos-156 | 0/40 ; n/a ; 10.32 ; 2.69 | 29/40 ; n/a ; 18.16 ; 5.39 | 20/40 ; 20/40 ; 17.96 ; 4.95 | 34/40 ; n/a ; 24.00 ; 5.12 | 0/40 ; 0/40 ; 11.76 ; 2.90 | 0/40 ; 0/40 ; 7.47 ; 2.38 | 0/40 ; 0/40 ; 7.42 ; 2.37 | 0/40 ; 0/40 ; 7.52 ; 2.44 |
| tiles-legion | 0/40 ; n/a ; 20.67 ; 3.44 | 34/40 ; n/a ; 26.89 ; 5.37 | 17/40 ; 17/40 ; 25.56 ; 4.17 | 31/40 ; n/a ; 27.95 ; 4.67 | 0/40 ; 0/40 ; 23.11 ; 3.26 | 0/40 ; 0/40 ; 20.01 ; 3.20 | 0/40 ; 0/40 ; 20.09 ; 3.41 | 0/40 ; 0/40 ; 22.98 ; 3.36 |
| tiles-m20 | 0/40 ; n/a ; 25.25 ; 6.88 | 12/40 ; n/a ; 27.76 ; 6.94 | 7/40 ; 7/40 ; 26.61 ; 6.49 | 20/40 ; n/a ; 29.57 ; 7.94 | 0/40 ; 0/40 ; 26.98 ; 6.06 | 0/40 ; 0/40 ; 24.71 ; 6.51 | 0/40 ; 0/40 ; 24.65 ; 6.52 | 0/40 ; 0/40 ; 25.77 ; 6.39 |
| tiles-schiphol | 0/40 ; n/a ; 18.85 ; 2.64 | 35/40 ; n/a ; 26.23 ; 5.56 | 15/40 ; 15/40 ; 23.90 ; 2.86 | 34/40 ; n/a ; 27.97 ; 3.20 | 0/40 ; 0/40 ; 22.45 ; 2.64 | 0/40 ; 0/40 ; 19.85 ; 2.48 | 0/40 ; 0/40 ; 20.26 ; 2.40 | 0/40 ; 0/40 ; 21.55 ; 2.53 |
| audio | 0/40 ; n/a ; 22.03 ; 2.39 | 18/40 ; n/a ; 24.21 ; 2.82 | 11/40 ; 11/40 ; 22.46 ; 2.87 | 30/40 ; n/a ; 25.91 ; 3.13 | 0/40 ; 0/40 ; 23.73 ; 2.36 | 0/40 ; 0/40 ; 20.38 ; 2.65 | 0/40 ; 0/40 ; 20.42 ; 2.64 | 0/40 ; 0/40 ; 22.24 ; 2.53 |
| building | 0/40 ; n/a ; 21.26 ; 5.64 | 10/40 ; n/a ; 23.89 ; 5.68 | 2/40 ; 2/40 ; 21.19 ; 6.22 | 26/40 ; n/a ; 27.93 ; 9.77 | 0/40 ; 0/40 ; 24.20 ; 5.31 | 0/40 ; 0/40 ; 20.62 ; 5.89 | 0/40 ; 0/40 ; 20.70 ; 6.24 | 0/40 ; 0/40 ; 20.50 ; 5.77 |
| mesh | 0/40 ; n/a ; 0.38 ; 0.32 | 11/40 ; n/a ; 4.32 ; 0.72 | 9/40 ; 9/40 ; 1.76 ; 0.42 | 7/40 ; n/a ; 1.94 ; 0.47 | 0/40 ; 0/40 ; 0.39 ; 0.37 | 0/40 ; 0/40 ; 0.39 ; 0.37 | 0/40 ; 0/40 ; 0.39 ; 0.37 | 0/40 ; 0/40 ; 0.39 ; 0.37 |
| phase | 0/40 ; n/a ; 2.33 ; 0.72 | 0/40 ; n/a ; 2.47 ; 0.72 | 0/40 ; 0/40 ; 1.32 ; 0.65 | 36/40 ; n/a ; 20.74 ; 1.51 | 0/40 ; 0/40 ; 2.08 ; 0.66 | 0/40 ; 0/40 ; 1.29 ; 0.64 | 0/40 ; 0/40 ; 1.27 ; 0.63 | 0/40 ; 0/40 ; 1.53 ; 0.61 |

## B-9: length needed when the range may grow

Final length / peak live units, mean of the seeds (largest seed). 1.00 is the least possible. Peak live is taken after a resize; during it both blocks are live, so on `grow` 1.00 cannot be reached.

playcanvasStep is our loop, passes of 16 until the request fits. PlayCanvas itself makes at most one bounded pass per change and a full pass when a request does not fit. A block can move several times in this loop.

### Grows by exactly what is missing, from length 1

| Trace | Label | playcanvas | playcanvasStep | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | 1.07 (1.13) | same as playcanvas: no pack | 1.67 (2.17) | 5.25 (5.86) | 1.14 (1.25) | 1.07 (1.13) | 1.07 (1.13) | 1.09 (1.17) |
| tiles-dingo | sizes measured, order assumed | 1.08 (1.15) | same as playcanvas: no pack | 1.23 (1.40) | 9.83 (16.81) | 1.12 (1.18) | 1.08 (1.15) | 1.08 (1.15) | 1.13 (1.19) |
| nodeperf | sizes measured, order assumed | 1.04 (1.05) | same as playcanvas: no pack | 1.34 (1.36) | 4.31 (4.33) | 1.16 (1.17) | 1.04 (1.05) | 1.04 (1.05) | 1.16 (1.18) |
| phase-6M | synthetic | 1.00 (1.00) | same as playcanvas: no pack | 1.49 (1.55) | 2.01 (2.07) | 1.03 (1.06) | 1.00 (1.00) | 1.00 (1.00) | 1.01 (1.01) |
| mesh-32M | synthetic | 1.01 (1.01) | same as playcanvas: no pack | 1.08 (1.12) | 3.39 (3.50) | 1.04 (1.05) | 1.01 (1.01) | 1.01 (1.01) | 1.07 (1.09) |
| msg | synthetic | 1.01 (1.03) | same as playcanvas: no pack | 2.03 (2.23) | 4.92 (5.30) | 1.13 (1.17) | 1.01 (1.02) | 1.01 (1.02) | 1.03 (1.05) |
| repeat-prim | synthetic | 1.06 (1.08) | same as playcanvas: no pack | 1.39 (1.63) | 12.02 (12.32) | 1.29 (1.32) | 1.05 (1.07) | 1.05 (1.07) | 1.16 (1.19) |
| repeat-near | synthetic | 1.07 (1.08) | same as playcanvas: no pack | 1.22 (1.30) | 21.52 (21.72) | 1.21 (1.24) | 1.05 (1.08) | 1.06 (1.08) | 1.13 (1.15) |
| grow | synthetic | 1.23 (1.38) | same as playcanvas: no pack | 1.51 (1.72) | 7.54 (9.83) | 1.65 (1.85) | 1.22 (1.36) | 1.24 (1.42) | 1.23 (1.36) |
| khronos-156 | sizes measured, order assumed | 1.07 (1.18) | same as playcanvas: no pack | 1.90 (2.40) | 4.27 (5.55) | 1.14 (1.30) | 1.07 (1.18) | 1.07 (1.16) | 1.08 (1.21) |
| tiles-legion | sizes measured, order assumed | 1.18 (1.29) | same as playcanvas: no pack | 1.72 (1.99) | 9.79 (11.09) | 1.27 (1.40) | 1.17 (1.26) | 1.17 (1.27) | 1.24 (1.44) |
| tiles-m20 | sizes measured, order assumed | 1.14 (1.25) | same as playcanvas: no pack | 1.86 (2.26) | 9.56 (12.55) | 1.40 (1.54) | 1.11 (1.18) | 1.12 (1.19) | 1.18 (1.28) |
| tiles-schiphol | sizes measured, order assumed | 1.23 (1.32) | same as playcanvas: no pack | 2.19 (2.71) | 9.35 (10.23) | 1.27 (1.34) | 1.23 (1.32) | 1.24 (1.34) | 1.26 (1.34) |
| building | sizes measured, order assumed | 1.24 (1.44) | same as playcanvas: no pack | 2.07 (2.62) | 7.08 (8.44) | 1.76 (2.05) | 1.21 (1.36) | 1.22 (1.41) | 1.33 (1.51) |
| mesh | synthetic | 1.00 (1.00) | same as playcanvas: no pack | 1.01 (1.01) | 1.27 (1.33) | 1.00 (1.00) | 1.00 (1.00) | 1.00 (1.00) | 1.00 (1.00) |
| phase | synthetic | 1.01 (1.02) | same as playcanvas: no pack | 1.25 (1.38) | 1.32 (1.47) | 1.01 (1.03) | 1.01 (1.02) | 1.01 (1.02) | 1.01 (1.03) |
| phong | synthetic | 1.05 (1.17) | same as playcanvas: no pack | 1.37 (1.55) | 16.65 (18.60) | 1.08 (1.20) | 1.05 (1.17) | 1.04 (1.17) | 1.08 (1.28) |

### Grows by at least a quarter, from a quarter of the fixed length

| Trace | Label | playcanvas | playcanvasStep | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | 1.19 (1.19) | same as playcanvas: no pack | 1.85 (2.33) | 5.82 (7.10) | 1.25 (1.49) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| tiles-dingo | sizes measured, order assumed | 1.20 (1.27) | same as playcanvas: no pack | 1.39 (1.55) | 11.11 (17.55) | 1.21 (1.32) | 1.20 (1.27) | 1.20 (1.27) | 1.22 (1.49) |
| nodeperf | sizes measured, order assumed | 1.19 (1.19) | same as playcanvas: no pack | 1.49 (1.49) | 4.55 (4.55) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.47 (1.49) |
| phase-6M | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 1.68 (1.86) | 2.32 (2.33) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| mesh-32M | synthetic | 1.09 (1.13) | same as playcanvas: no pack | 1.20 (1.39) | 4.08 (4.31) | 1.10 (1.30) | 1.09 (1.13) | 1.09 (1.13) | 1.32 (1.41) |
| msg | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 2.32 (2.33) | 5.64 (5.68) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| repeat-prim | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 1.51 (1.86) | 13.87 (13.88) | 1.49 (1.49) | 1.19 (1.19) | 1.19 (1.19) | 1.22 (1.49) |
| repeat-near | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 1.44 (1.49) | 21.95 (27.10) | 1.46 (1.49) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| grow | synthetic | 1.42 (1.49) | same as playcanvas: no pack | 1.72 (1.86) | 8.40 (11.10) | 1.86 (2.33) | 1.39 (1.49) | 1.41 (1.49) | 1.41 (1.49) |
| khronos-156 | sizes measured, order assumed | 1.19 (1.48) | same as playcanvas: no pack | 2.13 (2.90) | 4.75 (5.68) | 1.26 (1.51) | 1.18 (1.21) | 1.19 (1.48) | 1.19 (1.48) |
| tiles-legion | sizes measured, order assumed | 1.30 (1.49) | same as playcanvas: no pack | 1.92 (2.33) | 10.94 (13.72) | 1.47 (1.49) | 1.29 (1.49) | 1.30 (1.49) | 1.45 (1.49) |
| tiles-m20 | sizes measured, order assumed | 1.20 (1.48) | same as playcanvas: no pack | 2.07 (2.37) | 10.79 (14.00) | 1.56 (1.86) | 1.17 (1.21) | 1.17 (1.21) | 1.33 (1.49) |
| tiles-schiphol | sizes measured, order assumed | 1.40 (1.49) | same as playcanvas: no pack | 2.46 (2.91) | 10.66 (11.10) | 1.48 (1.49) | 1.43 (1.49) | 1.43 (1.49) | 1.48 (1.49) |
| building | sizes measured, order assumed | 1.37 (1.50) | same as playcanvas: no pack | 2.34 (2.91) | 7.96 (8.94) | 1.97 (2.34) | 1.34 (1.50) | 1.37 (1.50) | 1.48 (1.86) |
| mesh | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 1.19 (1.19) | 1.49 (1.49) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| phase | synthetic | 1.19 (1.19) | same as playcanvas: no pack | 1.47 (1.49) | 1.48 (1.49) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) |
| phong | synthetic | 1.16 (1.39) | same as playcanvas: no pack | 1.54 (1.88) | 19.92 (22.39) | 1.21 (1.71) | 1.15 (1.39) | 1.15 (1.39) | 1.19 (1.50) |

### As above, but packs first when the free units would be enough

| Trace | Label | playcanvas | playcanvasStep | whole | bump | firstFit | bestFit | pool | halfFit |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | sizes measured, order assumed | 1.19 (1.19) | 1.19 (1.19) | 1.92 (2.33) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| tiles-dingo | sizes measured, order assumed | 1.20 (1.25) | 1.20 (1.25) | 1.37 (1.53) | 1.20 (1.25) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| nodeperf | sizes measured, order assumed | 1.19 (1.19) | 1.19 (1.19) | 1.49 (1.49) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| phase-6M | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.69 (1.86) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| mesh-32M | synthetic | 1.09 (1.13) | 1.09 (1.13) | 1.18 (1.39) | 1.09 (1.13) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| msg | synthetic | 1.19 (1.19) | 1.19 (1.19) | 2.32 (2.33) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| repeat-prim | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.54 (1.86) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| repeat-near | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.47 (1.49) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| grow | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.60 (2.32) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| khronos-156 | sizes measured, order assumed | 1.18 (1.21) | 1.18 (1.21) | 2.10 (2.36) | 1.18 (1.21) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| tiles-legion | sizes measured, order assumed | 1.19 (1.21) | 1.19 (1.21) | 1.99 (2.32) | 1.19 (1.21) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| tiles-m20 | sizes measured, order assumed | 1.17 (1.21) | 1.17 (1.21) | 2.27 (2.90) | 1.17 (1.21) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| tiles-schiphol | sizes measured, order assumed | 1.19 (1.19) | 1.19 (1.19) | 2.46 (2.91) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| building | sizes measured, order assumed | 1.18 (1.21) | 1.18 (1.21) | 2.38 (2.96) | 1.18 (1.21) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| mesh | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| phase | synthetic | 1.19 (1.19) | 1.19 (1.19) | 1.47 (1.49) | 1.19 (1.19) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |
| phong | synthetic | 1.12 (1.25) | 1.12 (1.25) | 1.15 (1.41) | 1.12 (1.25) | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks | n/a: has no call that moves blocks |

Not in these tables, by their own design:

- draft4: n/a, the heap has a fixed length
- thingCompact: n/a, the module works on one ArrayBuffer of fixed length and has no call to extend it
- thingNoCompact: n/a, the module works on one ArrayBuffer of fixed length and has no call to extend it
- memoryAllocator: n/a, the module adds further buffers instead of extending one
- humanwhocodes: n/a, the module works on one ArrayBuffer of fixed length and has no call to extend it

## B-10: units copied and buffers made

Units per unit asked for: the sum over the seeds divided by the sum of the units of all requests, resizes included. Buffers, growths and passes are means per seed. "Growth, live" copies what is live, "growth, all" the whole old buffer; one of the two happens, never both. Moved units are whole blocks with their spare room, "growth, live" counts only units asked for: this matters for whole.

playcanvasStep is our loop, passes of 16 until the request fits. PlayCanvas itself makes at most one bounded pass per change and a full pass when a request does not fit. A block can move several times in this loop.

### Mode tight

| Trace | Contestant | Buffers made | Growths | Growth, live | Growth, all | Passes | Moves | Moved by packing | Copied by resize |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | playcanvas | 778.60 | 777.60 | 53.233 | 53.513 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | whole | 1604.60 | 1603.60 | 169.878 | 243.240 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | bump | 6530.65 | 6529.65 | 901.488 | 3318.662 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | firstFit | 724.48 | 723.48 | 45.763 | 46.294 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | bestFit | 779.08 | 778.08 | 53.275 | 53.570 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | pool | 781.73 | 780.73 | 53.738 | 54.035 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | halfFit | 771.20 | 770.20 | 52.122 | 52.493 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | one buffer per object | 6529.65 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-dingo | playcanvas | 814.25 | 813.25 | 40.472 | 42.428 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | whole | 949.30 | 948.30 | 50.659 | 58.252 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | bump | 8423.00 | 8422.00 | 660.789 | 4583.562 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | firstFit | 836.63 | 835.63 | 42.008 | 45.000 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | bestFit | 814.73 | 813.73 | 40.545 | 42.441 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | pool | 815.70 | 814.70 | 40.617 | 42.540 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | halfFit | 835.70 | 834.70 | 41.923 | 44.949 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | one buffer per object | 8422.00 | none | 0 | 0 | none | none | 0 | 0 |
| nodeperf | playcanvas | 1690.47 | 1689.47 | 167.276 | 169.839 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | whole | 2099.97 | 2098.97 | 242.926 | 280.296 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | bump | 9035.65 | 9034.65 | 1524.264 | 4516.835 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | firstFit | 1816.50 | 1815.50 | 189.178 | 201.440 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | bestFit | 1689.72 | 1688.72 | 167.197 | 169.645 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | pool | 1690.00 | 1689.00 | 167.268 | 169.724 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | halfFit | 1811.15 | 1810.15 | 187.945 | 200.617 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | one buffer per object | 9034.65 | none | 0 | 0 | none | none | 0 | 0 |
| phase-6M | playcanvas | 1745.05 | 1744.05 | 466.572 | 468.883 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | whole | 5118.52 | 5117.52 | 1273.806 | 1981.230 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | bump | 10288.23 | 10287.23 | 2402.582 | 5140.207 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | firstFit | 972.25 | 971.25 | 179.961 | 194.653 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | bestFit | 1777.55 | 1776.55 | 473.283 | 475.529 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | pool | 1776.35 | 1775.35 | 473.608 | 475.885 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | halfFit | 1334.58 | 1333.58 | 310.032 | 318.036 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | one buffer per object | 10287.23 | none | 0 | 0 | none | none | 0 | 0 |
| mesh-32M | playcanvas | 3742.70 | 3741.70 | 433.502 | 436.138 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | whole | 1996.15 | 1995.15 | 290.839 | 306.127 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | bump | 18013.88 | 18012.88 | 3341.394 | 9011.775 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | firstFit | 2985.50 | 2984.50 | 289.794 | 294.066 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | bestFit | 3809.18 | 3808.18 | 450.105 | 452.912 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | pool | 3803.28 | 3802.28 | 447.494 | 450.512 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | halfFit | 2878.07 | 2877.07 | 272.437 | 279.603 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | one buffer per object | 18012.88 | none | 0 | 0 | none | none | 0 | 0 |
| msg | playcanvas | 232.03 | 231.03 | 21.730 | 22.267 | 0.00 | 0.00 | 0 | 0 |
| msg | whole | 1213.08 | 1212.08 | 122.035 | 250.022 | 0.00 | 0.00 | 0 | 0 |
| msg | bump | 5957.15 | 5956.15 | 602.351 | 2989.798 | 0.00 | 0.00 | 0 | 0 |
| msg | firstFit | 245.03 | 244.03 | 22.883 | 26.240 | 0.00 | 0.00 | 0 | 0 |
| msg | bestFit | 234.78 | 233.78 | 22.012 | 22.497 | 0.00 | 0.00 | 0 | 0 |
| msg | pool | 234.18 | 233.18 | 21.951 | 22.440 | 0.00 | 0.00 | 0 | 0 |
| msg | halfFit | 232.93 | 231.93 | 21.743 | 22.602 | 0.00 | 0.00 | 0 | 0 |
| msg | one buffer per object | 5956.15 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-prim | playcanvas | 1107.85 | 1106.85 | 31.309 | 31.849 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | whole | 1788.30 | 1787.30 | 74.433 | 91.270 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | bump | 20696.58 | 20695.58 | 1305.418 | 10357.871 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | firstFit | 1180.97 | 1179.97 | 35.485 | 38.810 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | bestFit | 1105.47 | 1104.47 | 31.177 | 31.633 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | pool | 1105.78 | 1104.78 | 31.193 | 31.656 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | halfFit | 1138.28 | 1137.28 | 33.123 | 34.624 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | one buffer per object | 20695.58 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-near | playcanvas | 424.68 | 423.68 | 9.051 | 9.466 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | whole | 487.85 | 486.85 | 11.315 | 12.724 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | bump | 10178.98 | 10177.98 | 362.811 | 5093.867 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | firstFit | 472.18 | 471.18 | 10.551 | 11.950 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | bestFit | 419.82 | 418.82 | 8.906 | 9.228 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | pool | 422.10 | 421.10 | 8.960 | 9.340 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | halfFit | 442.43 | 441.43 | 9.603 | 10.373 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | one buffer per object | 10177.98 | none | 0 | 0 | none | none | 0 | 0 |
| grow | playcanvas | 349.85 | 348.85 | 17.013 | 17.580 | 0.00 | 0.00 | 0 | 0.491 |
| grow | whole | 1523.63 | 1522.63 | 70.408 | 105.701 | 0.00 | 0.00 | 0 | 0.491 |
| grow | bump | 9984.90 | 9983.90 | 854.424 | 4385.740 | 0.00 | 0.00 | 0 | 0.491 |
| grow | firstFit | 328.85 | 327.85 | 17.734 | 21.195 | 0.00 | 0.00 | 0 | 0.491 |
| grow | bestFit | 349.15 | 348.15 | 16.879 | 17.408 | 0.00 | 0.00 | 0 | 0.491 |
| grow | pool | 349.93 | 348.93 | 17.022 | 17.604 | 0.00 | 0.00 | 0 | 0.491 |
| grow | halfFit | 350.10 | 349.10 | 17.028 | 17.598 | 0.00 | 0.00 | 0 | 0.491 |
| grow | one buffer per object | 9983.90 | none | 0 | 0 | none | none | 0 | 0.491 |
| khronos-156 | playcanvas | 687.40 | 686.40 | 56.875 | 57.100 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | whole | 1486.08 | 1485.08 | 189.371 | 298.470 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | bump | 4506.27 | 4505.27 | 721.487 | 2292.863 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | firstFit | 666.58 | 665.58 | 52.808 | 53.238 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | bestFit | 685.30 | 684.30 | 56.433 | 56.661 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | pool | 684.33 | 683.33 | 56.223 | 56.454 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | halfFit | 683.42 | 682.42 | 56.038 | 56.301 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | one buffer per object | 4505.27 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-legion | playcanvas | 79.88 | 78.88 | 3.435 | 3.737 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | whole | 122.13 | 121.13 | 6.398 | 8.951 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | bump | 1087.70 | 1086.70 | 79.603 | 539.611 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | firstFit | 82.75 | 81.75 | 3.635 | 4.069 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | bestFit | 79.55 | 78.55 | 3.408 | 3.699 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | pool | 79.53 | 78.53 | 3.410 | 3.700 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | halfFit | 82.30 | 81.30 | 3.614 | 4.015 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | one buffer per object | 1086.70 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-m20 | playcanvas | 101.92 | 100.92 | 3.385 | 3.579 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | whole | 158.28 | 157.28 | 7.365 | 11.002 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | bump | 1659.05 | 1658.05 | 118.878 | 871.035 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | firstFit | 105.42 | 104.42 | 3.640 | 4.069 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | bestFit | 101.28 | 100.28 | 3.337 | 3.505 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | pool | 101.45 | 100.45 | 3.348 | 3.522 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | halfFit | 102.78 | 101.78 | 3.451 | 3.683 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | one buffer per object | 1658.05 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-schiphol | playcanvas | 318.05 | 317.05 | 13.706 | 14.194 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | whole | 794.27 | 793.27 | 50.498 | 86.192 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | bump | 7635.73 | 7634.73 | 610.238 | 3930.683 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | firstFit | 319.75 | 318.75 | 13.819 | 14.402 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | bestFit | 318.50 | 317.50 | 13.744 | 14.250 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | pool | 318.75 | 317.75 | 13.768 | 14.282 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | halfFit | 319.35 | 318.35 | 13.791 | 14.364 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | one buffer per object | 7634.73 | none | 0 | 0 | none | none | 0 | 0 |
| building | playcanvas | 598.00 | 597.00 | 23.024 | 23.298 | 0.00 | 0.00 | 0 | 0 |
| building | whole | 1182.67 | 1181.67 | 78.828 | 134.388 | 0.00 | 0.00 | 0 | 0 |
| building | bump | 7209.98 | 7208.98 | 705.310 | 3632.382 | 0.00 | 0.00 | 0 | 0 |
| building | firstFit | 607.70 | 606.70 | 23.926 | 24.973 | 0.00 | 0.00 | 0 | 0 |
| building | bestFit | 597.58 | 596.58 | 22.985 | 23.240 | 0.00 | 0.00 | 0 | 0 |
| building | pool | 597.75 | 596.75 | 23.005 | 23.269 | 0.00 | 0.00 | 0 | 0 |
| building | halfFit | 600.05 | 599.05 | 23.240 | 23.621 | 0.00 | 0.00 | 0 | 0 |
| building | one buffer per object | 7208.98 | none | 0 | 0 | none | none | 0 | 0 |
| mesh | playcanvas | 884.55 | 883.55 | 348.444 | 348.541 | 0.00 | 0.00 | 0 | 0 |
| mesh | whole | 301.70 | 300.70 | 109.822 | 111.843 | 0.00 | 0.00 | 0 | 0 |
| mesh | bump | 962.42 | 961.42 | 379.292 | 481.706 | 0.00 | 0.00 | 0 | 0 |
| mesh | firstFit | 884.55 | 883.55 | 348.444 | 348.541 | 0.00 | 0.00 | 0 | 0 |
| mesh | bestFit | 884.55 | 883.55 | 348.444 | 348.541 | 0.00 | 0.00 | 0 | 0 |
| mesh | pool | 884.55 | 883.55 | 348.444 | 348.541 | 0.00 | 0.00 | 0 | 0 |
| mesh | halfFit | 884.55 | 883.55 | 348.444 | 348.541 | 0.00 | 0.00 | 0 | 0 |
| mesh | one buffer per object | 961.42 | none | 0 | 0 | none | none | 0 | 0 |
| phase | playcanvas | 332.27 | 331.27 | 115.186 | 115.719 | 0.00 | 0.00 | 0 | 0 |
| phase | whole | 851.15 | 850.15 | 319.925 | 399.317 | 0.00 | 0.00 | 0 | 0 |
| phase | bump | 1131.72 | 1130.72 | 426.656 | 562.968 | 0.00 | 0.00 | 0 | 0 |
| phase | firstFit | 284.52 | 283.52 | 94.261 | 95.275 | 0.00 | 0.00 | 0 | 0 |
| phase | bestFit | 337.00 | 336.00 | 116.709 | 117.231 | 0.00 | 0.00 | 0 | 0 |
| phase | pool | 336.27 | 335.27 | 116.208 | 116.727 | 0.00 | 0.00 | 0 | 0 |
| phase | halfFit | 331.63 | 330.63 | 114.574 | 115.311 | 0.00 | 0.00 | 0 | 0 |
| phase | one buffer per object | 1130.72 | none | 0 | 0 | none | none | 0 | 0 |
| phong | playcanvas | 1027.42 | 1026.42 | 31.115 | 31.142 | 0.00 | 0.00 | 0 | 0.123 |
| phong | whole | 1044.92 | 1043.92 | 31.781 | 32.361 | 0.00 | 0.00 | 0 | 0.123 |
| phong | bump | 16510.08 | 16509.08 | 549.442 | 8236.966 | 0.00 | 0.00 | 0 | 0.123 |
| phong | firstFit | 1028.70 | 1027.70 | 31.169 | 31.221 | 0.00 | 0.00 | 0 | 0.123 |
| phong | bestFit | 1027.28 | 1026.28 | 31.108 | 31.133 | 0.00 | 0.00 | 0 | 0.123 |
| phong | pool | 1027.22 | 1026.22 | 31.107 | 31.130 | 0.00 | 0.00 | 0 | 0.123 |
| phong | halfFit | 1029.17 | 1028.17 | 31.185 | 31.251 | 0.00 | 0.00 | 0 | 0.123 |
| phong | one buffer per object | 16509.08 | none | 0 | 0 | none | none | 0 | 0.123 |

### Mode step

| Trace | Contestant | Buffers made | Growths | Growth, live | Growth, all | Passes | Moves | Moved by packing | Copied by resize |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | playcanvas | 9.00 | 8.00 | 0.726 | 0.755 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | whole | 10.95 | 9.95 | 0.958 | 1.256 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | bump | 16.10 | 15.10 | 1.657 | 4.282 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | firstFit | 9.20 | 8.20 | 0.748 | 0.800 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | bestFit | 9.00 | 8.00 | 0.726 | 0.755 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | pool | 9.00 | 8.00 | 0.726 | 0.755 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | halfFit | 9.00 | 8.00 | 0.725 | 0.755 | 0.00 | 0.00 | 0 | 0 |
| khronos-real | one buffer per object | 6529.65 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-dingo | playcanvas | 8.97 | 7.97 | 0.390 | 0.406 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | whole | 9.60 | 8.60 | 0.431 | 0.482 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | bump | 18.77 | 17.77 | 1.095 | 4.438 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | firstFit | 9.00 | 8.00 | 0.386 | 0.409 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | bestFit | 8.97 | 7.97 | 0.390 | 0.406 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | pool | 8.97 | 7.97 | 0.390 | 0.406 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | halfFit | 9.03 | 8.03 | 0.387 | 0.412 | 0.00 | 0.00 | 0 | 0 |
| tiles-dingo | one buffer per object | 8422.00 | none | 0 | 0 | none | none | 0 | 0 |
| nodeperf | playcanvas | 9.00 | 8.00 | 0.904 | 0.920 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | whole | 10.00 | 9.00 | 1.064 | 1.196 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | bump | 15.00 | 14.00 | 1.881 | 4.030 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | firstFit | 9.00 | 8.00 | 0.874 | 0.920 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | bestFit | 9.00 | 8.00 | 0.905 | 0.920 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | pool | 9.00 | 8.00 | 0.905 | 0.920 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | halfFit | 9.95 | 8.95 | 1.079 | 1.182 | 0.00 | 0.00 | 0 | 0 |
| nodeperf | one buffer per object | 9034.65 | none | 0 | 0 | none | none | 0 | 0 |
| phase-6M | playcanvas | 9.00 | 8.00 | 1.944 | 1.975 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | whole | 10.53 | 9.53 | 1.961 | 2.958 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | bump | 12.00 | 11.00 | 2.175 | 4.237 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | firstFit | 9.00 | 8.00 | 1.798 | 1.975 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | bestFit | 9.00 | 8.00 | 1.946 | 1.975 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | pool | 9.00 | 8.00 | 1.946 | 1.975 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | halfFit | 9.00 | 8.00 | 1.850 | 1.975 | 0.00 | 0.00 | 0 | 0 |
| phase-6M | one buffer per object | 10287.23 | none | 0 | 0 | none | none | 0 | 0 |
| mesh-32M | playcanvas | 8.00 | 7.00 | 1.006 | 1.013 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | whole | 8.43 | 7.42 | 1.095 | 1.149 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | bump | 13.93 | 12.93 | 1.928 | 4.549 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | firstFit | 8.05 | 7.05 | 1.012 | 1.029 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | bestFit | 8.00 | 7.00 | 1.006 | 1.013 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | pool | 8.00 | 7.00 | 1.006 | 1.013 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | halfFit | 8.85 | 7.85 | 1.208 | 1.286 | 0.00 | 0.00 | 0 | 0 |
| mesh-32M | one buffer per object | 18012.88 | none | 0 | 0 | none | none | 0 | 0 |
| msg | playcanvas | 9.00 | 8.00 | 0.779 | 0.804 | 0.00 | 0.00 | 0 | 0 |
| msg | whole | 12.00 | 11.00 | 0.840 | 1.725 | 0.00 | 0.00 | 0 | 0 |
| msg | bump | 15.97 | 14.97 | 0.895 | 4.421 | 0.00 | 0.00 | 0 | 0 |
| msg | firstFit | 9.00 | 8.00 | 0.686 | 0.804 | 0.00 | 0.00 | 0 | 0 |
| msg | bestFit | 9.00 | 8.00 | 0.781 | 0.804 | 0.00 | 0.00 | 0 | 0 |
| msg | pool | 9.00 | 8.00 | 0.781 | 0.804 | 0.00 | 0.00 | 0 | 0 |
| msg | halfFit | 9.00 | 8.00 | 0.766 | 0.804 | 0.00 | 0.00 | 0 | 0 |
| msg | one buffer per object | 5956.15 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-prim | playcanvas | 9.00 | 8.00 | 0.318 | 0.330 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | whole | 10.05 | 9.05 | 0.371 | 0.435 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | bump | 20.00 | 19.00 | 0.938 | 4.549 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | firstFit | 10.00 | 9.00 | 0.371 | 0.429 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | bestFit | 9.00 | 8.00 | 0.319 | 0.330 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | pool | 9.00 | 8.00 | 0.319 | 0.330 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | halfFit | 9.10 | 8.10 | 0.315 | 0.340 | 0.00 | 0.00 | 0 | 0 |
| repeat-prim | one buffer per object | 20695.58 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-near | playcanvas | 9.00 | 8.00 | 0.176 | 0.184 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | whole | 9.82 | 8.82 | 0.207 | 0.230 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | bump | 22.05 | 21.05 | 0.570 | 4.043 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | firstFit | 9.90 | 8.90 | 0.209 | 0.234 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | bestFit | 9.00 | 8.00 | 0.178 | 0.184 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | pool | 9.00 | 8.00 | 0.177 | 0.184 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | halfFit | 9.00 | 8.00 | 0.172 | 0.184 | 0.00 | 0.00 | 0 | 0 |
| repeat-near | one buffer per object | 10177.98 | none | 0 | 0 | none | none | 0 | 0 |
| grow | playcanvas | 9.80 | 8.80 | 0.591 | 0.650 | 0.00 | 0.00 | 0 | 0.491 |
| grow | whole | 10.65 | 9.65 | 0.533 | 0.810 | 0.00 | 0.00 | 0 | 0.491 |
| grow | bump | 17.52 | 16.52 | 1.151 | 4.350 | 0.00 | 0.00 | 0 | 0.491 |
| grow | firstFit | 11.00 | 10.00 | 0.685 | 0.880 | 0.00 | 0.00 | 0 | 0.491 |
| grow | bestFit | 9.70 | 8.70 | 0.579 | 0.635 | 0.00 | 0.00 | 0 | 0.491 |
| grow | pool | 9.75 | 8.75 | 0.585 | 0.642 | 0.00 | 0.00 | 0 | 0.491 |
| grow | halfFit | 9.75 | 8.75 | 0.585 | 0.642 | 0.00 | 0.00 | 0 | 0.491 |
| grow | one buffer per object | 9983.90 | none | 0 | 0 | none | none | 0 | 0.491 |
| khronos-156 | playcanvas | 9.03 | 8.03 | 0.885 | 0.931 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | whole | 11.60 | 10.60 | 1.268 | 1.814 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | bump | 15.20 | 14.20 | 1.861 | 4.271 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | firstFit | 9.25 | 8.25 | 0.910 | 0.993 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | bestFit | 9.00 | 8.00 | 0.879 | 0.924 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | pool | 9.03 | 8.03 | 0.883 | 0.931 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | halfFit | 9.03 | 8.03 | 0.885 | 0.931 | 0.00 | 0.00 | 0 | 0 |
| khronos-156 | one buffer per object | 4505.27 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-legion | playcanvas | 9.40 | 8.40 | 0.397 | 0.451 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | whole | 11.15 | 10.15 | 0.510 | 0.703 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | bump | 18.95 | 17.95 | 1.035 | 4.386 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | firstFit | 9.95 | 8.95 | 0.440 | 0.518 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | bestFit | 9.35 | 8.35 | 0.394 | 0.445 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | pool | 9.40 | 8.40 | 0.398 | 0.451 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | halfFit | 9.90 | 8.90 | 0.439 | 0.512 | 0.00 | 0.00 | 0 | 0 |
| tiles-legion | one buffer per object | 1086.70 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-m20 | playcanvas | 9.07 | 8.07 | 0.361 | 0.418 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | whole | 11.50 | 10.50 | 0.528 | 0.782 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | bump | 18.88 | 17.88 | 1.016 | 4.432 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | firstFit | 10.25 | 9.25 | 0.445 | 0.570 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | bestFit | 9.00 | 8.00 | 0.356 | 0.409 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | pool | 9.00 | 8.00 | 0.355 | 0.409 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | halfFit | 9.53 | 8.53 | 0.400 | 0.474 | 0.00 | 0.00 | 0 | 0 |
| tiles-m20 | one buffer per object | 1658.05 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-schiphol | playcanvas | 9.72 | 8.72 | 0.447 | 0.514 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | whole | 12.25 | 11.25 | 0.620 | 0.970 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | bump | 18.82 | 17.82 | 1.100 | 4.477 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | firstFit | 9.97 | 8.97 | 0.466 | 0.546 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | bestFit | 9.82 | 8.82 | 0.458 | 0.527 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | pool | 9.82 | 8.82 | 0.457 | 0.527 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | halfFit | 9.97 | 8.97 | 0.467 | 0.546 | 0.00 | 0.00 | 0 | 0 |
| tiles-schiphol | one buffer per object | 7634.73 | none | 0 | 0 | none | none | 0 | 0 |
| building | playcanvas | 9.63 | 8.63 | 0.561 | 0.659 | 0.00 | 0.00 | 0 | 0 |
| building | whole | 12.03 | 11.03 | 0.774 | 1.210 | 0.00 | 0.00 | 0 | 0 |
| building | bump | 17.52 | 16.52 | 1.301 | 4.386 | 0.00 | 0.00 | 0 | 0 |
| building | firstFit | 11.28 | 10.28 | 0.716 | 1.003 | 0.00 | 0.00 | 0 | 0 |
| building | bestFit | 9.55 | 8.55 | 0.554 | 0.647 | 0.00 | 0.00 | 0 | 0 |
| building | pool | 9.63 | 8.63 | 0.563 | 0.659 | 0.00 | 0.00 | 0 | 0 |
| building | halfFit | 10.00 | 9.00 | 0.600 | 0.723 | 0.00 | 0.00 | 0 | 0 |
| building | one buffer per object | 7208.98 | none | 0 | 0 | none | none | 0 | 0 |
| mesh | playcanvas | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | whole | 9.00 | 8.00 | 3.031 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | bump | 10.00 | 9.00 | 3.167 | 4.046 | 0.00 | 0.00 | 0 | 0 |
| mesh | firstFit | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | bestFit | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | pool | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | halfFit | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | one buffer per object | 961.42 | none | 0 | 0 | none | none | 0 | 0 |
| phase | playcanvas | 9.00 | 8.00 | 2.940 | 2.994 | 0.00 | 0.00 | 0 | 0 |
| phase | whole | 9.95 | 8.95 | 3.062 | 3.848 | 0.00 | 0.00 | 0 | 0 |
| phase | bump | 10.00 | 9.00 | 2.934 | 3.893 | 0.00 | 0.00 | 0 | 0 |
| phase | firstFit | 9.00 | 8.00 | 2.917 | 2.994 | 0.00 | 0.00 | 0 | 0 |
| phase | bestFit | 9.00 | 8.00 | 2.942 | 2.994 | 0.00 | 0.00 | 0 | 0 |
| phase | pool | 9.00 | 8.00 | 2.942 | 2.994 | 0.00 | 0.00 | 0 | 0 |
| phase | halfFit | 9.00 | 8.00 | 2.933 | 2.994 | 0.00 | 0.00 | 0 | 0 |
| phase | one buffer per object | 1130.72 | none | 0 | 0 | none | none | 0 | 0 |
| phong | playcanvas | 4.15 | 3.15 | 0.138 | 0.141 | 0.00 | 0.00 | 0 | 0.123 |
| phong | whole | 5.42 | 4.42 | 0.184 | 0.234 | 0.00 | 0.00 | 0 | 0.123 |
| phong | bump | 16.90 | 15.90 | 0.590 | 4.649 | 0.00 | 0.00 | 0 | 0.123 |
| phong | firstFit | 4.35 | 3.35 | 0.145 | 0.155 | 0.00 | 0.00 | 0 | 0.123 |
| phong | bestFit | 4.13 | 3.13 | 0.137 | 0.139 | 0.00 | 0.00 | 0 | 0.123 |
| phong | pool | 4.13 | 3.13 | 0.137 | 0.139 | 0.00 | 0.00 | 0 | 0.123 |
| phong | halfFit | 4.25 | 3.25 | 0.142 | 0.148 | 0.00 | 0.00 | 0 | 0.123 |
| phong | one buffer per object | 16509.08 | none | 0 | 0 | none | none | 0 | 0.123 |

### Mode step+pack

| Trace | Contestant | Buffers made | Growths | Growth, live | Growth, all | Passes | Moves | Moved by packing | Copied by resize |
|---|---|---|---|---|---|---|---|---|---|
| khronos-real | playcanvas | 9.00 | 8.00 | 0.749 | 0.755 | 4.72 | 4997.32 | 0.729 | 0 |
| khronos-real | playcanvasStep | 9.00 | 8.00 | 0.749 | 0.755 | 3392.07 | 26640.13 | 3.529 | 0 |
| khronos-real | whole | 11.10 | 10.10 | 0.990 | 1.310 | 4.20 | 3504.97 | 0.760 | 0 |
| khronos-real | bump | 9.00 | 8.00 | 0.749 | 0.755 | 41.65 | 32866.35 | 4.891 | 0 |
| khronos-real | one buffer per object | 6529.65 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-dingo | playcanvas | 8.95 | 7.95 | 0.403 | 0.404 | 76.88 | 42891.55 | 5.409 | 0 |
| tiles-dingo | playcanvasStep | 8.95 | 7.95 | 0.403 | 0.404 | 31567.75 | 213899.60 | 26.882 | 0 |
| tiles-dingo | whole | 9.53 | 8.53 | 0.429 | 0.473 | 14.20 | 6339.32 | 0.856 | 0 |
| tiles-dingo | bump | 8.95 | 7.95 | 0.403 | 0.404 | 243.68 | 124859.77 | 15.541 | 0 |
| tiles-dingo | one buffer per object | 8422.00 | none | 0 | 0 | none | none | 0 | 0 |
| nodeperf | playcanvas | 9.00 | 8.00 | 0.919 | 0.920 | 28.93 | 42436.78 | 4.757 | 0 |
| nodeperf | playcanvasStep | 9.00 | 8.00 | 0.919 | 0.920 | 32025.13 | 213316.23 | 22.880 | 0 |
| nodeperf | whole | 10.00 | 9.00 | 1.064 | 1.196 | 11.32 | 12942.67 | 1.769 | 0 |
| nodeperf | bump | 9.00 | 8.00 | 0.919 | 0.920 | 125.80 | 167681.65 | 18.556 | 0 |
| nodeperf | one buffer per object | 9034.65 | none | 0 | 0 | none | none | 0 | 0 |
| phase-6M | playcanvas | 9.00 | 8.00 | 1.972 | 1.975 | 12.32 | 27918.47 | 2.765 | 0 |
| phase-6M | playcanvasStep | 9.00 | 8.00 | 1.972 | 1.975 | 25617.63 | 202084.63 | 15.598 | 0 |
| phase-6M | whole | 10.55 | 9.55 | 1.974 | 2.976 | 2.65 | 4705.43 | 0.729 | 0 |
| phase-6M | bump | 9.00 | 8.00 | 1.972 | 1.975 | 45.58 | 100547.43 | 9.755 | 0 |
| phase-6M | one buffer per object | 10287.23 | none | 0 | 0 | none | none | 0 | 0 |
| mesh-32M | playcanvas | 8.00 | 7.00 | 1.012 | 1.013 | 4.33 | 5111.00 | 0.766 | 0 |
| mesh-32M | playcanvasStep | 8.00 | 7.00 | 1.012 | 1.013 | 4725.18 | 37276.97 | 5.527 | 0 |
| mesh-32M | whole | 8.35 | 7.35 | 1.080 | 1.125 | 8.72 | 5130.70 | 0.811 | 0 |
| mesh-32M | bump | 8.00 | 7.00 | 1.012 | 1.013 | 32.77 | 13261.92 | 1.979 | 0 |
| mesh-32M | one buffer per object | 18012.88 | none | 0 | 0 | none | none | 0 | 0 |
| msg | playcanvas | 9.00 | 8.00 | 0.800 | 0.804 | 14.70 | 8295.45 | 1.469 | 0 |
| msg | playcanvasStep | 9.00 | 8.00 | 0.800 | 0.804 | 5696.13 | 44509.05 | 6.163 | 0 |
| msg | whole | 12.00 | 11.00 | 0.858 | 1.725 | 7.42 | 2558.65 | 0.857 | 0 |
| msg | bump | 9.00 | 8.00 | 0.800 | 0.804 | 85.47 | 32896.18 | 5.513 | 0 |
| msg | one buffer per object | 5956.15 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-prim | playcanvas | 9.00 | 8.00 | 0.329 | 0.330 | 41.60 | 52610.82 | 2.594 | 0 |
| repeat-prim | playcanvasStep | 9.00 | 8.00 | 0.329 | 0.330 | 40013.22 | 304638.35 | 13.400 | 0 |
| repeat-prim | whole | 10.13 | 9.13 | 0.376 | 0.445 | 2.83 | 2946.75 | 0.175 | 0 |
| repeat-prim | bump | 9.00 | 8.00 | 0.329 | 0.330 | 268.43 | 323941.53 | 15.596 | 0 |
| repeat-prim | one buffer per object | 20695.58 | none | 0 | 0 | none | none | 0 | 0 |
| repeat-near | playcanvas | 9.00 | 8.00 | 0.184 | 0.184 | 127.28 | 39073.22 | 3.953 | 0 |
| repeat-near | playcanvasStep | 9.00 | 8.00 | 0.184 | 0.184 | 22391.25 | 126391.27 | 12.495 | 0 |
| repeat-near | whole | 9.95 | 8.95 | 0.211 | 0.237 | 8.97 | 2296.07 | 0.262 | 0 |
| repeat-near | bump | 9.00 | 8.00 | 0.184 | 0.184 | 546.27 | 167574.13 | 16.423 | 0 |
| repeat-near | one buffer per object | 10177.98 | none | 0 | 0 | none | none | 0 | 0 |
| grow | playcanvas | 9.00 | 8.00 | 0.518 | 0.524 | 16.27 | 10870.90 | 1.561 | 0.491 |
| grow | playcanvasStep | 9.00 | 8.00 | 0.518 | 0.524 | 7618.13 | 56773.70 | 6.674 | 0.491 |
| grow | whole | 10.22 | 9.22 | 0.489 | 0.742 | 3.73 | 1702.97 | 0.386 | 0.491 |
| grow | bump | 9.00 | 8.00 | 0.518 | 0.524 | 101.38 | 70542.40 | 8.094 | 0.491 |
| grow | one buffer per object | 9983.90 | none | 0 | 0 | none | none | 0 | 0.491 |
| khronos-156 | playcanvas | 9.00 | 8.00 | 0.908 | 0.924 | 3.35 | 2677.13 | 0.610 | 0 |
| khronos-156 | playcanvasStep | 9.00 | 8.00 | 0.908 | 0.924 | 1897.47 | 14990.95 | 2.965 | 0 |
| khronos-156 | whole | 11.53 | 10.53 | 1.278 | 1.778 | 3.75 | 2589.20 | 0.837 | 0 |
| khronos-156 | bump | 9.00 | 8.00 | 0.908 | 0.924 | 22.65 | 16192.17 | 3.371 | 0 |
| khronos-156 | one buffer per object | 4505.27 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-legion | playcanvas | 9.00 | 8.00 | 0.391 | 0.403 | 40.58 | 2579.13 | 2.276 | 0 |
| tiles-legion | playcanvasStep | 9.00 | 8.00 | 0.391 | 0.403 | 1448.97 | 8635.70 | 7.517 | 0 |
| tiles-legion | whole | 11.30 | 10.30 | 0.524 | 0.732 | 7.92 | 437.63 | 0.565 | 0 |
| tiles-legion | bump | 9.00 | 8.00 | 0.391 | 0.403 | 112.35 | 6453.38 | 5.558 | 0 |
| tiles-legion | one buffer per object | 1086.70 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-m20 | playcanvas | 9.00 | 8.00 | 0.387 | 0.409 | 19.32 | 1588.40 | 1.287 | 0 |
| tiles-m20 | playcanvasStep | 9.00 | 8.00 | 0.387 | 0.409 | 814.40 | 6349.75 | 4.358 | 0 |
| tiles-m20 | whole | 11.93 | 10.93 | 0.554 | 0.868 | 4.28 | 305.57 | 0.402 | 0 |
| tiles-m20 | bump | 9.00 | 8.00 | 0.387 | 0.409 | 65.75 | 4885.10 | 3.411 | 0 |
| tiles-m20 | one buffer per object | 1658.05 | none | 0 | 0 | none | none | 0 | 0 |
| tiles-schiphol | playcanvas | 9.00 | 8.00 | 0.412 | 0.422 | 41.35 | 17840.22 | 3.132 | 0 |
| tiles-schiphol | playcanvasStep | 9.00 | 8.00 | 0.412 | 0.422 | 14056.30 | 108679.27 | 16.782 | 0 |
| tiles-schiphol | whole | 12.22 | 11.22 | 0.616 | 0.966 | 4.30 | 1639.22 | 0.448 | 0 |
| tiles-schiphol | bump | 9.00 | 8.00 | 0.412 | 0.422 | 113.75 | 47448.93 | 7.181 | 0 |
| tiles-schiphol | one buffer per object | 7634.73 | none | 0 | 0 | none | none | 0 | 0 |
| building | playcanvas | 9.00 | 8.00 | 0.529 | 0.555 | 9.97 | 7815.15 | 1.011 | 0 |
| building | playcanvasStep | 9.00 | 8.00 | 0.529 | 0.555 | 5383.63 | 42864.40 | 4.161 | 0 |
| building | whole | 12.10 | 11.10 | 0.784 | 1.233 | 3.92 | 2744.25 | 0.600 | 0 |
| building | bump | 9.00 | 8.00 | 0.529 | 0.555 | 44.83 | 35157.93 | 4.446 | 0 |
| building | one buffer per object | 7208.98 | none | 0 | 0 | none | none | 0 | 0 |
| mesh | playcanvas | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | playcanvasStep | 9.00 | 8.00 | 3.093 | 3.111 | 0.00 | 0.00 | 0 | 0 |
| mesh | whole | 9.00 | 8.00 | 3.091 | 3.111 | 8.38 | 237.47 | 0.645 | 0 |
| mesh | bump | 9.00 | 8.00 | 3.093 | 3.111 | 14.28 | 237.57 | 0.582 | 0 |
| mesh | one buffer per object | 961.42 | none | 0 | 0 | none | none | 0 | 0 |
| phase | playcanvas | 9.00 | 8.00 | 2.968 | 2.994 | 4.10 | 1663.95 | 1.528 | 0 |
| phase | playcanvasStep | 9.00 | 8.00 | 2.968 | 2.994 | 1173.95 | 9128.13 | 7.739 | 0 |
| phase | whole | 9.95 | 8.95 | 3.070 | 3.848 | 0.85 | 196.32 | 0.219 | 0 |
| phase | bump | 9.00 | 8.00 | 2.968 | 2.994 | 13.65 | 5295.60 | 4.682 | 0 |
| phase | one buffer per object | 1130.72 | none | 0 | 0 | none | none | 0 | 0 |
| phong | playcanvas | 4.03 | 3.02 | 0.132 | 0.133 | 0.13 | 74.38 | 0.005 | 0.123 |
| phong | playcanvasStep | 4.03 | 3.02 | 0.132 | 0.133 | 14.07 | 114.25 | 0.008 | 0.123 |
| phong | whole | 4.10 | 3.10 | 0.135 | 0.138 | 1.40 | 801.77 | 0.055 | 0.123 |
| phong | bump | 4.03 | 3.02 | 0.132 | 0.133 | 28.82 | 15446.10 | 0.973 | 0.123 |
| phong | one buffer per object | 16509.08 | none | 0 | 0 | none | none | 0 | 0.123 |

### One buffer per object, no allocator

A resize makes a new buffer, and for a moment both are live. Both are in the buffers live at once. The peak live units are taken after it.

| Trace | Buffers made | Most buffers live at once (largest seed) | Peak live units |
|---|---|---|---|
| khronos-real | 6530 | 1561 (1984) | 42022021 |
| tiles-dingo | 8422 | 915 (1153) | 10352066 |
| nodeperf | 9035 | 2094 (2106) | 655536 |
| phase-6M | 10287 | 5117 (5494) | 1969112 |
| mesh-32M | 18013 | 1985 (2030) | 9206161 |
| msg | 5956 | 1209 (1290) | 328670 |
| repeat-prim | 20696 | 1784 (1886) | 1311251 |
| repeat-near | 10178 | 484 (513) | 327781 |
| grow | 9984 | 1493 (1898) | 1316480 |
| khronos-156 | 4505 | 1427 (2215) | 21123699 |
| tiles-legion | 1087 | 117 (128) | 2636940 |
| tiles-m20 | 1658 | 155 (164) | 21282968 |
| tiles-schiphol | 7635 | 784 (939) | 5269389 |
| building | 7209 | 1177 (1466) | 662456 |
| mesh | 961 | 291 (326) | 1312990 |
| phase | 1131 | 849 (958) | 329013 |
| phong | 16509 | 1024 (1024) | 107616 |

Group B: n/a, the reasons stand under B-9.

## B-4: cost of the bookkeeping

Bytes per live block at the first refusal, unless a column says otherwise. The columns are different kinds of memory and are not added up. "Safe" is an instance made for the most blocks any seed can have, "at the peak" one made for that seed's own peak. Headers, rounding and spare room lie inside the range. The rounding up to the unit in group R is done by the loader, is the same for everybody and is not in these columns. JS objects: seed 1 only, median of five processes (least to most), run with --expose-gc --no-opt --no-maglev --no-sparkplug --no-flush-bytecode --single-threaded. With these flags all five read the same, so least and most show no spread.

### Group R, unit 4 B, no alignment

Not the same rounding: draft4 keeps a 4 B header in the range and rounds every block up to 8 B (at least 16).

| Trace | Contestant | Live blocks | Typed arrays, safe | Typed arrays, at the peak | JS objects | Headers in the range | Rounding and spare room in the range | Range, fixed, bytes in all | Typed arrays, safe, bytes in all | CPU copy if the range is GPU memory, bytes in all |
|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | playcanvas | 996 | 0.00 | 0.00 | 103 (103 to 103) | 0.00 | 0.00 | 0 | 0 | 0 |
| khronos-real | whole | 749 | 49.53 | 38.33 | 3 (3 to 3) | 0.00 | 33705.16 | 0 | 33728 | 0 |
| khronos-real | bump | 663 | 43.18 | 33.71 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 25792 | 0 |
| khronos-real | firstFit | 952 | 123.81 | 96.36 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 111160 | 0 |
| khronos-real | bestFit | 992 | 50.67 | 39.41 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 47640 | 0 |
| khronos-real | draft4 | 979 | 2269.66 | 2269.66 | 3 (3 to 3) | 4.00 | at least 3.65 | 4 | 2099792 | 134217728 |
| khronos-real | pool | 994 | 105.04 | 82.54 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 98712 | 0 |
| khronos-real | halfFit | 978 | 107.67 | 84.52 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 99240 | 0 |
| khronos-real | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| khronos-real | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| tiles-dingo | playcanvas | 635 | 0.00 | 0.00 | 131 (131 to 131) | 0.00 | 0.00 | 0 | 0 | 0 |
| tiles-dingo | whole | 545 | 36.58 | 29.07 | 5 (5 to 5) | 0.00 | 4921.66 | 0 | 19601 | 0 |
| tiles-dingo | bump | 490 | 31.07 | 24.64 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 14989 | 0 |
| tiles-dingo | firstFit | 617 | 105.22 | 83.45 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 64624 | 0 |
| tiles-dingo | bestFit | 639 | 43.62 | 34.61 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 27696 | 0 |
| tiles-dingo | draft4 | 635 | 835.61 | 835.61 | 6 (6 to 6) | 4.00 | at least 2.02 | 4 | 526664 | 33554432 |
| tiles-dingo | pool | 637 | 93.05 | 74.98 | 7 (7 to 7) | 0.00 | 0.00 | 0 | 58824 | 0 |
| tiles-dingo | halfFit | 611 | 97.84 | 78.89 | 7 (7 to 7) | 0.00 | 0.00 | 0 | 59352 | 0 |
| tiles-dingo | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| tiles-dingo | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| nodeperf | playcanvas | 1622 | 0.00 | 0.00 | 117 (117 to 117) | 0.00 | 0.00 | 0 | 0 | 0 |
| nodeperf | whole | 1446 | 24.75 | 24.61 | 2 (2 to 2) | 0.00 | 192.57 | 0 | 35802 | 0 |
| nodeperf | bump | 1290 | 21.22 | 21.09 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 27378 | 0 |
| nodeperf | firstFit | 1509 | 78.21 | 77.75 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 117992 | 0 |
| nodeperf | bestFit | 1625 | 31.12 | 30.94 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 50568 | 0 |
| nodeperf | draft4 | 1616 | 21.42 | 21.42 | 2 (2 to 2) | 4.00 | at least 3.01 | 4 | 34616 | 2097152 |
| nodeperf | pool | 1625 | 64.34 | 63.97 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 104568 | 0 |
| nodeperf | halfFit | 1459 | 72.02 | 71.62 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 105096 | 0 |
| nodeperf | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| nodeperf | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| phase-6M | playcanvas | 4064 | 0.00 | 0.00 | 103 (103 to 103) | 0.00 | 0.00 | 0 | 0 | 0 |
| phase-6M | whole | 2416 | 38.69 | 36.02 | 1 (1 to 1) | 0.00 | 1074.38 | 0 | 93398 | 0 |
| phase-6M | bump | 2104 | 33.99 | 31.65 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 71422 | 0 |
| phase-6M | firstFit | 3699 | 83.44 | 77.60 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 307720 | 0 |
| phase-6M | bestFit | 4063 | 32.50 | 30.24 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 131880 | 0 |
| phase-6M | draft4 | 4048 | 24.84 | 24.84 | 1 (1 to 1) | 4.00 | at least 2.00 | 4 | 100416 | 6291456 |
| phase-6M | pool | 4063 | 65.84 | 61.31 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 267192 | 0 |
| phase-6M | halfFit | 3913 | 68.57 | 63.85 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 267720 | 0 |
| phase-6M | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| phase-6M | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| mesh-32M | playcanvas | 1776 | 0.00 | 0.00 | 121 (121 to 121) | 0.00 | 0.00 | 0 | 0 | 0 |
| mesh-32M | whole | 1679 | 20.57 | 20.12 | 1 (1 to 1) | 0.00 | 1160.15 | 0 | 34510 | 0 |
| mesh-32M | bump | 1045 | 25.28 | 24.72 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 26390 | 0 |
| mesh-32M | firstFit | 1731 | 65.75 | 64.29 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 113736 | 0 |
| mesh-32M | bestFit | 1777 | 27.44 | 26.84 | 1 (1 to 1) | 0.00 | 0.00 | 0 | 48744 | 0 |
| mesh-32M | draft4 | 1774 | 297.03 | 297.03 | 2 (2 to 2) | 4.00 | at least 2.01 | 4 | 526664 | 33554432 |
| mesh-32M | pool | 1775 | 56.89 | 55.67 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 100920 | 0 |
| mesh-32M | halfFit | 1650 | 61.55 | 60.24 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 101448 | 0 |
| mesh-32M | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| mesh-32M | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| msg | playcanvas | 926 | 0.00 | 0.00 | 108 (108 to 108) | 0.00 | 0.00 | 0 | 0 | 0 |
| msg | whole | 470 | 46.75 | 43.82 | 6 (6 to 6) | 0.00 | 1109.10 | 0 | 21930 | 0 |
| msg | bump | 197 | 85.40 | 80.03 | 14 (14 to 14) | 0.00 | 0.00 | 0 | 16770 | 0 |
| msg | firstFit | 823 | 88.14 | 82.58 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 72296 | 0 |
| msg | bestFit | 927 | 33.53 | 31.43 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 30984 | 0 |
| msg | draft4 | 923 | 19.67 | 19.67 | 4 (4 to 4) | 4.00 | at least 1.99 | 4 | 18100 | 1048576 |
| msg | pool | 930 | 70.51 | 66.32 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 65400 | 0 |
| msg | halfFit | 909 | 72.77 | 68.48 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 65928 | 0 |
| msg | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| msg | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| repeat-prim | playcanvas | 1289 | 0.00 | 0.00 | 111 (111 to 111) | 0.00 | 0.00 | 0 | 0 | 0 |
| repeat-prim | whole | 1133 | 28.39 | 26.86 | 3 (3 to 3) | 0.00 | 739.78 | 0 | 32062 | 0 |
| repeat-prim | bump | 993 | 24.77 | 23.44 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 24518 | 0 |
| repeat-prim | firstFit | 1091 | 97.26 | 91.99 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 105672 | 0 |
| repeat-prim | bestFit | 1285 | 35.34 | 33.44 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 45288 | 0 |
| repeat-prim | draft4 | 1292 | 52.41 | 52.41 | 3 (3 to 3) | 4.00 | at least 3.59 | 4 | 67516 | 4194304 |
| repeat-prim | pool | 1293 | 72.96 | 69.19 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 94008 | 0 |
| repeat-prim | halfFit | 1195 | 79.46 | 75.34 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 94536 | 0 |
| repeat-prim | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| repeat-prim | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| repeat-near | playcanvas | 350 | 0.00 | 0.00 | 143 (143 to 143) | 0.00 | 0.00 | 0 | 0 | 0 |
| repeat-near | whole | 332 | 26.32 | 24.81 | 8 (8 to 8) | 0.00 | 382.78 | 0 | 8721 | 0 |
| repeat-near | bump | 267 | 24.96 | 23.54 | 10 (10 to 10) | 0.00 | 0.00 | 0 | 6669 | 0 |
| repeat-near | firstFit | 311 | 92.56 | 87.30 | 10 (10 to 10) | 0.00 | 0.00 | 0 | 28784 | 0 |
| repeat-near | bestFit | 353 | 34.99 | 33.00 | 9 (9 to 9) | 0.00 | 0.00 | 0 | 12336 | 0 |
| repeat-near | draft4 | 346 | 52.33 | 52.33 | 11 (11 to 11) | 4.00 | at least 0.00 | 4 | 18100 | 1048576 |
| repeat-near | pool | 347 | 81.09 | 77.04 | 13 (13 to 13) | 0.00 | 0.00 | 0 | 28104 | 0 |
| repeat-near | halfFit | 326 | 87.91 | 83.59 | 12 (12 to 12) | 0.00 | 0.00 | 0 | 28632 | 0 |
| repeat-near | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| repeat-near | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| grow | playcanvas | 1148 | 0.00 | 0.00 | 120 (120 to 120) | 0.00 | 0.00 | 0 | 0 | 0 |
| grow | whole | 1164 | 28.11 | 21.88 | 2 (2 to 2) | 0.00 | 1217.39 | 0 | 32266 | 0 |
| grow | bump | 912 | 27.49 | 21.39 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 24674 | 0 |
| grow | firstFit | 1360 | 79.49 | 61.77 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 106344 | 0 |
| grow | bestFit | 1148 | 40.80 | 31.62 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 45576 | 0 |
| grow | draft4 | 1242 | 55.58 | 55.58 | 3 (3 to 3) | 4.00 | at least 4.00 | 4 | 67516 | 4194304 |
| grow | pool | 1147 | 84.58 | 66.30 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 94584 | 0 |
| grow | halfFit | 1148 | 84.91 | 66.66 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 95112 | 0 |
| grow | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| grow | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| khronos-156 | playcanvas | 811 | 0.00 | 0.00 | 132 (132 to 132) | 0.00 | 0.00 | 0 | 0 | 0 |
| khronos-156 | whole | 667 | 68.31 | 42.85 | 3 (3 to 3) | 0.00 | 17916.58 | 0 | 37655 | 0 |
| khronos-156 | bump | 635 | 53.01 | 33.99 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 28795 | 0 |
| khronos-156 | firstFit | 796 | 184.82 | 116.02 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 124096 | 0 |
| khronos-156 | bestFit | 815 | 82.48 | 53.02 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 53184 | 0 |
| khronos-156 | draft4 | 821 | 1611.86 | 1611.86 | 4 (4 to 4) | 4.00 | at least 3.43 | 4 | 1051084 | 67108864 |
| khronos-156 | pool | 815 | 170.28 | 111.35 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 109800 | 0 |
| khronos-156 | halfFit | 808 | 171.57 | 112.23 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 110328 | 0 |
| khronos-156 | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| khronos-156 | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| tiles-legion | playcanvas | 64 | 0.00 | 0.00 | 183 (183 to 183) | 0.00 | 0.00 | 0 | 0 | 0 |
| tiles-legion | whole | 63 | 35.65 | 32.68 | 42 (42 to 42) | 0.00 | 22756.71 | 0 | 2176 | 0 |
| tiles-legion | bump | 58 | 29.89 | 27.45 | 37 (37 to 37) | 0.00 | 0.00 | 0 | 1664 | 0 |
| tiles-legion | firstFit | 67 | 111.60 | 102.18 | 45 (45 to 45) | 0.00 | 0.00 | 0 | 7224 | 0 |
| tiles-legion | bestFit | 67 | 48.30 | 44.35 | 47 (47 to 47) | 0.00 | 0.00 | 0 | 3096 | 0 |
| tiles-legion | draft4 | 66 | 2098.66 | 2098.66 | 59 (59 to 59) | 4.00 | at least 1.88 | 4 | 133184 | 8388608 |
| tiles-legion | pool | 67 | 149.71 | 141.75 | 67 (67 to 67) | 0.00 | 0.00 | 0 | 9624 | 0 |
| tiles-legion | halfFit | 64 | 162.76 | 154.42 | 57 (57 to 57) | 0.00 | 0.00 | 0 | 10152 | 0 |
| tiles-legion | control: objectPerBlock | - | - | - | 59 (59 to 59) | - | - | - | - | - |
| tiles-legion | control: nothing | - | - | - | 3 (3 to 3) | - | - | - | - | - |
| tiles-m20 | playcanvas | 73 | 0.00 | 0.00 | 373 (373 to 373) | 0.00 | 0.00 | 0 | 0 | 0 |
| tiles-m20 | whole | 74 | 40.50 | 38.27 | 24 (24 to 24) | 0.00 | 125050.24 | 0 | 2788 | 0 |
| tiles-m20 | bump | 74 | 30.79 | 29.11 | 27 (27 to 27) | 0.00 | 0.00 | 0 | 2132 | 0 |
| tiles-m20 | firstFit | 79 | 126.66 | 119.67 | 73 (73 to 73) | 0.00 | 0.00 | 0 | 9240 | 0 |
| tiles-m20 | bestFit | 71 | 59.31 | 56.06 | 69 (69 to 69) | 0.00 | 0.00 | 0 | 3960 | 0 |
| tiles-m20 | draft4 | 71 | 15624.98 | 15624.98 | 85 (85 to 85) | 4.00 | at least 1.76 | 4 | 1051084 | 67108864 |
| tiles-m20 | pool | 72 | 168.42 | 161.90 | 99 (99 to 99) | 0.00 | 0.00 | 0 | 11352 | 0 |
| tiles-m20 | halfFit | 73 | 175.50 | 168.98 | 99 (99 to 99) | 0.00 | 0.00 | 0 | 11880 | 0 |
| tiles-m20 | control: objectPerBlock | - | - | - | 58 (58 to 58) | - | - | - | - | - |
| tiles-m20 | control: nothing | - | - | - | 2 (2 to 2) | - | - | - | - | - |
| tiles-schiphol | playcanvas | 356 | 0.00 | 0.00 | 141 (141 to 141) | 0.00 | 0.00 | 0 | 0 | 0 |
| tiles-schiphol | whole | 316 | 54.34 | 45.35 | 10 (10 to 10) | 0.00 | 12271.97 | 0 | 15963 | 0 |
| tiles-schiphol | bump | 289 | 46.14 | 38.37 | 9 (9 to 9) | 0.00 | 0.00 | 0 | 12207 | 0 |
| tiles-schiphol | firstFit | 365 | 150.43 | 126.01 | 9 (9 to 9) | 0.00 | 0.00 | 0 | 52640 | 0 |
| tiles-schiphol | bestFit | 337 | 73.24 | 61.58 | 9 (9 to 9) | 0.00 | 0.00 | 0 | 22560 | 0 |
| tiles-schiphol | draft4 | 349 | 814.51 | 814.51 | 9 (9 to 9) | 4.00 | at least 2.33 | 4 | 264388 | 16777216 |
| tiles-schiphol | pool | 344 | 153.47 | 130.53 | 15 (15 to 15) | 0.00 | 0.00 | 0 | 48552 | 0 |
| tiles-schiphol | halfFit | 337 | 156.83 | 134.14 | 11 (11 to 11) | 0.00 | 0.00 | 0 | 49080 | 0 |
| tiles-schiphol | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| tiles-schiphol | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| building | playcanvas | 698 | 0.00 | 0.00 | 114 (114 to 114) | 0.00 | 0.00 | 0 | 0 | 0 |
| building | whole | 635 | 41.21 | 33.11 | 6 (6 to 6) | 0.00 | 686.55 | 0 | 24922 | 0 |
| building | bump | 606 | 33.39 | 26.83 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 19058 | 0 |
| building | firstFit | 697 | 122.73 | 98.65 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 82152 | 0 |
| building | bestFit | 694 | 52.62 | 42.22 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 35208 | 0 |
| building | draft4 | 696 | 51.56 | 51.56 | 6 (6 to 6) | 4.00 | at least 3.89 | 4 | 34616 | 2097152 |
| building | pool | 697 | 109.89 | 89.17 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 73848 | 0 |
| building | halfFit | 722 | 107.25 | 87.28 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 74376 | 0 |
| building | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| building | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| mesh | playcanvas | 227 | 0.00 | 0.00 | 110 (110 to 110) | 0.00 | 0.00 | 0 | 0 | 0 |
| mesh | whole | 222 | 25.12 | 22.30 | 12 (12 to 12) | 0.00 | 21.17 | 0 | 5542 | 0 |
| mesh | bump | 178 | 23.88 | 21.24 | 16 (16 to 16) | 0.00 | 0.00 | 0 | 4238 | 0 |
| mesh | firstFit | 227 | 81.08 | 72.02 | 14 (14 to 14) | 0.00 | 0.00 | 0 | 18312 | 0 |
| mesh | bestFit | 227 | 34.75 | 30.87 | 13 (13 to 13) | 0.00 | 0.00 | 0 | 7848 | 0 |
| mesh | draft4 | 227 | 298.75 | 298.75 | 16 (16 to 16) | 4.00 | at least 1.98 | 4 | 67516 | 4194304 |
| mesh | pool | 227 | 84.69 | 76.93 | 18 (18 to 18) | 0.00 | 0.00 | 0 | 19128 | 0 |
| mesh | halfFit | 227 | 87.03 | 79.27 | 18 (18 to 18) | 0.00 | 0.00 | 0 | 19656 | 0 |
| mesh | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| mesh | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| phase | playcanvas | 667 | 0.00 | 0.00 | 104 (104 to 104) | 0.00 | 0.00 | 0 | 0 | 0 |
| phase | whole | 542 | 30.30 | 26.76 | 5 (5 to 5) | 0.00 | 375.57 | 0 | 16286 | 0 |
| phase | bump | 516 | 24.39 | 21.54 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 12454 | 0 |
| phase | firstFit | 661 | 81.93 | 72.25 | 5 (5 to 5) | 0.00 | 0.00 | 0 | 53704 | 0 |
| phase | bestFit | 667 | 34.81 | 30.70 | 4 (4 to 4) | 0.00 | 0.00 | 0 | 23016 | 0 |
| phase | draft4 | 665 | 27.45 | 27.45 | 5 (5 to 5) | 4.00 | at least 2.02 | 4 | 18100 | 1048576 |
| phase | pool | 667 | 74.80 | 66.59 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 49464 | 0 |
| phase | halfFit | 665 | 75.79 | 67.55 | 6 (6 to 6) | 0.00 | 0.00 | 0 | 49992 | 0 |
| phase | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| phase | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |

### Group B, bytes, everything aligned to 8 B

| Trace | Contestant | Live blocks | Typed arrays, safe | Typed arrays, at the peak | JS objects | Headers in the range | Rounding and spare room in the range | Range, fixed, bytes in all | Typed arrays, safe, bytes in all | CPU copy if the range is GPU memory, bytes in all |
|---|---|---|---|---|---|---|---|---|---|---|
| khronos-real | thingCompact | 942 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.39 | 32 | 0 | 134217728 |
| khronos-real | thingNoCompact | 785 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.37 | 32 | 0 | 134217728 |
| khronos-real | memoryAllocator | 842 | 0.00 | 0.00 | 717 (717 to 717) | 0.00 | 0.39 | 0 | 0 | 134217728 |
| khronos-real | humanwhocodes | 706 | 0.00 | 0.00 | 3 (3 to 3) | 8.00 | at least 0.38 | 0 | 0 | 134217728 |
| khronos-real | firstFit | 956 | 123.25 | 95.84 | 4 (4 to 4) | 0.00 | 0.40 | 0 | 111160 | 0 |
| khronos-real | bestFit | 991 | 50.68 | 39.40 | 3 (3 to 3) | 0.00 | 0.40 | 0 | 47640 | 0 |
| khronos-real | pool | 997 | 104.63 | 82.15 | 4 (4 to 4) | 0.00 | 0.40 | 0 | 98712 | 0 |
| khronos-real | halfFit | 973 | 107.80 | 84.77 | 4 (4 to 4) | 0.00 | 0.40 | 0 | 99240 | 0 |
| khronos-real | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| khronos-real | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| tiles-dingo | thingCompact | 618 | 0.00 | 0.00 | 3 (3 to 3) | 8.00 | at least 1.99 | 32 | 0 | 33554432 |
| tiles-dingo | thingNoCompact | 519 | 0.00 | 0.00 | 3 (3 to 3) | 8.00 | at least 2.00 | 32 | 0 | 33554432 |
| tiles-dingo | memoryAllocator | 560 | 0.00 | 0.00 | 845 (845 to 845) | 0.00 | 1.97 | 0 | 0 | 33554432 |
| tiles-dingo | humanwhocodes | 522 | 0.00 | 0.00 | 5 (5 to 5) | 8.00 | at least 1.99 | 0 | 0 | 33554432 |
| tiles-dingo | firstFit | 613 | 105.85 | 83.95 | 6 (6 to 6) | 0.00 | 1.97 | 0 | 64624 | 0 |
| tiles-dingo | bestFit | 641 | 43.48 | 34.54 | 5 (5 to 5) | 0.00 | 1.98 | 0 | 27696 | 0 |
| tiles-dingo | pool | 642 | 92.23 | 74.25 | 7 (7 to 7) | 0.00 | 1.98 | 0 | 58824 | 0 |
| tiles-dingo | halfFit | 601 | 99.71 | 80.32 | 8 (8 to 8) | 0.00 | 1.97 | 0 | 59352 | 0 |
| tiles-dingo | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| tiles-dingo | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| nodeperf | thingCompact | 1549 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 1.11 | 32 | 0 | 2097152 |
| nodeperf | thingNoCompact | 1429 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 1.11 | 32 | 0 | 2097152 |
| nodeperf | memoryAllocator | 1616 | 0.00 | 0.00 | 681 (681 to 681) | 0.00 | 1.12 | 0 | 0 | 2097152 |
| nodeperf | humanwhocodes | 1373 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 1.11 | 0 | 0 | 2097152 |
| nodeperf | firstFit | 1508 | 78.27 | 77.82 | 2 (2 to 2) | 0.00 | 1.11 | 0 | 117992 | 0 |
| nodeperf | bestFit | 1624 | 31.14 | 30.96 | 2 (2 to 2) | 0.00 | 1.12 | 0 | 50568 | 0 |
| nodeperf | pool | 1624 | 64.41 | 64.04 | 3 (3 to 3) | 0.00 | 1.12 | 0 | 104568 | 0 |
| nodeperf | halfFit | 1459 | 72.02 | 71.61 | 3 (3 to 3) | 0.00 | 1.11 | 0 | 105096 | 0 |
| nodeperf | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| nodeperf | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| phase-6M | thingCompact | 4018 | 0.00 | 0.00 | 0 (0 to 0) | 8.00 | at least 3.49 | 32 | 0 | 6291456 |
| phase-6M | thingNoCompact | 3686 | 0.00 | 0.00 | 0 (0 to 0) | 8.00 | at least 3.49 | 32 | 0 | 6291456 |
| phase-6M | memoryAllocator | 4050 | 0.00 | 0.00 | 627 (627 to 627) | 0.00 | 3.49 | 0 | 0 | 6291456 |
| phase-6M | humanwhocodes | 2261 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 3.49 | 0 | 0 | 6291456 |
| phase-6M | firstFit | 3712 | 83.11 | 77.30 | 1 (1 to 1) | 0.00 | 3.49 | 0 | 307720 | 0 |
| phase-6M | bestFit | 4058 | 32.54 | 30.27 | 1 (1 to 1) | 0.00 | 3.49 | 0 | 131880 | 0 |
| phase-6M | pool | 4058 | 65.92 | 61.39 | 1 (1 to 1) | 0.00 | 3.49 | 0 | 267192 | 0 |
| phase-6M | halfFit | 3910 | 68.62 | 63.89 | 1 (1 to 1) | 0.00 | 3.49 | 0 | 267720 | 0 |
| phase-6M | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| phase-6M | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| mesh-32M | thingCompact | 1747 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 3.49 | 32 | 0 | 33554432 |
| mesh-32M | thingNoCompact | 1631 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 3.49 | 32 | 0 | 33554432 |
| mesh-32M | memoryAllocator | 1752 | 0.00 | 0.00 | 839 (839 to 839) | 0.00 | 3.49 | 0 | 0 | 33554432 |
| mesh-32M | humanwhocodes | 1554 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 3.50 | 0 | 0 | 33554432 |
| mesh-32M | firstFit | 1728 | 65.86 | 64.40 | 2 (2 to 2) | 0.00 | 3.49 | 0 | 113736 | 0 |
| mesh-32M | bestFit | 1777 | 27.45 | 26.84 | 1 (1 to 1) | 0.00 | 3.49 | 0 | 48744 | 0 |
| mesh-32M | pool | 1775 | 56.87 | 55.65 | 2 (2 to 2) | 0.00 | 3.49 | 0 | 100920 | 0 |
| mesh-32M | halfFit | 1645 | 61.75 | 60.42 | 2 (2 to 2) | 0.00 | 3.49 | 0 | 101448 | 0 |
| mesh-32M | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| mesh-32M | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| msg | thingCompact | 908 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 3.50 | 32 | 0 | 1048576 |
| msg | thingNoCompact | 708 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 3.50 | 32 | 0 | 1048576 |
| msg | memoryAllocator | 887 | 0.00 | 0.00 | 840 (840 to 840) | 0.00 | 3.51 | 0 | 0 | 1048576 |
| msg | humanwhocodes | 407 | 0.00 | 0.00 | 7 (7 to 7) | 8.00 | at least 3.48 | 0 | 0 | 1048576 |
| msg | firstFit | 825 | 87.90 | 82.35 | 4 (4 to 4) | 0.00 | 3.51 | 0 | 72296 | 0 |
| msg | bestFit | 923 | 33.69 | 31.58 | 4 (4 to 4) | 0.00 | 3.50 | 0 | 30984 | 0 |
| msg | pool | 926 | 70.83 | 66.62 | 5 (5 to 5) | 0.00 | 3.50 | 0 | 65400 | 0 |
| msg | halfFit | 908 | 72.88 | 68.59 | 5 (5 to 5) | 0.00 | 3.51 | 0 | 65928 | 0 |
| msg | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| msg | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| repeat-prim | thingCompact | 1234 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 0.41 | 32 | 0 | 4194304 |
| repeat-prim | thingNoCompact | 1085 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 0.40 | 32 | 0 | 4194304 |
| repeat-prim | memoryAllocator | 1243 | 0.00 | 0.00 | 1221 (1221 to 1221) | 0.00 | 0.42 | 0 | 0 | 4194304 |
| repeat-prim | humanwhocodes | 1025 | 0.00 | 0.00 | 3 (3 to 3) | 8.00 | at least 0.41 | 0 | 0 | 4194304 |
| repeat-prim | firstFit | 1086 | 97.69 | 92.41 | 3 (3 to 3) | 0.00 | 0.40 | 0 | 105672 | 0 |
| repeat-prim | bestFit | 1292 | 35.14 | 33.25 | 3 (3 to 3) | 0.00 | 0.40 | 0 | 45288 | 0 |
| repeat-prim | pool | 1288 | 73.17 | 69.39 | 4 (4 to 4) | 0.00 | 0.40 | 0 | 94008 | 0 |
| repeat-prim | halfFit | 1203 | 78.93 | 74.86 | 4 (4 to 4) | 0.00 | 0.41 | 0 | 94536 | 0 |
| repeat-prim | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| repeat-prim | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| repeat-near | thingCompact | 341 | 0.00 | 0.00 | 4 (4 to 4) | 8.00 | at least 4.00 | 32 | 0 | 1048576 |
| repeat-near | thingNoCompact | 285 | 0.00 | 0.00 | 5 (5 to 5) | 8.00 | at least 4.00 | 32 | 0 | 1048576 |
| repeat-near | memoryAllocator | 347 | 0.00 | 0.00 | 1581 (1581 to 1581) | 0.00 | 4.00 | 0 | 0 | 1048576 |
| repeat-near | humanwhocodes | 290 | 0.00 | 0.00 | 9 (9 to 9) | 8.00 | at least 4.00 | 0 | 0 | 1048576 |
| repeat-near | firstFit | 308 | 93.55 | 88.23 | 11 (11 to 11) | 0.00 | 4.00 | 0 | 28784 | 0 |
| repeat-near | bestFit | 352 | 35.11 | 33.12 | 10 (10 to 10) | 0.00 | 4.00 | 0 | 12336 | 0 |
| repeat-near | pool | 346 | 81.27 | 77.21 | 13 (13 to 13) | 0.00 | 4.00 | 0 | 28104 | 0 |
| repeat-near | halfFit | 324 | 88.44 | 84.09 | 13 (13 to 13) | 0.00 | 4.00 | 0 | 28632 | 0 |
| repeat-near | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| repeat-near | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| grow | thingCompact | 1318 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 0.00 | 32 | 0 | 4194304 |
| grow | thingNoCompact | 1359 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 0.00 | 32 | 0 | 4194304 |
| grow | memoryAllocator | 1170 | 0.00 | 0.00 | 874 (874 to 874) | 0.00 | 0.00 | 0 | 0 | 4194304 |
| grow | humanwhocodes | 1140 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.00 | 0 | 0 | 4194304 |
| grow | firstFit | 1360 | 79.49 | 61.77 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 106344 | 0 |
| grow | bestFit | 1148 | 40.80 | 31.62 | 2 (2 to 2) | 0.00 | 0.00 | 0 | 45576 | 0 |
| grow | pool | 1147 | 84.58 | 66.30 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 94584 | 0 |
| grow | halfFit | 1148 | 84.91 | 66.66 | 3 (3 to 3) | 0.00 | 0.00 | 0 | 95112 | 0 |
| grow | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| grow | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| khronos-156 | thingCompact | 782 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.69 | 32 | 0 | 67108864 |
| khronos-156 | thingNoCompact | 705 | 0.00 | 0.00 | 1 (1 to 1) | 8.00 | at least 0.69 | 32 | 0 | 67108864 |
| khronos-156 | memoryAllocator | 751 | 0.00 | 0.00 | 575 (575 to 575) | 0.00 | 0.70 | 0 | 0 | 67108864 |
| khronos-156 | humanwhocodes | 647 | 0.00 | 0.00 | 3 (3 to 3) | 8.00 | at least 0.66 | 0 | 0 | 67108864 |
| khronos-156 | firstFit | 787 | 185.99 | 116.91 | 4 (4 to 4) | 0.00 | 0.72 | 0 | 124096 | 0 |
| khronos-156 | bestFit | 812 | 82.30 | 52.79 | 4 (4 to 4) | 0.00 | 0.66 | 0 | 53184 | 0 |
| khronos-156 | pool | 811 | 170.01 | 110.92 | 5 (5 to 5) | 0.00 | 0.66 | 0 | 109800 | 0 |
| khronos-156 | halfFit | 807 | 171.58 | 112.24 | 5 (5 to 5) | 0.00 | 0.66 | 0 | 110328 | 0 |
| khronos-156 | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| khronos-156 | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| tiles-legion | thingCompact | 65 | 0.00 | 0.00 | 24 (24 to 24) | 8.00 | at least 2.10 | 32 | 0 | 8388608 |
| tiles-legion | thingNoCompact | 60 | 0.00 | 0.00 | 23 (23 to 23) | 8.00 | at least 2.02 | 32 | 0 | 8388608 |
| tiles-legion | memoryAllocator | 60 | 0.00 | 0.00 | 912 (912 to 912) | 0.00 | 2.04 | 0 | 0 | 8388608 |
| tiles-legion | humanwhocodes | 62 | 0.00 | 0.00 | 39 (39 to 39) | 8.00 | at least 2.09 | 0 | 0 | 8388608 |
| tiles-legion | firstFit | 67 | 112.90 | 103.45 | 48 (48 to 48) | 0.00 | 2.06 | 0 | 7224 | 0 |
| tiles-legion | bestFit | 66 | 48.82 | 44.81 | 50 (50 to 50) | 0.00 | 2.07 | 0 | 3096 | 0 |
| tiles-legion | pool | 65 | 152.04 | 143.93 | 70 (70 to 70) | 0.00 | 2.08 | 0 | 9624 | 0 |
| tiles-legion | halfFit | 64 | 163.58 | 155.19 | 60 (60 to 60) | 0.00 | 2.08 | 0 | 10152 | 0 |
| tiles-legion | control: objectPerBlock | - | - | - | 59 (59 to 59) | - | - | - | - | - |
| tiles-legion | control: nothing | - | - | - | 3 (3 to 3) | - | - | - | - | - |
| tiles-m20 | thingCompact | 75 | 0.00 | 0.00 | 35 (35 to 35) | 8.00 | at least 2.21 | 32 | 0 | 67108864 |
| tiles-m20 | thingNoCompact | 73 | 0.00 | 0.00 | 27 (27 to 27) | 8.00 | at least 2.26 | 32 | 0 | 67108864 |
| tiles-m20 | memoryAllocator | 68 | 0.00 | 0.00 | 1055 (1055 to 1055) | 0.00 | 2.26 | 0 | 0 | 67108864 |
| tiles-m20 | humanwhocodes | 76 | 0.00 | 0.00 | 24 (24 to 24) | 8.00 | at least 2.17 | 0 | 0 | 67108864 |
| tiles-m20 | firstFit | 79 | 126.66 | 119.67 | 78 (78 to 78) | 0.00 | 2.20 | 0 | 9240 | 0 |
| tiles-m20 | bestFit | 71 | 59.31 | 56.06 | 73 (73 to 73) | 0.00 | 2.24 | 0 | 3960 | 0 |
| tiles-m20 | pool | 71 | 169.11 | 162.57 | 103 (103 to 103) | 0.00 | 2.24 | 0 | 11352 | 0 |
| tiles-m20 | halfFit | 73 | 175.83 | 169.29 | 103 (103 to 103) | 0.00 | 2.24 | 0 | 11880 | 0 |
| tiles-m20 | control: objectPerBlock | - | - | - | 58 (58 to 58) | - | - | - | - | - |
| tiles-m20 | control: nothing | - | - | - | 2 (2 to 2) | - | - | - | - | - |
| tiles-schiphol | thingCompact | 396 | 0.00 | 0.00 | 4 (4 to 4) | 8.00 | at least 3.35 | 32 | 0 | 16777216 |
| tiles-schiphol | thingNoCompact | 328 | 0.00 | 0.00 | 6 (6 to 6) | 8.00 | at least 3.33 | 32 | 0 | 16777216 |
| tiles-schiphol | memoryAllocator | 333 | 0.00 | 0.00 | 890 (890 to 890) | 0.00 | 3.36 | 0 | 0 | 16777216 |
| tiles-schiphol | humanwhocodes | 295 | 0.00 | 0.00 | 10 (10 to 10) | 8.00 | at least 3.36 | 0 | 0 | 16777216 |
| tiles-schiphol | firstFit | 364 | 151.13 | 126.55 | 10 (10 to 10) | 0.00 | 3.34 | 0 | 52640 | 0 |
| tiles-schiphol | bestFit | 343 | 72.71 | 60.92 | 9 (9 to 9) | 0.00 | 3.37 | 0 | 22560 | 0 |
| tiles-schiphol | pool | 346 | 155.20 | 132.06 | 13 (13 to 13) | 0.00 | 3.37 | 0 | 48552 | 0 |
| tiles-schiphol | halfFit | 339 | 159.35 | 136.10 | 13 (13 to 13) | 0.00 | 3.37 | 0 | 49080 | 0 |
| tiles-schiphol | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| tiles-schiphol | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| audio | thingCompact | 153 | 0.00 | 0.00 | 11 (11 to 11) | 8.00 | at least 0.82 | 32 | 0 | 134217728 |
| audio | thingNoCompact | 147 | 0.00 | 0.00 | 11 (11 to 11) | 8.00 | at least 0.84 | 32 | 0 | 134217728 |
| audio | memoryAllocator | 153 | 0.00 | 0.00 | 764 (764 to 764) | 0.00 | 0.83 | 0 | 0 | 134217728 |
| audio | humanwhocodes | 144 | 0.00 | 0.00 | 20 (20 to 20) | 8.00 | at least 0.83 | 0 | 0 | 134217728 |
| audio | firstFit | 148 | 115.69 | 98.77 | 24 (24 to 24) | 0.00 | 0.81 | 0 | 16912 | 0 |
| audio | bestFit | 155 | 47.55 | 40.59 | 23 (23 to 23) | 0.00 | 0.86 | 0 | 7248 | 0 |
| audio | pool | 155 | 117.36 | 103.55 | 32 (32 to 32) | 0.00 | 0.84 | 0 | 17928 | 0 |
| audio | halfFit | 152 | 123.41 | 109.24 | 33 (33 to 33) | 0.00 | 0.81 | 0 | 18456 | 0 |
| audio | control: objectPerBlock | - | - | - | 58 (58 to 58) | - | - | - | - | - |
| audio | control: nothing | - | - | - | 2 (2 to 2) | - | - | - | - | - |
| building | thingCompact | 704 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.12 | 32 | 0 | 2097152 |
| building | thingNoCompact | 666 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 0.12 | 32 | 0 | 2097152 |
| building | memoryAllocator | 702 | 0.00 | 0.00 | 723 (723 to 723) | 0.00 | 0.12 | 0 | 0 | 2097152 |
| building | humanwhocodes | 625 | 0.00 | 0.00 | 6 (6 to 6) | 8.00 | at least 0.12 | 0 | 0 | 2097152 |
| building | firstFit | 694 | 123.25 | 99.06 | 5 (5 to 5) | 0.00 | 0.12 | 0 | 82152 | 0 |
| building | bestFit | 694 | 52.62 | 42.22 | 5 (5 to 5) | 0.00 | 0.12 | 0 | 35208 | 0 |
| building | pool | 696 | 109.90 | 89.18 | 7 (7 to 7) | 0.00 | 0.12 | 0 | 73848 | 0 |
| building | halfFit | 721 | 107.32 | 87.31 | 7 (7 to 7) | 0.00 | 0.12 | 0 | 74376 | 0 |
| building | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| building | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |
| mesh | thingCompact | 227 | 0.00 | 0.00 | 7 (7 to 7) | 8.00 | at least 3.52 | 32 | 0 | 4194304 |
| mesh | thingNoCompact | 216 | 0.00 | 0.00 | 7 (7 to 7) | 8.00 | at least 3.53 | 32 | 0 | 4194304 |
| mesh | memoryAllocator | 221 | 0.00 | 0.00 | 592 (592 to 592) | 0.00 | 3.53 | 0 | 0 | 4194304 |
| mesh | humanwhocodes | 221 | 0.00 | 0.00 | 12 (12 to 12) | 8.00 | at least 3.53 | 0 | 0 | 4194304 |
| mesh | firstFit | 227 | 81.11 | 72.05 | 14 (14 to 14) | 0.00 | 3.52 | 0 | 18312 | 0 |
| mesh | bestFit | 227 | 34.76 | 30.88 | 14 (14 to 14) | 0.00 | 3.52 | 0 | 7848 | 0 |
| mesh | pool | 227 | 84.73 | 76.96 | 19 (19 to 19) | 0.00 | 3.52 | 0 | 19128 | 0 |
| mesh | halfFit | 227 | 87.07 | 79.30 | 19 (19 to 19) | 0.00 | 3.52 | 0 | 19656 | 0 |
| mesh | control: objectPerBlock | - | - | - | 57 (57 to 57) | - | - | - | - | - |
| mesh | control: nothing | - | - | - | 1 (1 to 1) | - | - | - | - | - |
| phase | thingCompact | 660 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 3.47 | 32 | 0 | 1048576 |
| phase | thingNoCompact | 659 | 0.00 | 0.00 | 2 (2 to 2) | 8.00 | at least 3.47 | 32 | 0 | 1048576 |
| phase | memoryAllocator | 666 | 0.00 | 0.00 | 533 (533 to 533) | 0.00 | 3.47 | 0 | 0 | 1048576 |
| phase | humanwhocodes | 537 | 0.00 | 0.00 | 5 (5 to 5) | 8.00 | at least 3.49 | 0 | 0 | 1048576 |
| phase | firstFit | 661 | 82.00 | 72.31 | 5 (5 to 5) | 0.00 | 3.47 | 0 | 53704 | 0 |
| phase | bestFit | 666 | 34.82 | 30.71 | 5 (5 to 5) | 0.00 | 3.47 | 0 | 23016 | 0 |
| phase | pool | 666 | 74.83 | 66.61 | 6 (6 to 6) | 0.00 | 3.47 | 0 | 49464 | 0 |
| phase | halfFit | 665 | 75.84 | 67.60 | 7 (7 to 7) | 0.00 | 3.47 | 0 | 49992 | 0 |
| phase | control: objectPerBlock | - | - | - | 56 (56 to 56) | - | - | - | - | - |
| phase | control: nothing | - | - | - | 0 (0 to 0) | - | - | - | - | - |

## Checks of the runner

larson has room for twice its peak, so nobody who reuses space should refuse. thingNoCompact does not merge, so it can. Seeds with a refusal:

| Table | Contestant | Reuses space | Seeds with a refusal |
|---|---|---|---|
| R4 | playcanvas | yes | 0/40 |
| R4 | whole | yes | 0/40 |
| R4 | bump | no | 40/40 |
| R4 | firstFit | yes | 0/40 |
| R4 | bestFit | yes | 0/40 |
| R4 | draft4 | yes | 0/40 |
| R4 | pool | yes | 0/40 |
| R4 | halfFit | yes | 0/40 |
| B1 | thingCompact | yes | 0/40 |
| B1 | thingNoCompact | yes | 40/40 |
| B1 | memoryAllocator | yes | 0/40 |
| B1 | humanwhocodes | yes | 0/40 |
| B1 | firstFit | yes | 0/40 |
| B1 | bestFit | yes | 0/40 |
| B1 | pool | yes | 0/40 |
| B1 | halfFit | yes | 0/40 |

- control refusesTooEarly: noticed on 40 of 40 seeds of nodeperf
- control keepsExtra: noticed on 40 of 40 seeds of nodeperf
