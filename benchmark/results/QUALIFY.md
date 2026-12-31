# Qualification: seeds 1..40, 4000 steps, length 4096, at most 256 live. A safety load, not a fill measurement.
Oracle.mjs sha256 5065222dccd5ad6af13583e55f56d1df47cb5ad8b7c9c93e865ed798b802efd1
Adapters.mjs sha256 06ec04f2fb9be25201ef5f24da2cfef4418fcfe59f09671c0ca5667ec9bc2f3e
Foils.mjs sha256 1b3e72f73236dcf9ac0157385d788053513115828f3024b82ef573da8f5d912a
Pool.mjs sha256 2726e3f2d87597a75e918573d0f5efdbb204a7b617287172a381616dbc369f67
HalfFit.mjs sha256 d69b87680b42a571e1103081153897adb687b03c647c6e8d397d12a1cc1d6a91
../Tlsf.js sha256 680a3c0053ab98cc3785df20c79d481e55e3da5b89345d394f64f16f2bda4f43
Qualify.mjs sha256 0035cb16edbe472794bae7a0959f5d11f61e92b5792a2fee99829345dc16fc6a

## Group R, 4 bytes per unit, 30% of the requests aligned to one of 1, 3, 5, 6, 7, 12 units
| Contestant | Overlap | Range | Alignment | Payload | Size | Moves | Growth | Free | Space comes back | as claimed | False refusals | without aligned requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| playcanvas | pass | pass | pass | pass | pass | pass | pass | n/a | yes (40/40) | yes | 90 of 6021 | 0 of 5788 |
| playcanvasStep | pass | pass | pass | pass | pass | pass | pass | n/a | yes (40/40) | yes | 104 of 6092 | 0 of 6086 |
| whole | pass | pass | pass | pass | pass | pass | pass | pass | NO (0/40) | yes | 797 of 9074 | 583 of 9346 |
| bump | pass | pass | pass | pass | pass | pass | pass | pass | NO (0/40) | yes | 104543 of 105573 | 103187 of 104282 |
| firstFit | pass | pass | pass | pass | pass | n/a | pass | pass | yes (40/40) | yes | 79 of 6092 | 0 of 6150 |
| bumpFloor | NOT COVERED | NOT COVERED | NOT COVERED | NOT COVERED | n/a | n/a | NOT COVERED | n/a | NO (0/40) | yes | 151113 of 151530 | 150759 of 151182 |
| bestFit | pass | pass | pass | pass | pass | n/a | pass | pass | yes (40/40) | yes | 110 of 6314 | 0 of 6066 |
| pool | pass | pass | pass | pass | pass | n/a | pass | pass | yes (40/40) | yes | 13 of 6271 | 0 of 6046 |
| halfFit | pass | pass | pass | pass | pass | n/a | pass | pass | yes (40/40) | yes | 66 of 6287 | 0 of 6128 |

The last two columns: for an aligned request the adapter asks for n + a - 1 units, so a refusal counted as false can be the padding's, not the search's. The last column is a second run of the same seeds without aligned requests.

pool and halfFit align by themselves: their adapter asks for n and a. The module looks for a free range of n + a - 1 units and then at one range of its highest class, so here too a refusal can be false.

Exact searches once more, 65536 units, 1 byte per unit, no aligned requests
| Contestant | verdict | space comes back | false refusals |
| --- | --- | --- | --- |
| firstFit | pass | 40/40 | 0 of 5589 |
| bestFit | pass | 40/40 | 0 of 5565 |
| pool | pass | 40/40 | 0 of 5615 |
| halfFit | pass | 40/40 | 0 of 5568 |

Coverage, summed over the seeds
| Contestant | allocs | frees | refusals | reuse | aligned | grows | beyond | compacts | moves | maxLive | other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| playcanvas | 84164 | 84164 | 6021 | 77620 | 19559 | 120 | 10006 | 2539 | 121059 | 159 | - |
| playcanvasStep | 84080 | 84080 | 6092 | 77581 | 19621 | 120 | 10524 | 2505 | 18558 | 162 | - |
| whole | 81607 | 81607 | 9074 | 74755 | 18913 | 120 | 11575 | 2491 | 85322 | 136 | - |
| bump | 30878 | 30878 | 105573 | 23329 | 6802 | 120 | 4559 | 989 | 33728 | 147 | - |
| firstFit | 84390 | 84390 | 6092 | 77910 | 19630 | 120 | 8774 | 0 | 0 | 171 | - |
| bumpFloor | 7814 | 7814 | 151530 | 0 | 1094 | 120 | 1413 | 0 | 0 | 136 | - |
| bestFit | 83846 | 83846 | 6314 | 77312 | 19453 | 120 | 10388 | 0 | 0 | 155 | - |
| pool | 83701 | 83701 | 6271 | 77070 | 19425 | 120 | 11063 | 0 | 0 | 179 | - |
| halfFit | 83872 | 83872 | 6287 | 77203 | 19429 | 120 | 9864 | 0 | 0 | 153 | - |

