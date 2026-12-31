# Timing

Written by Timing.mjs from the raw files of Bench.mjs, which are not in git. How it is timed and what each word means: METHODOLOGY.md. One machine, one version of Node: a measurement and not a law.

- Every ratio is time of the pool / time of the other one. Below 1 the pool needs less time.
- faster, slower: the whole 95% interval lies below or above 1 by more than the mark of its cell (5%, or more if the twin shows more).
- Everybody runs as shipped, in a loop of one text. What V8 builds into it differs, see the last table.
- Intervals over 7 rounds are coarse. Only 1000 blocks and the replays have 15. The 95% are those of the bootstrap: over 7 rounds its interval is the 2nd to the 6th ratio, which holds the true median in 87.5% of cases; over 15 the 5th to the 12th, 92.3%.

Apple M4 Pro, 12 cores, darwin arm64 27.2.0, Node v26.8.2, V8 14.6.202.34-node.28.

| Part | Began | Host at the start | load1 at the start and the end | Rounds | Rounds with another busy node process | Counts as |
|---|---|---|---|---|---|---|
| s1000 | 2026-12-31T07:19:24.790Z | quiet | 2.09, 3.12 | 15 | 0 | quiet |
| s16-64 | 2026-12-31T07:27:49.260Z | quiet | 2.17, 3.55 | 7 | 1 | PRELIMINARY, no words |
| s256-4096 | 2026-12-31T07:36:38.021Z | quiet | 2.17, 2.06 | 7 | 0 | quiet |
| s16384 | 2026-12-31T07:45:03.713Z | quiet | 1.98, 1.45 | 7 | 0 | quiet |
| s65536 | 2026-12-31T07:56:04.140Z | quiet | 1.25, 2.24 | 7 | 0 | quiet |
| r-khronos | 2026-12-31T08:00:42.064Z | quiet | 1.75, 2.32 | 15 | 0 | quiet |
| r-nodeperf | 2026-12-31T08:02:46.840Z | quiet | 1.94, 2.56 | 15 | 0 | quiet |
| slowest | 2026-12-31T08:05:14.055Z | quiet | 1.98, 2.52 | 15 | 0 | quiet |

## Where the pool is slower

- newest/1000, firstFit (control): 3.148 (3.123 .. 3.200)
- newest/256, firstFit (control): 3.362 (2.408 .. 3.433)
- newest/4096, firstFit (control): 2.255 (2.187 .. 2.260)
- newest/16384, firstFit (control): 2.466 (2.452 .. 2.510)
- newest/65536, firstFit (control): 1.298 (1.228 .. 2.432)

Cells without a verdict, which this list cannot show: newest/16 (PRELIMINARY); shuffled/16 (PRELIMINARY); newest/64 (PRELIMINARY); shuffled/64 (PRELIMINARY).

## What the rules say

- K1, range allocators: FIRES. The pool is not faster than both rows of PlayCanvas in both replays, or there is no verdict, so no speed is claimed over range allocators.
- K1, byte allocators: does not fire. thi.ng is not faster at 1000 blocks in either order.

### Crossover: the smallest number of live blocks from which the pool is faster in every larger cell

| Against | newest | shuffled |
|---|---|---|
| playcanvas | 256 | 256 |
| firstFit (control) | none up to 65536 | 256 |
| thingCompact | 256 (no number of the other one at 65536) | 256 (no number of the other one at 65536) |
| thingNoCompact | 256 (no number of the other one at 65536) | 256 (no number of the other one at 16, 64, 65536) |
| memoryAllocator | 256 | 256 |
| humanwhocodes | 256 (no number of the other one at 65536) | 256 (no number of the other one at 65536) |
| `new Uint8Array(n)` | 256 | 256 |

## Pairs at a steady number of live blocks

### Group R, ranges, newest first: the block just allocated is freed

| pool / ... | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| playcanvas | 0.976 (0.946 .. 0.979) no verdict; may come from the place of the code | 0.642 (0.639 .. 0.649) no verdict | 0.389 (0.388 .. 0.390) faster | 0.294 (0.290 .. 0.300) faster | 0.306 (0.302 .. 0.308) faster | 0.320 (0.318 .. 0.323) faster | 0.324 (0.319 .. 0.332) faster |
| firstFit (control) | 4.269 (4.235 .. 4.307) no verdict | 3.779 (3.727 .. 3.872) no verdict | 3.362 (2.408 .. 3.433) slower | 3.148 (3.123 .. 3.200) slower | 2.255 (2.187 .. 2.260) slower | 2.466 (2.452 .. 2.510) slower | 1.298 (1.228 .. 2.432) slower |

### Group B, bytes, newest first: the block just allocated is freed

| pool / ... | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| thingCompact | 0.381 (0.379 .. 0.381) no verdict | 0.108 (0.104 .. 0.109) no verdict | 0.025 (0.025 .. 0.025) faster | 0.006 (0.006 .. 0.006) faster | 0.001 (0.001 .. 0.001) faster | 0.000 (0.000 .. 0.000) faster | no number, capped: the set-up over 20 s |
| thingNoCompact | 0.273 (0.272 .. 0.276) no verdict | 0.090 (0.088 .. 0.091) no verdict | 0.045 (0.045 .. 0.046) faster | 0.036 (0.034 .. 0.037) faster | 0.032 (0.032 .. 0.033) faster | 0.030 (0.030 .. 0.031) faster | no number, capped: the set-up over 20 s |
| memoryAllocator | 0.109 (0.103 .. 0.131) no verdict | 0.118 (0.114 .. 0.119) no verdict | 0.110 (0.108 .. 0.111) faster | 0.101 (0.095 .. 0.107) faster | 0.091 (0.088 .. 0.093) faster | 0.058 (0.055 .. 0.059) faster | 0.027 (0.027 .. 0.028) faster |
| humanwhocodes | 0.169 (0.166 .. 0.180) no verdict | 0.142 (0.140 .. 0.151) no verdict | 0.113 (0.112 .. 0.114) faster | 0.137 (0.128 .. 0.140) faster | 0.078 (0.077 .. 0.079) faster | 0.073 (0.072 .. 0.074) faster | no number, capped: the set-up over 20 s |
| `new Uint8Array(n)` | 0.347 (0.322 .. 0.379) no verdict | 0.301 (0.288 .. 0.326) no verdict | 0.303 (0.296 .. 0.308) faster | 0.286 (0.252 .. 0.293) faster | 0.239 (0.229 .. 0.266) faster | 0.293 (0.280 .. 0.311) faster | 0.201 (0.195 .. 0.210) faster |

