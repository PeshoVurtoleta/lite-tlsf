# Changelog

All notable changes to `@zakkster/lite-tlsf` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - Unreleased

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