Formulas on fresh instances, 72 sizes (1 .. 64, 100 .. 65537), 8 blocks each
| Contestant | firstOffset | holds | charged(n) holds | charged(1), (64), (1000) |
| --- | --- | --- | --- | --- |
| playcanvas | 0 | yes | yes | 1, 64, 1000 |
| playcanvasStep | 0 | yes | yes | 1, 64, 1000 |
| whole | 0 | yes | yes | 1, 64, 1000 |
| bump | 0 | yes | yes | 1, 64, 1000 |
| firstFit | 0 | yes | yes | 1, 64, 1000 |
| bumpFloor | 0 | yes | yes | 1, 64, 1000 |
| bestFit | 0 | yes | yes | 1, 64, 1000 |
| pool | 0 | yes | yes | 1, 64, 1000 |
| halfFit | 0 | yes | yes | 1, 64, 1000 |

Findings
- none

n/a, with the reason
- playcanvas, resize: the module has no call that changes the size of a block
- playcanvas, free: the module never says that a free failed
- playcanvasStep, resize: the module has no call that changes the size of a block
- playcanvasStep, free: the module never says that a free failed
- whole, resize: not modelled
- bump, resize: not modelled
- firstFit, compact: the control differs from the pool in the search only; moves are not part of it
- firstFit, resize: not modelled
- bumpFloor, size: keeps no record of a block
- bumpFloor, compact: keeps no record of a block
- bumpFloor, resize: not modelled
- bumpFloor, free: the module never says that a free failed
- bumpFloor, NOT COVERED: no finding, but no unit was ever handed out twice, and the oracle asks for that; its free does nothing, so it never can be
- bestFit, compact: the foil shows a search; moves are not part of it
- bestFit, resize: not modelled
- pool, compact: version 1.0.1 has no call that moves live blocks
- pool, resize: version 1.0.1 has no call that changes the size of a block
- halfFit, compact: version 1.0.1 has no call that moves live blocks
- halfFit, resize: version 1.0.1 has no call that changes the size of a block
- noop is not in the table: places nothing: every block lies at 0

## Group B, 1 byte per unit, one alignment per row
| Contestant | Overlap | Range | Alignment | Payload | Size | Moves | Growth | Free | Space comes back | as claimed | False refusals | without aligned requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| thingCompact@8 | pass | pass | pass | pass | n/a | n/a | n/a | pass | yes (40/40) | yes | n/a | n/a |
| thingCompact@16 | pass | pass | pass | pass | n/a | n/a | n/a | pass | yes (40/40) | yes | n/a | n/a |
| thingNoCompact@8 | pass | pass | pass | pass | n/a | n/a | n/a | pass | NO (0/40) | yes | n/a | n/a |
| thingNoCompact@16 | pass | pass | pass | pass | n/a | n/a | n/a | pass | NO (0/40) | yes | n/a | n/a |
| memoryAllocator@8 | pass | pass | pass | pass | pass | n/a | n/a | n/a | NO (0/40) | yes | n/a | n/a |
| memoryAllocator@16 | pass | pass | pass | pass | pass | n/a | n/a | n/a | NO (0/40) | yes | n/a | n/a |
| humanwhocodes@8 | pass | pass | pass | pass | n/a | n/a | n/a | pass | NO (0/40) | yes | n/a | n/a |
| humanwhocodes@16 | pass | pass | pass | pass | n/a | n/a | n/a | pass | NO (0/40) | yes | n/a | n/a |

Coverage, summed over the seeds
| Contestant | allocs | frees | refusals | reuse | aligned | grows | beyond | compacts | moves | maxLive | other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| thingCompact@8 | 81640 | 81640 | 7797 | 76719 | 0 | 0 | 0 | 0 | 0 | 119 | - |
| thingCompact@16 | 81294 | 81294 | 7714 | 76421 | 0 | 0 | 0 | 0 | 0 | 98 | - |
| thingNoCompact@8 | 80353 | 80353 | 9928 | 75540 | 0 | 0 | 0 | 0 | 0 | 119 | - |
| thingNoCompact@16 | 78988 | 78988 | 11432 | 74238 | 0 | 0 | 0 | 0 | 0 | 99 | - |
| memoryAllocator@8 | 83025 | 83025 | 6374 | 77537 | 0 | 0 | 0 | 0 | 0 | 140 | spills 6414 (probes included) |
| memoryAllocator@16 | 82626 | 82626 | 6591 | 77516 | 0 | 0 | 0 | 0 | 0 | 132 | spills 6631 (probes included) |
| humanwhocodes@8 | 79493 | 79493 | 10483 | 74462 | 0 | 0 | 0 | 0 | 0 | 112 | threw 5129 (probes included) |
| humanwhocodes@16 | 78552 | 78552 | 10904 | 74312 | 0 | 0 | 0 | 0 | 0 | 83 | threw 6728 (probes included) |