### ns per pair, newest

Median of the processes (least .. most).

| Contestant | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| pool | 38.4 (37.7 .. 39.2) | 36.8 (36.1 .. 38.2) | 33.2 (33.0 .. 33.9) | 31.1 (30.5 .. 32.3) | 29.8 (29.7 .. 30.0) | 30.1 (29.9 .. 30.7) | 30.4 (29.8 .. 31.4) |
| twin | 39.1 (37.8 .. 40.3) | 37.0 (35.8 .. 37.9) | 33.3 (32.9 .. 33.7) | 31.2 (30.3 .. 32.1) | 29.7 (29.6 .. 30.1) | 30.2 (30.1 .. 31.6) | 30.2 (29.9 .. 31.2) |
| slowed | 60.5 (59.1 .. 63.0) | 55.5 (53.8 .. 58.2) | 52.9 (50.0 .. 54.0) | 52.8 (50.2 .. 54.4) | 43.3 (41.5 .. 44.4) | 52.3 (51.9 .. 54.0) | 47.0 (46.0 .. 48.3) |
| playcanvas | 39.8 (38.9 .. 40.6) | 57.2 (56.0 .. 58.2) | 85.2 (82.7 .. 86.4) | 106.0 (100.7 .. 109.7) | 97.3 (96.5 .. 102.6) | 94.0 (93.2 .. 94.4) | 94.1 (93.5 .. 95.3) |
| firstFit (control) | 9.0 (8.9 .. 9.2) | 9.8 (9.6 .. 9.9) | 9.8 (9.7 .. 14.3) | 9.8 (9.7 .. 10.1) | 13.2 (13.1 .. 16.3) | 12.2 (12.0 .. 12.3) | 24.2 (12.3 .. 24.7) |
| noop | 1.0 (1.0 .. 1.0) | 1.0 (0.9 .. 1.0) | 1.0 (1.0 .. 1.0) | 1.0 (0.9 .. 1.0) | 1.0 (0.9 .. 1.0) | 1.0 (0.9 .. 1.1) | 1.0 (0.9 .. 1.0) |
| poolBytes | 38.1 (37.6 .. 38.9) | 33.7 (32.6 .. 35.0) | 29.8 (29.1 .. 30.3) | 29.1 (27.1 .. 30.0) | 28.9 (26.7 .. 29.1) | 27.6 (27.4 .. 29.9) | 27.4 (26.9 .. 28.3) |
| thingCompact | 101.2 (98.4 .. 104.1) | 316.3 (309.5 .. 324.5) | 1197.3 (1193.2 .. 1204.1) | 4764.6 (4643.3 .. 5004.2) | 55512.0 (51773.3 .. 56133.6) | 237125.3 (234695.9 .. 239376.7) | capped: the set-up over 20 s |
| thingNoCompact | 140.2 (136.5 .. 142.7) | 380.1 (349.3 .. 385.8) | 660.4 (636.6 .. 672.7) | 807.8 (735.9 .. 839.6) | 891.9 (868.9 .. 915.7) | 912.2 (897.8 .. 918.0) | capped: the set-up over 20 s |
| memoryAllocator | 346.4 (278.8 .. 400.3) | 290.9 (276.4 .. 308.1) | 269.8 (266.5 .. 283.4) | 281.7 (264.3 .. 391.6) | 317.5 (308.1 .. 328.8) | 474.3 (456.1 .. 516.2) | 1009.7 (1003.0 .. 1028.6) |
| humanwhocodes | 227.4 (208.9 .. 244.9) | 239.3 (216.2 .. 248.0) | 264.6 (260.4 .. 265.3) | 210.7 (208.4 .. 237.3) | 370.3 (363.6 .. 378.3) | 377.6 (371.8 .. 386.2) | capped: the set-up over 20 s |
| `new Uint8Array(n)` | 112.0 (98.6 .. 124.3) | 111.6 (101.0 .. 121.9) | 98.2 (96.9 .. 101.1) | 100.9 (98.3 .. 119.4) | 119.6 (105.2 .. 126.3) | 94.6 (88.5 .. 103.2) | 136.3 (127.2 .. 141.2) |

### Group R, ranges, shuffled: a block from a prepared list is freed, the next one takes its place

| pool / ... | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| playcanvas | 0.923 (0.906 .. 0.934) no verdict; may come from the place of the code | 1.006 (1.003 .. 1.037) no verdict; may come from the place of the code | 0.845 (0.818 .. 0.852) faster | 0.621 (0.616 .. 0.634) faster | 0.547 (0.545 .. 0.554) faster | 0.463 (0.454 .. 0.466) faster | 0.298 (0.297 .. 0.332) faster |
| firstFit (control) | 1.827 (1.777 .. 1.859) no verdict | 1.404 (1.399 .. 1.406) no verdict | 0.816 (0.811 .. 0.835) faster | 0.245 (0.227 .. 0.269) faster | 0.114 (0.109 .. 0.115) faster | 0.018 (0.014 .. 0.021) faster | 0.002 (0.002 .. 0.002) faster |

### Group B, bytes, shuffled: a block from a prepared list is freed, the next one takes its place

