# Where the benchmark traces come from

These files are in the repository only. They are not part of the npm package.

**What a trace holds:** numbers. Block sizes in bytes, and an order of "take", "give back" and "resize". No mesh, tile, texture or sound is in
here, no name of a file and no part of one. `traces/audio-sizes.csv` is the one exception for names: it lists 206 sample names with channel
count, rate, frame count and the computed size.

**What was measured and what was not:** where a row says "sizes measured", only the sizes come from real files. Which block comes next, how long it
lives and how large the range is were assumed by us. No trace is a recording of a program.

**Three data sets have no licence that we could find: `tiles-dingo` and `tiles-m20` (NASA-AMMOS/3DTilesSampleData) and `tiles-legion`
(matterport/3DTilesSampleData).** For two more only the licence of the repository is known: where the model behind `building` comes from was
not found, and the terms of the Dutch AHN data behind `tiles-schiphol` were not looked up. We took file sizes and the tile tree from them,
or counts of vertices and indices, and nothing else.

Licences were looked up on the projects' public pages on 2026-12-25. "None found" means that no licence was found on the pages named, not that
none exists. This is a list of what was read, not legal advice.

## Traces with measured sizes

| Trace | Source | Commit | What was read | Licence |
|---|---|---|---|---|
| `khronos-real` | [KhronosGroup/glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) | `6927e3f720516e33929f0361d564a2c075f4b3d2` | vertex and index counts in the `.gltf` files of the 44 models that are not tagged as tests | one for each model, see below |
| `khronos-156` | the same | the same | the same, all 157 models but NodePerformanceTest | one for each model, see below |
| `nodeperf` | the same, model NodePerformanceTest | the same | the same | CC0 1.0 (the model's `LICENSE.md`; its text files are CC-BY 4.0) |
| `building` | [bertt/cesium_3dtiles_samples](https://github.com/bertt/cesium_3dtiles_samples), `samples/b3dm/building.gltf` | `5e4f1962e8fdfa4b1dad7932ea5ec2799cf16a6c` | vertex and index counts | MIT for the repository (`LICENSE`, "Copyright (c) 2020 Bert Temme"). It speaks of software, not of data. Origin of the building model: none found |
| `tiles-schiphol` | the same, `samples/pointcloud/schiphol` | the same | tile tree and file sizes | the same. The README calls the data "AHN 4 Point cloud Schiphol"; the terms of AHN were not looked up |
| `tiles-dingo` | [NASA-AMMOS/3DTilesSampleData](https://github.com/NASA-AMMOS/3DTilesSampleData), `msl-dingo-gap` | `76444abbb4faff1b05f46a09b81ca2c24602b333` | tile tree and file sizes | **none found** (front page, `LICENSE`, `LICENSE.md`, `README.md`, the README of the folder; that README lists image credits only) |
| `tiles-m20` | the same, `m20-drive-1004` | the same | the same | **none found** (the same pages; its README has a list of image sources, no licence) |
| `tiles-legion` | [matterport/3DTilesSampleData](https://github.com/matterport/3DTilesSampleData), `uskTEa4gEb5` | `f296099467ebe39412bb39b9685a5004492fc648` | tile tree and file sizes | **none found** (front page, `LICENSE`, `LICENSE.md`, `README.md`, the folder) |
| `audio` | [samaaron/supersonic](https://github.com/samaaron/supersonic), `packages/supersonic-scsynth-samples` | `99e5cdccb273f26d7df42e2b3df482acf68a8d79` | channels, rate and frames in the headers of 206 samples | CC0 1.0 (the package's `LICENSE` and README, "All samples originally from Sonic Pi"). The code of the project is AGPL-3.0-or-later; none of it is used here |

**Tile files** were not opened: their sizes come from the repositories' file listings, the tree from the tileset JSON.

**The Khronos models.** Each model has its own `LICENSE.md`; the list is
[Models/Models.md](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/Models.md) at the commit above. Read by hand, 157 rows:
150 carry CC0 1.0 or CC-BY 4.0 and nothing stricter (33 of them also a note on a trademark, a logo or the Stanford scans). These seven are different:

| Model | Licence as named in that list | In `khronos-real` | In `khronos-156` |
|---|---|---|---|
| Sponza | Cryengine Limited License Agreement | yes | yes |
| PlaysetLightTest | CC-BY-NC-SA 4.0 | yes | yes |
| DamagedHelmet | CC-BY 4.0 and CC-BY-NC 4.0 | no | yes |
| BrainStem | Poser EULA | no | yes |
| Duck | SCEA Shared Source License 1.0 | no | yes |
| EnvironmentTest | Adobe Stock License | no | yes |
| VirtualCity | 3DRT license with allowances for glTF testing | no | yes |

The maintainer of this package decided on 2026-12-25 to keep these sizes, and those of the tile sets without a licence that we could find: the
traces hold numbers only.

## Synthetic traces

Written for this package, under its own licence (MIT). No file of another project was read by the generator or copied into it.

| Trace | What it imitates | Outside basis |
|---|---|---|
| `phase`, `mesh`, `msg`, `phase-6M`, `mesh-32M` | loads with phases, made by `draft4-check.mjs` of this repository; the last two are the first two on a larger range | none |
| `repeat-prim` | a few mesh shapes used again and again | vertex and index counts of three.js' basic shapes, by arithmetic (three.js: MIT) |
| `repeat-near` | nine sizes within 3% of each other, built to hurt this allocator | none |
| `grow` | arrays that double when they are full | the doubling rule of LiteCharts, of the same author |
| `larson` | a fixed number of slots, one freed and refilled at a time | the idea of the `larson` benchmark in [emeryberger/Hoard](https://github.com/emeryberger/Hoard) (repository: Apache-2.0; `larson.cpp` has no licence note of its own). Written from a two-line description |
| `phong` | small sizes, half of a run of slots freed, some of the rest resized | the same for `phong` (`phong.c` has no licence note either) |

## Software in this folder

`package.json` pins four allocators, installed with `npm ci --ignore-scripts` and never copied into the repository: `playcanvas` 2.25.0 (MIT), `@thi.ng/malloc` 6.1.155 (Apache-2.0),
`memory-allocator` 0.2.0 (MIT), `@humanwhocodes/memory` 0.2.0 (Apache-2.0). The foils `whole` and `bump` imitate 3DTilesRendererJS (Apache-2.0) and three.js (MIT); they were written from a description of what
those do. No code of theirs is in here. `frozen/Tlsf.draft4.6eb9abad.mjs` is an older draft of this package.

## How to check the files

`traces/MANIFEST.json` has the sha256 of every trace, packed and unpacked. `node MakeTraces.mjs --check` compares all of them.