Formulas on fresh instances, 72 sizes (1 .. 64, 100 .. 65537), 8 blocks each
| Contestant | firstOffset | holds | charged(n) holds | charged(1), (64), (1000) |
| --- | --- | --- | --- | --- |
| thingCompact@8 | 40 | yes | yes | 16, 72, 1008 |
| thingCompact@16 | 48 | yes | yes | 16, 80, 1008 |
| thingNoCompact@8 | 40 | yes | yes | 16, 72, 1008 |
| thingNoCompact@16 | 48 | yes | yes | 16, 80, 1008 |
| memoryAllocator@8 | 0 | yes | yes | 8, 64, 1000 |
| memoryAllocator@16 | 0 | yes | yes | 16, 64, 1008 |
| humanwhocodes@8 | 8 | yes | yes | 16, 72, 1008 |
| humanwhocodes@16 | 16 | yes | yes | 32, 80, 1024 |

Findings
- none

n/a, with the reason
- thingCompact, allocAligned: group B: one alignment for the whole pool, chosen at create()
- thingCompact, size: the block size is a protected method (pool.d.ts); no public call tells it
- thingCompact, grow: the module works on one ArrayBuffer of fixed length and has no call to extend it
- thingCompact, compact: the module has no call that moves live blocks; the option of this name merges free blocks
- thingCompact, resize: realloc has two open defects: https://codeberg.org/thi.ng/umbrella/issues/407 and https://codeberg.org/thi.ng/umbrella/issues/408
- thingNoCompact, allocAligned: group B: one alignment for the whole pool, chosen at create()
- thingNoCompact, size: the block size is a protected method (pool.d.ts); no public call tells it
- thingNoCompact, grow: the module works on one ArrayBuffer of fixed length and has no call to extend it
- thingNoCompact, compact: the module has no call that moves live blocks; the option of this name merges free blocks
- thingNoCompact, resize: realloc has two open defects: https://codeberg.org/thi.ng/umbrella/issues/407 and https://codeberg.org/thi.ng/umbrella/issues/408
- memoryAllocator, allocAligned: group B: one alignment for the whole pool, chosen at create(); the adapter rounds every size up to it
- memoryAllocator, grow: the module adds further buffers instead of extending one
- memoryAllocator, compact: the module has no call that moves live blocks
- memoryAllocator, resize: the module has no realloc
- memoryAllocator, free: the module never says that a free failed
- humanwhocodes, allocAligned: group B: one alignment for the whole pool, chosen at create(); the adapter pads every block (4 B at align 8, 12 B at align 16)
- humanwhocodes, size: the module has no size query; only the length of the view from read() would tell it
- humanwhocodes, grow: the module works on one ArrayBuffer of fixed length and has no call to extend it
- humanwhocodes, compact: the module has no call that moves live blocks
- humanwhocodes, resize: the module has no realloc
- all of group B, false refusals: the module's headers and rounding lie in the free units that the oracle sees, so a free run of n units does not mean that n fit

## Control firstFit: blocks visited per search, k free blocks of 1 unit before the one that fits
| k | search for 2 units (fits) | search for 65 units (refused) |
| --- | --- | --- |
| 16 | 17 | 17 |
| 32 | 33 | 33 |
| 64 | 65 | 65 |
| 128 | 129 | 129 |
| 256 | 257 | 257 |
| 512 | 513 | 513 |
| 1024 | 1025 | 1025 |
| 2048 | 2049 | 2049 |
| 4096 | 4097 | 4097 |
rises at every step: yes

## Versions, installed against package-lock.json (sha256 87ecee8e5284c667b53fbf14dced7f49b898dc90d9b0cb64c5e45d48a5a32f51)
- @foxglove/avl 1.0.0 = lock
- @humanwhocodes/memory 0.2.0 = lock, contestant
- @thi.ng/api 8.12.29 = lock
- @thi.ng/binary 3.7.1 = lock
- @thi.ng/checks 3.11.4 = lock
- @thi.ng/errors 2.6.20 = lock
- @thi.ng/malloc 6.1.155 = lock, contestant
- @types/webxr 0.5.24 = lock
- events 3.3.0 = lock
- memory-allocator 0.2.0 = lock, contestant
- playcanvas 2.25.0 = lock, contestant

sha256 of all result integers: 902f63746b24bc9d84f7efaaddd4544c05487fb6524dabc4ff8c180f6ce9b3e4
problems: none