| pool / ... | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| thingCompact | 0.488 (0.474 .. 0.499) no verdict | 0.198 (0.195 .. 0.200) no verdict | 0.062 (0.061 .. 0.062) faster | 0.017 (0.016 .. 0.017) faster | 0.002 (0.002 .. 0.002) faster | 0.000 (0.000 .. 0.000) faster | no number, capped: the set-up over 20 s |
| thingNoCompact | no number, refused: refused at step 151 | no number, refused: refused at step 2289 | 0.009 (0.008 .. 0.009) faster | 0.004 (0.004 .. 0.004) faster | 0.002 (0.002 .. 0.002) faster | 0.000 (0.000 .. 0.001) faster | no number, capped: the set-up over 20 s |
| memoryAllocator | no number, refused: the module wants another buffer | 0.175 (0.171 .. 0.177) no verdict | 0.149 (0.147 .. 0.151) faster | 0.123 (0.120 .. 0.128) faster | 0.120 (0.109 .. 0.127) faster | 0.073 (0.073 .. 0.076) faster | 0.059 (0.059 .. 0.061) faster |
| humanwhocodes | 0.166 (0.155 .. 0.175) no verdict | 0.101 (0.099 .. 0.104) no verdict | 0.036 (0.035 .. 0.036) faster | 0.008 (0.008 .. 0.008) faster | 0.002 (0.002 .. 0.002) faster | 0.001 (0.001 .. 0.001) faster | no number, capped: the set-up over 20 s |
| `new Uint8Array(n)` | 0.464 (0.425 .. 0.521) no verdict | 0.439 (0.416 .. 0.475) no verdict | 0.372 (0.360 .. 0.378) faster | 0.330 (0.326 .. 0.340) faster | 0.388 (0.376 .. 0.394) faster | 0.376 (0.371 .. 0.409) faster | 0.449 (0.428 .. 0.459) faster |

### ns per pair, shuffled

Median of the processes (least .. most).

| Contestant | 16 | 64 | 256 | 1000 | 4096 | 16384 | 65536 |
|---|---|---|---|---|---|---|---|
| pool | 56.2 (54.6 .. 57.6) | 58.6 (57.4 .. 59.2) | 54.4 (53.9 .. 54.8) | 50.0 (49.4 .. 53.9) | 61.3 (60.4 .. 63.2) | 68.0 (67.1 .. 68.3) | 74.4 (70.1 .. 81.5) |
| twin | 55.6 (55.0 .. 56.7) | 58.5 (56.9 .. 59.6) | 54.3 (54.0 .. 54.8) | 49.7 (48.9 .. 51.4) | 60.9 (60.3 .. 61.8) | 66.5 (65.7 .. 71.3) | 73.5 (71.4 .. 73.8) |
| slowed | 80.8 (78.5 .. 81.4) | 84.8 (82.6 .. 85.8) | 71.0 (68.9 .. 78.7) | 71.4 (70.1 .. 74.9) | 78.2 (76.0 .. 79.4) | 80.7 (80.2 .. 82.9) | 89.7 (89.0 .. 90.5) |
| playcanvas | 61.3 (59.7 .. 63.3) | 57.1 (56.4 .. 58.4) | 64.3 (63.5 .. 68.4) | 80.7 (77.5 .. 84.2) | 111.6 (110.8 .. 113.5) | 146.8 (144.2 .. 150.1) | 247.5 (211.4 .. 250.0) |
| firstFit (control) | 31.0 (29.7 .. 32.1) | 41.9 (40.9 .. 42.1) | 66.5 (64.6 .. 67.8) | 212.5 (176.5 .. 245.3) | 535.0 (531.0 .. 570.8) | 3689.2 (3283.9 .. 4886.8) | 29837.1 (24791.8 .. 31450.1) |
| noop | 1.0 (0.9 .. 1.0) | 1.0 (1.0 .. 1.0) | 1.0 (1.0 .. 1.0) | 1.0 (1.0 .. 1.0) | 1.0 (0.9 .. 1.0) | 1.0 (1.0 .. 1.0) | 1.0 (1.0 .. 1.0) |
| poolBytes | 53.4 (52.3 .. 54.8) | 56.2 (54.8 .. 56.7) | 50.3 (49.6 .. 50.5) | 45.9 (43.5 .. 47.0) | 54.7 (54.4 .. 55.3) | 59.5 (58.8 .. 67.4) | 69.6 (65.5 .. 70.2) |
| thingCompact | 109.7 (105.5 .. 113.1) | 282.8 (281.3 .. 285.2) | 813.4 (787.0 .. 821.5) | 2754.7 (2662.2 .. 2993.2) | 34072.1 (30564.6 .. 41224.0) | 176862.8 (174313.6 .. 187278.9) | capped: the set-up over 20 s |
| thingNoCompact | refused: refused at step 151 | refused: refused at step 2289 | 5640.2 (5145.2 .. 6135.1) | 11795.8 (11093.0 .. 12994.1) | 30630.2 (27729.3 .. 31371.5) | 118986.2 (118131.3 .. 120929.5) | capped: the set-up over 20 s |
| memoryAllocator | refused: the module wants another buffer | 321.1 (302.6 .. 475.2) | 334.3 (332.2 .. 338.1) | 370.0 (340.4 .. 519.8) | 460.0 (426.2 .. 548.6) | 810.1 (783.2 .. 842.5) | 1163.3 (1149.2 .. 1181.6) |
| humanwhocodes | 325.2 (294.6 .. 352.2) | 555.2 (510.8 .. 593.1) | 1408.5 (1372.0 .. 1482.0) | 5929.6 (5346.6 .. 6350.3) | 30235.2 (29933.3 .. 30833.5) | 108800.1 (103388.9 .. 117530.9) | capped: the set-up over 20 s |
| `new Uint8Array(n)` | 115.7 (98.6 .. 130.4) | 128.6 (115.3 .. 139.0) | 135.3 (113.6 .. 140.3) | 138.5 (130.4 .. 146.8) | 140.8 (138.8 .. 151.5) | 157.8 (146.1 .. 168.0) | 154.1 (144.2 .. 164.1) |

## Replays

Up to the first request that anybody in the table refuses. A new instance for every pass. playcanvas makes its nodes when it needs them, inside the clock. playcanvasWarm is the same class with one spare node per request made before the clock, as after a long run. K1 reads both.

