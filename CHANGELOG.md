# Changelog

All notable changes to `@zakkster/lite-tlsf` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-29

### Changed

- `alloc` takes a shorter path of its own when it cuts a block out of a free range. The path for `allocAligned` stays
  as it was. On an Apple M4 Pro with Node 26.8.2, on 2026-12-29, one `alloc` plus one `free` in an otherwise empty heap
  took 21% less time than in 1.0.0 (mean of 21 rounds, interval 20.8% to 21.3%). With 64 live blocks it was 10% less,
  and with half of the calls going to `allocAligned` 4% less. Other machines were not tried.
- No answer changes: the same calls return the same handles and offsets as in 1.0.0.

## [1.0.0] - 2026-12-27

First release.

### Added

- `RangeAllocator(length, maxBlocks)`: hands out ranges of [0, length) in a unit that the caller chooses. TLSF
  (two-level segregated fit) with all tables outside the range. The class never reads or writes the memory.
- `alloc(size)` and `allocAligned(size, align)`: a block of exactly `size` units, `align` any whole number. They return
  a handle above 0, `NO_SPACE` (-1) or `NO_BLOCKS` (-2). A refusal changes nothing.
- `free(handle)`: joins the free neighbours at once. A freed handle is refused for ever. In return an instance wears
  out: `maxBlocks` falls as its handles are used up.
- `offsetOf(handle)`, `sizeOf(handle)`, `isLive(handle)`.
- `grow(newLength)`: extends the range, moves nothing. There is no way back.
- `reset()`: ends every block and keeps the length.
- Six read-only numbers: `length`, `usedUnits`, `freeUnits`, `liveBlocks`, `freeBlocks`, `maxBlocks`.
- Constants `NO_SPACE`, `NO_BLOCKS`, `MAX_LENGTH` (2^30 - 1) and `VERSION`.
- A call that throws has changed nothing, also at a stack overflow or a timeout. A `reset()` that is cut short is the
  exception. It may have changed nothing; if not, every method but `reset()` and `isLive()` throws until a `reset()`
  completes.
- Typings in `Tlsf.d.ts`. Node 22 or newer. No dependencies.

### Not included

- Moving blocks, `resize`, a block table that grows, a range that shrinks, saving and loading.