### Group R

Calls of one replay, least .. most of the 12 seeds: khronos-real 3967 .. 7873, nodeperf 7514 .. 7986.

| pool / ... | khronos-real | nodeperf |
|---|---|---|
| playcanvas | 0.876 (0.870 .. 0.887) faster | 0.669 (0.662 .. 0.672) faster |
| playcanvasWarm | 0.985 (0.965 .. 1.031) no clear difference; may come from the place of the code | 0.754 (0.751 .. 0.763) faster |

ns per call, median of the processes (least .. most):

| Contestant | khronos-real | nodeperf |
|---|---|---|
| pool | 24.4 (23.4 .. 24.7) | 24.2 (23.9 .. 24.5) |
| twin | 24.2 (23.8 .. 24.5) | 24.2 (23.8 .. 24.5) |
| slowed | 30.5 (29.8 .. 31.1) | 34.0 (30.4 .. 34.5) |
| playcanvas | 27.8 (26.7 .. 28.1) | 36.1 (35.8 .. 36.7) |
| playcanvasWarm | 24.6 (23.0 .. 27.4) | 32.0 (31.6 .. 32.8) |
| noop | 1.0 (1.0 .. 1.0) | 1.0 (1.0 .. 1.0) |

### Group B

Calls of one replay, least .. most of the 12 seeds: khronos-real 920 .. 2607, nodeperf 3282 .. 3640.

| pool / ... | khronos-real | nodeperf |
|---|---|---|
| thingCompact | 0.087 (0.086 .. 0.088) faster | 0.025 (0.024 .. 0.025) faster |
| thingNoCompact | 0.064 (0.064 .. 0.065) faster | 0.028 (0.028 .. 0.028) faster |
| memoryAllocator | 0.128 (0.127 .. 0.130) faster | 0.137 (0.135 .. 0.140) faster |
| humanwhocodes | 0.007 (0.007 .. 0.007) faster | 0.007 (0.007 .. 0.007) faster |
| `new Uint8Array(n)` | 0.027 (0.027 .. 0.027) faster | 0.205 (0.200 .. 0.210) faster |

ns per call, median of the processes (least .. most):

| Contestant | khronos-real | nodeperf |
|---|---|---|
| poolBytes | 21.0 (20.3 .. 21.3) | 21.3 (20.1 .. 21.9) |
| thingCompact | 240.3 (234.1 .. 255.1) | 859.3 (846.4 .. 868.0) |
| thingNoCompact | 324.6 (318.2 .. 336.6) | 758.0 (735.2 .. 767.3) |
| memoryAllocator | 163.7 (158.2 .. 166.8) | 154.6 (153.1 .. 156.7) |
| humanwhocodes | 3082.3 (2969.2 .. 3195.9) | 2942.7 (2902.3 .. 2965.6) |
| `new Uint8Array(n)` | 774.1 (759.9 .. 820.1) | 103.6 (100.7 .. 129.9) |
| twinBytes | 20.9 (20.0 .. 22.5) | 21.3 (20.5 .. 21.8) |
| slowedBytes | 28.3 (26.9 .. 30.3) | 29.5 (27.3 .. 31.3) |
| noop | 1.1 (1.0 .. 1.3) | 1.0 (1.0 .. 1.0) |

## Controls

Twin: the pool's own bytes once more. Slowed: the pool with 16 more multiplications in alloc; it has to be seen. Floor: the contestant with the fewest multiples of the empty loop.

| Cell | twin / pool | slowed / pool | Floor | Mark | Verdict |
|---|---|---|---|---|---|
| newest/1000 | 0.996 (0.983 .. 1.011) | 1.694 (1.657 .. 1.717) | firstFit 9.8 | 5.0% | counts |
| shuffled/1000 | 0.996 (0.991 .. 1.006) | 1.433 (1.421 .. 1.447) | poolBytes 45.7 | 5.0% | counts |
| newest/16 | 1.018 (1.007 .. 1.027) | 1.583 (1.559 .. 1.604) | firstFit 8.9 | 5.0% | NONE: PRELIMINARY |
| shuffled/16 | 0.994 (0.984 .. 1.003) | 1.431 (1.399 .. 1.462) | firstFit 30.2 | 5.0% | NONE: PRELIMINARY |
| newest/64 | 1.003 (0.990 .. 1.021) | 1.498 (1.475 .. 1.570) | firstFit 9.7 | 5.0% | NONE: PRELIMINARY |
| shuffled/64 | 0.999 (0.986 .. 1.010) | 1.453 (1.434 .. 1.465) | firstFit 41.0 | 5.0% | NONE: PRELIMINARY |
| newest/256 | 1.001 (0.989 .. 1.004) | 1.591 (1.521 .. 1.610) | firstFit 9.9 | 5.0% | counts |
| shuffled/256 | 1.001 (0.996 .. 1.004) | 1.311 (1.287 .. 1.445) | poolBytes 50.6 | 5.0% | counts |
| newest/4096 | 0.997 (0.992 .. 1.002) | 1.456 (1.423 .. 1.481) | firstFit 13.3 | 5.0% | counts |
| shuffled/4096 | 0.994 (0.980 .. 1.008) | 1.281 (1.276 .. 1.289) | poolBytes 55.1 | 5.0% | counts |
| newest/16384 | 1.004 (0.998 .. 1.047) | 1.746 (1.728 .. 1.770) | firstFit 12.4 | 5.0% | counts |
| shuffled/16384 | 0.990 (0.973 .. 1.004) | 1.187 (1.181 .. 1.199) | poolBytes 59.7 | 5.0% | counts |
| newest/65536 | 0.986 (0.976 .. 0.992) | 1.538 (1.515 .. 1.557) | firstFit 24.4 | 5.0% | counts |
| shuffled/65536 | 0.988 (0.967 .. 1.025) | 1.216 (1.205 .. 1.246) | poolBytes 69.4 | 5.0% | counts |
| khronos-real/R | 0.993 (0.986 .. 0.998) | 1.250 (1.241 .. 1.272) | twin 24.0 | 5.0% | counts |
| khronos-real/B | 0.998 (0.977 .. 1.012) | 1.344 (1.334 .. 1.358) | twinBytes 17.9 | 5.0% | counts |
| nodeperf/R | 0.999 (0.994 .. 1.009) | 1.403 (1.398 .. 1.417) | twin 24.3 | 5.0% | counts |
| nodeperf/B | 0.999 (0.989 .. 1.018) | 1.392 (1.327 .. 1.455) | twinBytes 20.9 | 5.0% | counts |

### Two levels

The processes of these fall into two groups more than 3% apart. Their median is not a speed.

- newest/1000, memoryAllocator: 278.9 ns in 11, 324.2 ns in 4 processes
- newest/1000, humanwhocodes: 209.7 ns in 11, 235.5 ns in 4 processes
- newest/1000, `new Uint8Array(n)`: 99.6 ns in 9, 114.0 ns in 6 processes
- shuffled/1000, firstFit (control): 185.0 ns in 5, 218.8 ns in 10 processes
- shuffled/1000, thingNoCompact: 11731.4 ns in 11, 12729.7 ns in 4 processes
- shuffled/1000, memoryAllocator: 368.2 ns in 12, 493.7 ns in 3 processes
- shuffled/1000, humanwhocodes: 5815.2 ns in 12, 6339.1 ns in 3 processes
- newest/16, memoryAllocator: 290.4 ns in 3, 367.9 ns in 4 processes
- newest/16, `new Uint8Array(n)`: 100.5 ns in 3, 116.3 ns in 4 processes
- shuffled/16, noop: 1.0 ns in 3, 1.0 ns in 4 processes
- newest/64, humanwhocodes: 220.3 ns in 3, 245.7 ns in 4 processes
- newest/64, `new Uint8Array(n)`: 106.0 ns in 4, 121.6 ns in 3 processes
- shuffled/64, `new Uint8Array(n)`: 115.4 ns in 3, 131.8 ns in 4 processes
- shuffled/256, slowed: 70.7 ns in 4, 78.5 ns in 3 processes
- shuffled/256, thingNoCompact: 5390.9 ns in 4, 6011.3 ns in 3 processes
- newest/4096, `new Uint8Array(n)`: 109.1 ns in 3, 123.3 ns in 4 processes
- shuffled/4096, firstFit (control): 534.4 ns in 4, 563.4 ns in 3 processes
- newest/16384, noop: 0.9 ns in 3, 1.0 ns in 4 processes
- newest/16384, memoryAllocator: 473.0 ns in 4, 503.2 ns in 3 processes
- shuffled/16384, firstFit (control): 3311.8 ns in 3, 4284.7 ns in 4 processes
- newest/65536, firstFit (control): 12.5 ns in 3, 24.4 ns in 4 processes
- khronos-real/R, playcanvasWarm: 24.3 ns in 12, 27.4 ns in 3 processes
- khronos-real/B, noop: 1.1 ns in 8, 1.2 ns in 7 processes
- nodeperf/B, slowedBytes: 27.4 ns in 4, 30.0 ns in 11 processes

### Not settled after 60 passes

- newest/1000, noop: 1 of 15 processes
- newest/1000, memoryAllocator: 1 of 15 processes
- newest/1000, humanwhocodes: 1 of 15 processes
- newest/1000, `new Uint8Array(n)`: 6 of 15 processes
- shuffled/1000, firstFit (control): 4 of 15 processes
- shuffled/1000, memoryAllocator: 3 of 15 processes
- shuffled/1000, `new Uint8Array(n)`: 8 of 15 processes
- newest/16, memoryAllocator: 3 of 7 processes
- newest/16, humanwhocodes: 1 of 7 processes
- shuffled/16, `new Uint8Array(n)`: 3 of 7 processes
- newest/64, `new Uint8Array(n)`: 3 of 7 processes
- shuffled/64, memoryAllocator: 1 of 7 processes
- shuffled/64, `new Uint8Array(n)`: 1 of 7 processes
- shuffled/256, firstFit (control): 1 of 7 processes
- shuffled/256, noop: 1 of 7 processes
- shuffled/256, `new Uint8Array(n)`: 5 of 7 processes
- newest/4096, slowed: 1 of 7 processes
- newest/4096, thingCompact: 1 of 7 processes
- newest/4096, `new Uint8Array(n)`: 3 of 7 processes
- shuffled/4096, firstFit (control): 2 of 7 processes
- shuffled/4096, thingCompact: 3 of 7 processes
- shuffled/4096, thingNoCompact: 1 of 7 processes
- shuffled/4096, memoryAllocator: 1 of 7 processes
- shuffled/4096, `new Uint8Array(n)`: 4 of 7 processes
- newest/16384, thingCompact: 2 of 7 processes
- newest/16384, memoryAllocator: 4 of 7 processes
- newest/16384, `new Uint8Array(n)`: 7 of 7 processes
- shuffled/16384, firstFit (control): 2 of 7 processes
- shuffled/16384, thingCompact: 3 of 7 processes
- shuffled/16384, thingNoCompact: 6 of 7 processes
- shuffled/16384, humanwhocodes: 4 of 7 processes
- shuffled/16384, `new Uint8Array(n)`: 4 of 7 processes
- newest/65536, memoryAllocator: 7 of 7 processes
- newest/65536, `new Uint8Array(n)`: 7 of 7 processes
- shuffled/65536, playcanvas: 5 of 7 processes
- shuffled/65536, firstFit (control): 6 of 7 processes
- shuffled/65536, `new Uint8Array(n)`: 6 of 7 processes
- khronos-real/R, pool: 1 of 15 processes
- khronos-real/R, playcanvasWarm: 2 of 15 processes
- khronos-real/R, noop: 1 of 15 processes
- khronos-real/B, poolBytes: 2 of 15 processes
- khronos-real/B, twinBytes: 1 of 15 processes
- khronos-real/B, noop: 6 of 15 processes
- nodeperf/R, noop: 4 of 15 processes
- nodeperf/B, noop: 7 of 15 processes

### Not on TurboFan at the end

V8's last compiler had not taken over the driver of these when the last pass ended. neither = not on Maglev either. The warm-up waits for it, up to 60 passes; they keep their number.

Nobody.

### No number

- shuffled/16, thingNoCompact: refused: refused at step 151
- shuffled/16, memoryAllocator: refused: the module wants another buffer
- shuffled/64, thingNoCompact: refused: refused at step 2289
- newest/65536, thingCompact: capped: the set-up over 20 s
- newest/65536, thingNoCompact: capped: the set-up over 20 s
- newest/65536, humanwhocodes: capped: the set-up over 20 s
- shuffled/65536, thingCompact: capped: the set-up over 20 s
- shuffled/65536, thingNoCompact: capped: the set-up over 20 s
- shuffled/65536, humanwhocodes: capped: the set-up over 20 s

## The slowest batch

Shuffled pairs at 1000 live blocks, 5000 batches of 1000 pairs per process. ns per pair of the batch. The slowest batch of noop is the host.

| Contestant | Slowest, median of the processes | Batches with a collection | Processes whose slowest batch had one |
|---|---|---|---|
| pool | 79.5 | 0 of 75000 | 0 of 15 |
| playcanvas | 167.5 | 0 of 75000 | 0 of 15 |
| thingCompact | 3771.7 | 0 of 75000 | 0 of 15 |
| memoryAllocator | 9948.4 | 2414 of 75000 | 15 of 15 |
| `new Uint8Array(n)` | 387.8 | 1131 of 75000 | 11 of 15 |
| noop | 7.0 | 0 of 75000 | 0 of 15 |

Each process: median / 99th percentile / slowest batch. * = V8 reported a collection inside the slowest one.

| Contestant | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pool | 50.2 / 55.6 / 112.2 | 48.7 / 56.5 / 75.2 | 48.8 / 54.2 / 74.1 | 48.2 / 55.1 / 77.5 | 48.6 / 55.0 / 79.5 | 48.2 / 54.3 / 78.5 | 49.4 / 55.9 / 75.2 | 49.6 / 53.3 / 75.6 | 50.3 / 58.4 / 86.4 | 48.2 / 53.2 / 78.3 | 49.6 / 58.0 / 102.0 | 49.5 / 57.1 / 84.1 | 49.6 / 57.5 / 135.0 | 49.2 / 54.7 / 84.0 | 48.2 / 55.3 / 133.1 |
| playcanvas | 78.0 / 86.8 / 115.2 | 77.6 / 89.3 / 106.5 | 80.2 / 88.8 / 167.5 | 80.9 / 95.3 / 164.9 | 75.6 / 85.3 / 104.5 | 78.7 / 88.9 / 279.9 | 79.9 / 87.7 / 198.9 | 77.8 / 90.3 / 301.5 | 78.7 / 91.4 / 169.7 | 76.0 / 88.0 / 133.1 | 78.0 / 87.5 / 137.8 | 75.8 / 84.6 / 169.4 | 78.2 / 89.8 / 200.1 | 78.2 / 88.6 / 111.0 | 78.8 / 87.9 / 213.5 |
| thingCompact | 2688.0 / 2890.0 / 3148.3 | 2685.9 / 2931.0 / 3235.9 | 2714.6 / 2988.0 / 3188.8 | 2709.7 / 2935.5 / 6253.7 | 2730.1 / 2963.0 / 3136.0 | 2725.9 / 2975.5 / 5203.5 | 2718.7 / 2964.4 / 3539.2 | 2750.5 / 3413.6 / 3771.7 | 2770.6 / 3005.8 / 3249.4 | 2712.7 / 2962.2 / 3662.3 | 2820.7 / 3040.1 / 4739.5 | 2708.9 / 2940.8 / 4902.6 | 2731.6 / 3051.4 / 5146.6 | 2728.1 / 2953.8 / 4831.6 | 2724.7 / 2950.6 / 4536.3 |
| memoryAllocator | 326.3 / 1827.9 / 18722.7 * | 333.2 / 1916.7 / 9253.1 * | 335.0 / 1895.4 / 10461.5 * | 334.1 / 1931.7 / 10905.6 * | 334.9 / 1943.1 / 8792.5 * | 330.6 / 1885.5 / 9050.5 * | 332.1 / 1898.6 / 8741.5 * | 337.9 / 1921.1 / 8835.5 * | 332.9 / 1963.7 / 12016.3 * | 336.8 / 1943.2 / 12314.3 * | 334.4 / 2020.6 / 9948.4 * | 336.7 / 2027.6 / 10692.9 * | 333.6 / 1996.3 / 9601.8 * | 336.2 / 1988.6 / 11037.1 * | 333.2 / 1939.9 / 5628.5 * |
| `new Uint8Array(n)` | 82.0 / 189.2 / 347.1 | 84.1 / 277.0 / 423.0 * | 84.3 / 253.3 / 411.1 * | 82.5 / 209.5 / 378.3 * | 86.3 / 311.0 / 364.3 | 82.4 / 210.7 / 497.0 * | 83.9 / 298.3 / 402.5 * | 86.3 / 314.2 / 367.2 * | 87.8 / 297.3 / 368.7 | 85.0 / 295.7 / 384.3 * | 85.9 / 295.5 / 379.8 | 88.7 / 316.9 / 471.4 * | 86.7 / 290.8 / 419.3 * | 84.9 / 299.6 / 387.8 * | 86.4 / 296.9 / 445.4 * |
| noop | 1.0 / 1.4 / 6.3 | 1.0 / 1.3 / 6.2 | 1.0 / 1.3 / 10.2 | 1.0 / 1.3 / 7.5 | 1.0 / 1.3 / 5.0 | 1.0 / 1.3 / 7.0 | 1.0 / 1.3 / 5.9 | 1.0 / 1.3 / 6.3 | 1.0 / 1.4 / 19.0 | 1.0 / 1.4 / 12.3 | 1.0 / 1.4 / 5.8 | 1.0 / 1.3 / 8.3 | 1.0 / 1.3 / 5.2 | 1.0 / 1.4 / 8.5 | 1.0 / 1.3 / 7.0 |

## What V8 left as calls

8 processes per contestant, half of them per order, traced and not timed. Not built in: functions that V8's TurboFan compiled on their own, or looked at and built in nowhere. They stay calls, in the driver or further down. Some of the names belong to the constructor and not to the loop, like `rebuild`.

| Contestant | Order | Processes | Driver after 8 warm passes | Not built into the driver | Built into the driver, in order |
|---|---|---|---|---|---|
| pool | newest | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| pool | shuffled | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| twin | newest | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| twin | shuffled | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| slowed | newest | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| slowed | shuffled | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| playcanvas | newest | 2 | TurboFan | _addToBucket, free | allocate, _rebucket, _bucketFor, _findFreeBlock, _bucketFor, _removeFromBucket, _insertAfterInMainList, _obtain, MemBlock, MemBlock, _removeFromBucket |
| playcanvas | newest | 2 | TurboFan | _findFreeBlock, _obtain, allocate | free, _addToBucket, _bucketFor, _release, _removeFromMainList, _removeFromBucket, _addToBucket, _bucketFor |
| playcanvas | shuffled | 2 | TurboFan | _addToBucket, _findFreeBlock, _obtain, _rebucket, allocate, free | none |
| playcanvas | shuffled | 1 | TurboFan | _addToBucket, free | allocate, _rebucket, _bucketFor, _obtain, MemBlock, MemBlock, _findFreeBlock, _bucketFor, _insertAfterInMainList, _removeFromBucket, _removeFromBucket |
| playcanvas | shuffled | 1 | TurboFan | _addToBucket, free | allocate, _rebucket, _bucketFor, _findFreeBlock, _bucketFor, _insertAfterInMainList, _removeFromBucket, _obtain, MemBlock, MemBlock, _removeFromBucket |
| firstFit (control) | newest | 2 | TurboFan | none | free, node, drop, give, push, alloc, take, unlink |
| firstFit (control) | newest | 1 | TurboFan | FirstFitInstance | free, node, drop, give, push, alloc, take, unlink |
| firstFit (control) | newest | 1 | TurboFan | none | free, node, push, drop, give, alloc, take, unlink |
| firstFit (control) | shuffled | 4 | TurboFan | drop, free | alloc, take, unlink |
| noop | newest | 4 | TurboFan | none | alloc, free |
| noop | shuffled | 4 | TurboFan | none | free, alloc |
| poolBytes | newest | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| poolBytes | shuffled | 4 | TurboFan | _carve, _release, rebuild | free, _node, alloc, isWhole, _find, classOf, _size |
| thingCompact | newest | 4 | TurboFan | compact, free, insert, malloc, unlinkBlock | none |
| thingCompact | shuffled | 2 | TurboFan | compact, free, insert, splitBlock | malloc, get align, align, get end, get top, get _free, blockSize, blockNext, get _used, set _used, set top, __blockDataAddress, initBlock, mallocTop, blockNext, set _free, get _used, setBlockNext, set _used, get doSplit, get minSplit, __blockDataAddress, unlinkBlock, blockNext, setBlockNext |
| thingCompact | shuffled | 1 | TurboFan | compact, free | malloc, get align, align, get end, get top, get _free, blockSize, blockNext, get _used, set _used, set top, __blockDataAddress, initBlock, mallocTop, blockNext, set _free, get _used, setBlockNext, set _used, get doSplit, get minSplit, __blockDataAddress, splitBlock, setBlockSize, get doCompact, initBlock, unlinkBlock, blockNext, setBlockNext, insert, get _free, blockNext, setBlockNext, set _free, setBlockNext |
| thingCompact | shuffled | 1 | TurboFan | compact, free, insert, mallocTop, unlinkBlock | malloc, get align, align, get end, get top, get _free, blockSize, blockNext, get _used, set _used, set top, __blockDataAddress, initBlock |
| thingNoCompact | newest | 4 | TurboFan | malloc | free, isNumber, __blockSelfAddress, get _used, blockNext, blockNext, set _used, get doCompact, insert, get _free, blockNext, setBlockNext, set _free, setBlockNext, unlinkBlock, blockNext, setBlockNext |
| thingNoCompact | shuffled | 4 | TurboFan | malloc | free, isNumber, __blockSelfAddress, get _used, blockNext, blockNext, set _used, get doCompact, unlinkBlock, blockNext, setBlockNext, insert, get _free, blockNext, setBlockNext, set _free, setBlockNext |
| memoryAllocator | newest | 4 | TurboFan | #free, BufferRange, _addListener, add, allocate, delete, findGreaterThanOrEqualNode, get, mergeRight, rotateLeft, rotateRight, set, split | free, emit, addCatch |
| memoryAllocator | shuffled | 2 | TurboFan | BufferRange, _addListener, add, delete, emit, get, mergeRight, rotateLeft, rotateRight, set, split | free, allocate, sub, get length, addListener, MemoryRef, EventEmitter, MemoryRef, _set, , pop, get length, findGreaterThanOrEqual, findGreaterThanOrEqualNode, DEFAULT_COMPARE, DEFAULT_COMPARE |
| memoryAllocator | shuffled | 1 | TurboFan | BufferRange, _addListener, add, allocate, delete, findGreaterThanOrEqualNode, get, mergeRight, rotateRight, set, split | free, emit, addCatch |
| memoryAllocator | shuffled | 1 | TurboFan | BufferRange, MemoryRef, _addListener, add, allocate, delete, findGreaterThanOrEqualNode, get, mergeRight, rotateLeft, rotateRight, set, split | free, emit, addCatch |
| humanwhocodes | newest | 4 | TurboFan | get dataSize | allocate, free, free, free, get used, get size, findAddress, reset, get address, hasNext, get size, get address, next, get size, get size, get byteLength, get size |
| humanwhocodes | shuffled | 4 | TurboFan | get dataSize | allocate, free, free, free, get used, get size, findAddress, reset, get address, hasNext, get size, get address, next, get size, get size, get byteLength, get size |
| `new Uint8Array(n)` | newest | 4 | TurboFan | none | none |
| `new Uint8Array(n)` | shuffled | 4 | TurboFan | none | none |

## Files

| File | sha256 |
|---|---|
| Adapters.mjs | 06ec04f2fb9be25201ef5f24da2cfef4418fcfe59f09671c0ca5667ec9bc2f3e |
| Bench.mjs | 388c631f2f38b45a287c89ceec2b7a853b1d46e71aaafa1eff8fc964b93cbd84 |
| Count.mjs | c4dc92c7dedb371beeb1ab98ca74a603ac677278fc7d3f9d3415695fbe141756 |
| Foils.mjs | 1b3e72f73236dcf9ac0157385d788053513115828f3024b82ef573da8f5d912a |
| Oracle.mjs | 5065222dccd5ad6af13583e55f56d1df47cb5ad8b7c9c93e865ed798b802efd1 |
| Pool.mjs | 2726e3f2d87597a75e918573d0f5efdbb204a7b617287172a381616dbc369f67 |
| Template.mjs | 32e4954bfe8e7137fcaf49b4b91b14c128f38f5414a93fee03de3e41b2e6313d |
| Timing.mjs | 65e971cb6cd28a5f15e62fc18e17c0e90595b616fa7e7eb99e046b63b161d8a6 |
| Traces.mjs | 4efcc0c43384363eb1b85d586be43c9f272bdadcde4bceb8f3df4b0ca75d966e |
| ../Tlsf.js | 680a3c0053ab98cc3785df20c79d481e55e3da5b89345d394f64f16f2bda4f43 |
| package-lock.json | 87ecee8e5284c667b53fbf14dced7f49b898dc90d9b0cb64c5e45d48a5a32f51 |
| traces/MANIFEST.json | ec49139b9ae57a97124f0fc1f9bfbd7a5cdd68c6c94b9274b0677f4670b9d936 |
| traces/khronos-real.json.br | 55791dc87b8172bf89d4ed125320ed63e9ea1140df856e57a438efd7430d7e11 |
| traces/nodeperf.json.br | 1d846b7f16a01b640c26016288792d54990d3966cf57fe0ea77a68d1c3211255 |
| results/counts.json | 334466bab6181ea3dc91f499d9afe6285c13925d9a1e9ef2b604e200bad6d426 |
| results/WORK.md | a53a8e79a419d540be0ecd47d2a0a3a74e10fbe29fd53071a71840b5a0da0722 |
| node_modules/@foxglove/avl/dist/AVLNode.js | ed0aadb162e2880870a427b06adf4ce5d4434685369fae3df903db60b9e47a73 |
| node_modules/@foxglove/avl/dist/AVLTree.js | 0f69107fd366ac1b65f1fea82edeacc91e105b257a05b214258620dc4f3c78f2 |
| node_modules/@foxglove/avl/dist/index.js | e2eb07fe1a8a110bbc172fd84b408491cddec48b7e3c6c65317b96a1d6219370 |
| node_modules/@humanwhocodes/memory/dist/memory.js | 97afbae19fb55d805e03b6f7e4d1e5a13f95f577102107da283787c2a082e84d |
| node_modules/@thi.ng/api/typedarray.js | 44300186164ca61330f4d943d3bd207483fd666acf913da82c8560cbd2edd00b |
| node_modules/@thi.ng/binary/align.js | 7f6882a48ecf099ef3343e02e04f87bc37ba80ec83c195ce7672e45deb05f48f |
| node_modules/@thi.ng/checks/is-number.js | 234bd917ae8de0edb7212cd37be4547f31f47949773c4b257ef625a5d917fa29 |
| node_modules/@thi.ng/errors/assert.js | 15f043a071340e8ebde412066456a61fd8e38a084ea1c154581f9707063a3578 |
| node_modules/@thi.ng/errors/deferror.js | e3b07aca16297bc866fa44d9067cf50c65828e564bfb728ed2353733396ad088 |
| node_modules/@thi.ng/errors/illegal-arguments.js | f7a7248270e4364a51718dd07cd4e3daa414d843a2c41daf4a90bae806cca6c0 |
| node_modules/@thi.ng/malloc/api.js | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| node_modules/@thi.ng/malloc/index.js | b06d8a6398e12b766b9f9193be850e091ccb5c3fd8016886eef9b2712e753706 |
| node_modules/@thi.ng/malloc/native.js | 37b99a96b537e38072e6adfe0df28d78154ca3f6dbf18fa042996aef35e61a07 |
| node_modules/@thi.ng/malloc/pool.js | 453a6cac4ed10bb4b1f79acf3ad3cf47d374ecf5ecfb694fb24ea662de81b95d |
| node_modules/memory-allocator/BufferRange.js | 763280fe4716e8504fba8de30f0157692f94c882f4e32f161d35ddec4bd5c3c8 |
| node_modules/memory-allocator/MemoryAllocator.js | bd7b1afbbec2560f5c9c644d213d9c7feaf3583ac307665306458027fe2dc9d7 |
| node_modules/memory-allocator/MemoryRef.js | 6e217c9d070ce66899dd17cf2452941547a15c4fee071131365862ce58094396 |
| node_modules/memory-allocator/Ranges.js | 1db01f593d078c4548bd0ad4364f124ee7b23787dc30ff8b1a3f9d9299fc6484 |
| node_modules/memory-allocator/index.js | 4c5aea1232a04606eb519e8e8d53a51651ba13e94341b8a4377fc5c0aa5865a9 |
| node_modules/playcanvas/build/playcanvas/src/core/block-allocator.js | 28408f7fcc3aca1322678a2644aa81f7f1a877aeddfc2b1da5b8b1c86977f976 |
