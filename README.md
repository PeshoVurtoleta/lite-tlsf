# @zakkster/lite-tlsf

> Hands out ranges of different lengths from one buffer that you own: a GPU buffer, a region of a WebAssembly memory,
> any long array. It keeps its books outside and never touches your memory. A freed handle is refused for ever. No
> object per block.

[![npm version](https://img.shields.io/npm/v/@zakkster/lite-tlsf.svg?style=for-the-badge&color=latest)](https://www.npmjs.com/package/@zakkster/lite-tlsf)
[![sponsor](https://img.shields.io/badge/sponsor-PeshoVurtoleta-ea4aaa.svg?logo=github)](https://github.com/sponsors/PeshoVurtoleta)
![Zero-GC](https://img.shields.io/badge/Zero--GC-Hot%20path-00C853?style=for-the-badge&logo=leaf&logoColor=white)
[![npm bundle size](https://img.shields.io/bundlephobia/minzip/@zakkster/lite-tlsf?style=for-the-badge)](https://bundlephobia.com/result?p=@zakkster/lite-tlsf)
[![npm downloads](https://img.shields.io/npm/dm/@zakkster/lite-tlsf?style=for-the-badge&color=blue)](https://www.npmjs.com/package/@zakkster/lite-tlsf)
[![npm total downloads](https://img.shields.io/npm/dt/@zakkster/lite-tlsf?style=for-the-badge&color=blue)](https://www.npmjs.com/package/@zakkster/lite-tlsf)
[![node](https://img.shields.io/node/v/@zakkster/lite-tlsf?style=for-the-badge)](./package.json)
![module](https://img.shields.io/badge/module-ESM-f7df1e?style=for-the-badge)
![single file](https://img.shields.io/badge/source-single%20file-informational.svg)
![Tree-Shakeable](https://img.shields.io/badge/tree--shakeable-yes-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-Types-informational)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

## A range allocator for memory you own

The other `@zakkster` memory packages reuse objects or slots of one fixed size. `lite-tlsf` hands out ranges of
different lengths, from a length that you give it. You choose what one unit is: a byte, a float, a vertex. The algorithm
is TLSF, two-level segregated fit.

```bash
npm install @zakkster/lite-tlsf
```

```js
import { RangeAllocator, NO_SPACE, NO_BLOCKS } from "@zakkster/lite-tlsf";

const ranges = new RangeAllocator(1000, 64);      // 1000 units, at most 64 live blocks

const a = ranges.alloc(300);                      // a handle above 0, or a refusal below 0
const b = ranges.allocAligned(100, 24);           // its offset is a multiple of 24
if (a < 0 || b < 0) throw new Error("no room");

ranges.offsetOf(b);                               // where it is: a multiple of 24
ranges.sizeOf(b);                                 // exactly what was asked for: 100

ranges.free(a);
ranges.isLive(a);                                 // false, and `a` is refused for ever

const big = ranges.alloc(5000);
if (big === NO_SPACE) ranges.grow(6000);          // nothing moves; now alloc(5000) works
if (big === NO_BLOCKS) console.log("64 blocks are live, growing does not help");
```

Node 22 or newer. One file, no dependencies.

---

## Table of contents

- [Why this exists](#why-this-exists)
- [What you get](#what-you-get)
- [When the answer is a refusal](#when-the-answer-is-a-refusal)
- [API reference](#api-reference)
- [The contract](#the-contract)
- [Composability](#composability)
  - [Many meshes in one WebGL2 buffer](#many-meshes-in-one-webgl2-buffer)
  - [Growing a WebGPU buffer](#growing-a-webgpu-buffer)
  - [A lost device or context](#a-lost-device-or-context)
  - [A region of a WebAssembly memory](#a-region-of-a-webassembly-memory)
- [Zero-GC design notes](#zero-gc-design-notes)
- [Design decisions worth knowing](#design-decisions-worth-knowing)
- [Benchmarks](#benchmarks)
- [Testing](#testing)
- [What this is not](#what-this-is-not)
- [Ecosystem](#ecosystem)
- [License](#license)

---

## Why this exists

Some memory comes as one long piece, and you have to divide it yourself:

1. **A GPU buffer.** Many meshes of different size share one vertex buffer and one index buffer. JavaScript has no
   direct access to that memory, so an allocator that keeps its lists inside it does not work there.
2. **A region of a WebAssembly memory.** JavaScript places the data and the module reads it in place.

Both need the same thing: somebody who knows which ranges are free, joins neighbours again when a block is freed, and
can say "no". That is all this package does.

**You may not need it.** If no WebAssembly module, no GPU and no other thread reads the data, use
`new Float32Array(n)`: it is simpler. If all pieces have the same size, a fixed-slot pool is simpler too.

**Who uses it.** No package of this suite uses it today, and we know of no other project that does.

---

## What you get

- **One class, `RangeAllocator(length, maxBlocks)`.** Its tables live outside your memory, which it never reads or
  writes.
- **`alloc(size)` and `allocAligned(size, align)`.** Any whole size, any whole alignment, not only powers of two.
- **`free(handle)`.** The range joins its free neighbours at once.
- **Handles that stay dead.** A freed handle is refused for ever, also after its place is in use again.
- **Exact sizes.** A block has exactly the size that you asked for.
- **`grow(newLength)`.** Extends the range. Nothing moves.
- **Two refusals that mean something.** No room, or too many blocks.
  [Each has its own cure](#when-the-answer-is-a-refusal).
- **Six read-only numbers** to see how full it is.

Types ship in [`Tlsf.d.ts`](./Tlsf.d.ts).

---

## When the answer is a refusal

<details open>
<summary>What -1 and -2 promise, and what to do next.</summary>

`alloc` and `allocAligned` return a handle above 0 or a refusal below 0. A refusal changes nothing.

| Answer | From | It means | What helps |
|---|---|---|---|
| `NO_SPACE` (-1) | `alloc` | No free range holds `size` units. | Free something, or grow by `size`, up to `MAX_LENGTH` |
| `NO_SPACE` (-1) | `allocAligned` | No free range is 1/32 or more larger than `size + align - 1`. One below that limit can fit and still be missed. | Free something, or grow by `size + align - 1`, up to `MAX_LENGTH` |
| `NO_BLOCKS` (-2) | both | `maxBlocks` blocks are live. | Free a block. Growing the range does not help |

- **The same request again, `alloc`.** After a block is freed, `alloc` with that block's size does not return -1 if it
  is the next call. The same holds after `grow` when the free range at the end can hold the request. It can still
  return -2. If `free` wears an entry out, the next `alloc` can answer -2 although a block was just freed; see
  [Handles](#handles). `allocAligned` makes no such promise.
- **The weak case of `allocAligned`** is a small size with a large alignment: it can answer -1 beside a free range
  that is aligned and long enough. Growing by exactly the units that seem to be missing may not help. Growing by
  `size + align - 1` always does, as long as the new length is within `MAX_LENGTH`.
- **Without an alignment use `alloc`:** `allocAligned(size, 1)` can answer -1 where `alloc(size)` succeeds.
- **Too full, or too broken up?** If `freeUnits >= size` after a -1 from `alloc`, there are enough free units, but not
  in one piece. Enough free units in total are no promise that a block fits.
- **When neither room nor a block is left,** the answer is -1 or -2. Which one is unspecified.

</details>

---

## API reference

### The class

```ts
new RangeAllocator(length: number, maxBlocks: number)
```

- **`length`** -- units to manage, 0 to `MAX_LENGTH`. A range of length 0 has no room until it grows.
- **`maxBlocks`** -- the most blocks that may be live at one time, 1 to 524287. It never rises, so choose it for the
  largest length that you expect. The constructor makes 2 x `maxBlocks` + 2 table entries, so a live block always finds
  one, and no other method can run out of them.

```ts
alloc(size: number): number                         // handle, NO_SPACE or NO_BLOCKS
allocAligned(size: number, align: number): number   // the same; the offset is a multiple of align
free(handle: RangeHandle): void
offsetOf(handle: RangeHandle): number               // first unit of the block
sizeOf(handle: RangeHandle): number                 // exactly the size that was asked for
isLive(handle: number): boolean                     // never throws
grow(newLength: number): void                       // moves nothing, no way back
reset(): void                                       // frees everything, refuses every handle given out before
```

- **`size` and `align`** -- whole numbers from 1 to `MAX_LENGTH`.
- **`free`, `offsetOf` and `sizeOf`** throw a `RangeError` on a handle that is not live. `isLive` answers `false`.
- **`grow`** throws a `RangeError` if the new length is below the present one or above `MAX_LENGTH`. The present length
  itself does nothing. The class never calls it by itself.
- **`reset`** keeps the length. It does not make a worn-out instance new, and it uses up the handles of the blocks that
  it ends, as `free` does.

### Six read-only numbers

| Property | Meaning |
|---|---|
| `length` | Units managed now |
| `usedUnits` | Units in live blocks |
| `freeUnits` | Units in free ranges |
| `liveBlocks` | Live blocks |
| `freeBlocks` | Separate free ranges |
| `maxBlocks` | Most live blocks. Falls slowly as the instance [wears out](#handles) |

They cannot be written. Calls and refusals are not counted. Writing one of the six throws a TypeError in strict
code and does nothing in sloppy code.

### Constants

| Constant | Value | Meaning |
|---|---|---|
| `NO_SPACE` | `-1` | No room |
| `NO_BLOCKS` | `-2` | `maxBlocks` blocks are live |
| `MAX_LENGTH` | `1073741823` | 2^30 - 1 units |
| `VERSION` | `"1.0.1"` | Package version |

Named exports only, no default export.

---

## The contract

### Units

Sizes, alignments, offsets and lengths of one instance all count the same unit. Do not mix them: in an instance that
counts vertices, `alloc(data.byteLength)` reserves one vertex for every byte.

### Handles

- A handle is an opaque whole number above 0. Do not read anything out of its bits. It works as a `Map` key.
- **A freed handle is refused for ever.** No option turns this off. That has a price: the table entries behind the
  handles wear out. One entry lasts 16,383 frees when `maxBlocks` is 32,767, and 1,023 when it is 524,287. `maxBlocks`
  falls by one with the first worn-out entry, then with every second one.
- **This can start long before the instance is worn out.** One block that you allocate and free again and again can
  wear out one entry after another, and so can a few blocks and a `reset()` in every frame. With `maxBlocks` 524,287
  the first drop can come after 1,023 rounds. So choose `maxBlocks` with some blocks to spare, not the exact peak.
- After at most about a billion frees the instance is worn out and answers -2. For some values of `maxBlocks` it can
  be after about half of that, for 1 after a quarter. `reset()` does not help, only a new instance does.
- An instance that is kept full and always replaces the same block gets its first -2 after the life of one entry.
  Leave some blocks spare.
- **A handle belongs to one instance, and another instance may accept it.** Instances with the same `maxBlocks` start
  with the same numbers, and between others a number can match by chance. So a vertex handle given to the index
  allocator can free somebody else's block. When a GPU device or context is lost, you can keep the instance and its
  handles, see [A lost device or context](#a-lost-device-or-context). If you use an instance that you built anew, for
  example after a lost GPU context, throw the old handles away.

### Places

- Which free range `alloc` picks is unspecified. Do not count on low offsets first.
- Read the place through `offsetOf(handle)` when you need it, and do not store it. In this version a block never
  moves. A later version may move blocks when you call it to do so, with a method that nothing else calls.
- **A new block holds whatever was there before.** The class cannot clear it; do that yourself if it matters.
- Two instances over the same memory do not notice each other.
- Do not free a range that a module or a thread is still reading, or that a recorded but not yet submitted draw uses.
  The class cannot know.

### Growing

Make the larger buffer first, then call `grow`. If the buffer cannot be made, nothing has changed yet, and `grow`
cannot be undone. After it, copy the old contents and replace every reference to the old buffer. On WebGL2, upload the
contents again instead of copying them on the GPU; [the example](#many-meshes-in-one-webgl2-buffer) does that and says
why.

### Another size for a block

There is no `resize`. Allocate, copy, free:

```js
/** Returns the new handle or the refusal. data: a typed array with one element per unit. */
function replace(data, ranges, old, newSize) {
  const from = ranges.offsetOf(old), size = ranges.sizeOf(old); // a dead handle throws here, nothing is reserved yet
  const block = ranges.alloc(newSize);
  if (block < 0) return block;                                  // the old block is untouched
  data.copyWithin(ranges.offsetOf(block), from, from + Math.min(newSize, size));
  ranges.free(old);
  return block;
}
```

For a moment both blocks are live. So keep one block spare, and room for both sizes, or this answers -2 or -1.

### Errors

- Every bad argument throws a `RangeError` before anything changes: a fraction, `NaN`, a string, a size of 0. Only
  `isLive` answers `false` instead. With two bad arguments it is unspecified which one is named.
- A call that throws has changed nothing. The one exception is `reset()`, see below.
- A call that the engine stops, at the stack limit or at a timeout, never leaves the instance half changed. This has
  the same exception.
- **A `reset()` that is cut short,** by a stack overflow or a timeout, may have changed nothing. Otherwise every other
  method then throws until `reset()` has run to its end, and `isLive` answers `false`. The six numbers can be read but
  mean nothing until then. What is thrown is a plain `Error` that names `reset()`, whatever the arguments are. Call
  `reset()` again: every block is gone, as you wanted.

---

## Composability

### Many meshes in one WebGL2 buffer

`SharedBuffer` owns a buffer and does the uploads. The allocator only says where. One for vertices, one for indices.

<details open>
<summary>The whole module: upload, grow, draw.</summary>

```js
import { RangeAllocator, NO_SPACE, MAX_LENGTH } from "@zakkster/lite-tlsf";

/** One WebGLBuffer that many meshes share. RangeAllocator says where; this class owns the buffer and uploads. */
export class SharedBuffer {
  /** target: gl.ARRAY_BUFFER or gl.ELEMENT_ARRAY_BUFFER. unitBytes: bytes per unit. */
  constructor(gl, target, unitBytes, units, maxBlocks) {
    this.gl = gl;
    this.target = target;
    this.unitBytes = unitBytes;
    this.ranges = new RangeAllocator(units, maxBlocks);
    this.contents = new Map();          // handle -> the data of that block, for the next buffer
    this.buffer = this.make(units);
  }

  make(units) {
    const gl = this.gl, bytes = units * this.unitBytes, buffer = gl.createBuffer();
    gl.bindVertexArray(null);           // an index buffer binding belongs to the vertex array
    gl.bindBuffer(this.target, buffer); // the first binding fixes what kind of buffer it is
    gl.bufferData(this.target, bytes, gl.DYNAMIC_DRAW);
    if (gl.getBufferParameter(this.target, gl.BUFFER_SIZE) !== bytes) {
      gl.deleteBuffer(buffer);
      throw new Error("no buffer of " + bytes + " bytes");
    }
    return buffer;
  }

  /**
   * Upload data, return its handle. data: a typed array whose byteLength is a multiple of unitBytes. It is kept, not
   * copied: do not change it while the block is live. align: in units, any whole number.
   */
  add(data, align = 1) {
    const size = data.byteLength / this.unitBytes, ranges = this.ranges;
    const reserve = () => (align === 1 ? ranges.alloc(size) : ranges.allocAligned(size, align));
    let handle = reserve();
    const need = size + align - 1;      // with that much more room it fits; at the block limit growing does not help
    if (handle === NO_SPACE && ranges.length + need <= MAX_LENGTH && ranges.liveBlocks < ranges.maxBlocks) {
      const more = Math.max(need, ranges.length >> 2);
      this.grow(Math.min(ranges.length + more, MAX_LENGTH));
      handle = reserve();
    }
    if (handle < 0) throw new Error(ranges.liveBlocks < ranges.maxBlocks ? "no room" : "maxBlocks blocks are live");
    try {
      this.upload(handle, data);
    } catch (error) {                   // WebGL refuses some arrays, for example one over a resizable buffer
      ranges.free(handle);
      throw error;
    }
    this.contents.set(handle, data);
    return handle;
  }

  upload(handle, data) {
    const gl = this.gl;
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.buffer); // this target leaves the vertex array alone
    gl.bufferSubData(gl.COPY_WRITE_BUFFER, this.byteOffset(handle), data);
  }

  remove(handle) {
    this.ranges.free(handle);           // a dead handle throws here
    this.contents.delete(handle);
  }

  /** Ask at draw time, do not store it. */
  byteOffset(handle) { return this.ranges.offsetOf(handle) * this.unitBytes; }

  grow(units) {
    if (!Number.isInteger(units) || units < this.ranges.length || units > MAX_LENGTH) {
      throw new RangeError("bad length");
    }
    const old = this.buffer, next = this.make(units); // the larger buffer first: if that fails, nothing has changed
    this.ranges.grow(units);            // then the range, which cannot shrink again
    this.buffer = next;                 // nothing may use the old buffer from here on
    for (const [handle, data] of this.contents) this.upload(handle, data);
    this.gl.deleteBuffer(old);
  }

  /** After "webglcontextrestored": a new buffer of the same length. Handles and places stay as they are. */
  restore() {
    this.buffer = this.make(this.ranges.length);
    for (const [handle, data] of this.contents) this.upload(handle, data);
  }
}

/**
 * mesh: { vertices, indices, stride, count }, the first two are handles from add().
 * attributes: a list of [location, size, type, normalized, byteOffset].
 * Indices are 16 bits each (Uint16Array); for a Uint32Array use gl.UNSIGNED_INT.
 * WebGL2 has no base vertex, so the attribute pointers carry the vertex offset. Bind your vertex array first,
 * with these attributes enabled.
 */
export function drawMesh(gl, vertexBuffer, indexBuffer, mesh, attributes) {
  const base = vertexBuffer.byteOffset(mesh.vertices);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer.buffer);
  for (const [location, size, type, normalized, at] of attributes) {
    gl.vertexAttribPointer(location, size, type, normalized, mesh.stride, base + at);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer.buffer);
  gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, indexBuffer.byteOffset(mesh.indices));
}
```

</details>

**Why it uploads again when it grows.** The short way would be a copy on the GPU, with `copyBufferSubData`. On an Adreno
phone a buffer that was filled by such a copy can lose that data when a draw and then an upload follow, without an
error. We saw it on an Adreno 710 in Chrome 159 on OpenGL ES, and not on Vulkan on the same phone. Projects with an
Adreno 830 and an 840 report what may be the same. The report is
[ANGLE issue 600579754](https://issues.angleproject.org/issues/600579754).

**The price:** the data of every block stays in your memory, and you must not change it while the block is live.

**One rule for the frame: first change, then record the draws, then submit.** Do not add, remove or grow between the
first draw and the end of the frame.

- The attribute pointers are set at draw time. A vertex array that still points to the old buffer after `grow` draws
  the old data, without an error.
- A range that you freed may be written again once the draws that used it are issued (WebGL2) or submitted (WebGPU).
- If `indexBuffer.add` throws, remove the vertex block that you have just added.
- Different vertex layouts can share one buffer: use a unit of 4 bytes and `add(data, stride / 4)`.
- Several allocators with one buffer each are pages. A full page stays as it is, and the next mesh goes into a new one.
  Nothing has to grow, but you bind more buffers, and each mesh has to remember its page beside its handle.

Where a draw call takes the offsets:

| | Vertex offset | Index offset |
|---|---|---|
| WebGL2 `drawArrays` | `first` | - |
| WebGL2 `drawElements` | none; the byte offset in `vertexAttribPointer` | byte offset |
| WebGPU `draw` | `firstVertex` | - |
| WebGPU `drawIndexed` | `baseVertex` | `firstIndex` |

Where the call counts in vertices (`first`, `firstVertex`, `baseVertex`), align the block to its stride.

### Growing a WebGPU buffer

`createBuffer` always returns an object, also when there is no memory for it. So wait for the answer before you copy
from the old buffer and destroy it.

```js
import { RangeAllocator } from "@zakkster/lite-tlsf";

const STRIDE = 24;                                    // one unit = one vertex of 24 bytes
const vertices = new RangeAllocator(4096, 1024);      // for a buffer of 4096 * STRIDE bytes
const quad = vertices.alloc(4);                       // write it at vertices.offsetOf(quad) * STRIDE

/**
 * Resolves to the larger buffer, or to null: there is no such buffer, or the device is lost. Then `ranges` has not
 * changed, and if the device is alive, `old` is still the one to use.
 * old: a buffer for all of `ranges`, with the usages COPY_SRC and COPY_DST. unitBytes: a multiple of 4.
 */
export async function growBuffer(device, old, ranges, unitBytes, units) {
  if (!Number.isInteger(units) || units < ranges.length) throw new RangeError("bad length");
  device.pushErrorScope("validation");
  device.pushErrorScope("out-of-memory");
  const next = device.createBuffer({ size: units * unitBytes, usage: old.usage });
  const errors = await Promise.all([device.popErrorScope(), device.popErrorScope()]);
  const lost = await Promise.race([device.lost, null]); // a lost device reports no error, so ask for that too
  if (lost !== null || errors[0] !== null || errors[1] !== null) {
    next.destroy();
    return null;
  }
  ranges.grow(units);                                 // from here on nothing waits
  const encoder = device.createCommandEncoder();
  encoder.copyBufferToBuffer(old, 0, next, 0, old.size);
  device.queue.submit([encoder.finish()]);
  old.destroy();
  return next;                                        // replace every reference to `old`, bind groups too
}
// buffer = (await growBuffer(device, buffer, vertices, STRIDE, 8192)) ?? buffer;
```

- Start one growth at a time, and not while a frame is recorded but not submitted.
- **An odd number of 16-bit indices needs padding.** `writeBuffer` takes only multiples of 4 bytes, for the place and
  for the size. Use an index unit of 4 bytes, which is two indices, and add one unused index at the end if the number
  is odd. `firstIndex` is then twice the offset.
- The loss on Adreno was seen on WebGL2. WebGPU has not been tested on such a phone.

### A lost device or context

Keep the allocator. Its tables are not on the GPU, so every handle and every place is still right. Make a new buffer of
the same length and upload every live block again at its old offset. `restore()` above does that for WebGL2; call it
when the event `webglcontextrestored` comes, on every `SharedBuffer`. The event comes only if you called
`preventDefault()` on `webglcontextlost`.

### A region of a WebAssembly memory

Clips of different length, placed by JavaScript and read in place by a module. `dsp` is your module, `memory` its
memory.

```js
import { RangeAllocator } from "@zakkster/lite-tlsf";

// `memory` is the module's WebAssembly.Memory. The module leaves everything from REGION on alone.
const REGION = 1 << 20;                                          // first byte of the region
let floats = new Float32Array(memory.buffer, REGION);            // one unit = one float
const clips = new RangeAllocator(floats.length, 1024);           // at most 1024 clips at one time

function addClip(samples) {
  if (floats.buffer !== memory.buffer) floats = new Float32Array(memory.buffer, REGION); // the memory has grown
  const clip = clips.alloc(samples.length);
  if (clip < 0) return clip;                                     // -1: no room, -2: too many clips
  floats.set(samples, clips.offsetOf(clip));
  return clip;
}

const pad = addClip(padSamples);
const kick = addClip(kickSamples);
if (kick > 0) {
  const address = REGION + clips.offsetOf(kick) * 4;             // the module wants a byte address
  console.log(dsp.sum(address, clips.sizeOf(kick)));             // it reads the clip in place, no copy
  clips.free(kick);                                              // only after the module is done with it
}

memory.grow(16);                                                 // detaches every view of the memory
floats = new Float32Array(memory.buffer, REGION);                // so make the view again
clips.grow(floats.length);                                       // clips stay where they are
```

Most compiled modules (Emscripten, Rust) keep their own data in this memory. Give the allocator a region that the
module leaves alone, or use the module's own `malloc`. The example takes everything from `REGION` to the end, so nobody
else may grow this memory.

---

## Zero-GC design notes

<details>
<summary>What is allocated, and when.</summary>

**Zero heap allocation per call once optimized; unoptimized calls can create short-lived heap numbers.**

| Operation | Heap objects per call, once optimized |
|---|---|
| `alloc`, `allocAligned`, a refusal included | 0 |
| `free` | 0 |
| `offsetOf`, `sizeOf`, `isLive`, the six numbers | 0 |
| `grow`, `reset` | 0 |
| a call that throws | the error |
| `new RangeAllocator(...)` | the instance and its 8 tables: 48 bytes for each block of `maxBlocks`, and 3,480 bytes |

- No object per block. A block is a row in typed arrays, and a handle is a number.
- The tables never grow, so no call allocates one later.
- `free`, `allocAligned` and `grow` contain no loop. `alloc` has one, and it runs only after the first search has
  failed. If the first search fails, `alloc` reads the free ranges of one size class until one fits, and there can be
  up to `maxBlocks` of them. `reset` goes through all tables.

</details>

---

## Design decisions worth knowing

- **The books are outside.** So it works for memory that JavaScript cannot read, and a write past the end of a block
  damages your data, never the allocator. The price is a table of a fixed size, paid in the constructor.
- **Dead handles stay dead, and the instance wears out instead.** The other choice, counters that start again, frees
  somebody else's block one day, without an error.
- **The limit counts live blocks, not table entries.** So -2 has one plain meaning and does not depend on the order in
  which you free.
- **Exact split.** Free ranges are sorted into 32 lists per power of two, and what is left of a range stays free. If
  you have many sizes within 3% of each other, round them up yourself: the holes then fit each other.
- **-1 means "nothing fits" in `alloc`.** It earns that by a second, longer look, and only after the first search has
  failed.
- **First compute, then store.** A method does everything that could be stopped before it changes the first table.
  That is why a call that throws leaves no damage. `reset()` cannot work like that, so it marks the instance instead.
- **`RangeError` for a dead handle, not `NaN`.** A `NaN` offset would turn into 0 in a WebGL call and overwrite the
  first block.
- **No `resize` and no moving in this version.** Nobody has asked for them yet. Both can come later without breaking
  you.

---

## Benchmarks

The [benchmark](https://github.com/PeshoVurtoleta/lite-tlsf/blob/master/benchmark/METHODOLOGY.md) runs this allocator
beside PlayCanvas' block allocator, `@thi.ng/malloc`, `memory-allocator` and `@humanwhocodes/memory`. They were built
for different jobs. A row shows how each one behaves on one load, not which one is better.

- **[How full the range gets.](https://github.com/PeshoVurtoleta/lite-tlsf/blob/master/benchmark/results/COUNTS.md)**
  Level with a true best fit on 9 of the 10 loads that count, behind it on the tenth. With aligned requests it trails on
  two.
- **[Work per call.](https://github.com/PeshoVurtoleta/lite-tlsf/blob/master/benchmark/results/WORK.md)** A `free`, or
  an `alloc` whose first search finds a range, looks at 43 table entries at most, and at no more with 65,536 live blocks
  than with 256. An `alloc` whose first search misses is the weak side: it may read its whole size class.
- **[Time.](https://github.com/PeshoVurtoleta/lite-tlsf/blob/master/benchmark/results/TIMING.md)** One run on an Apple
  M4 Pro with Node 26.8.2, on 2026-12-31: a measurement, not a law. In one of two replays there is no clear difference
  from a PlayCanvas allocator that has its records ready. When the newest block is freed first, a plain first fit is 1.3
  to 3.4 times as fast, from 256 live blocks on. So this README does not claim to be faster than other range allocators.

---

## Testing

**285 deterministic tests and 350 planted faults**, and a torture run for leaks and garbage collections.

```bash
npm test             # node:test suites
npm run test:types   # the typings: right uses compile, wrong ones do not
npm run torture      # @zakkster/lite-leak + @zakkster/lite-gc-profiler
npm run verify       # everything that must pass before a release; CI runs it on node 26.8.2
```

`npm test` visits every state that valid calls can reach on every range of up to 7 units, 6,594 states. From each
state it makes every kind of call and compares the result with an independent model. No block overlaps another, no
unit is lost, and -1 from `alloc` always means that no free range fits. This holds for one instance on one thread,
without worn-out entries and with no engine error in the middle of a call. It is not a proof for longer ranges.

The planted faults are broken copies of the class, of the tests' own checker and of the package files, each of which
must be caught.

**The time of an `alloc` plus a `free` does not grow noticeably with the number of live blocks.** In version 1.0.0 it
took at most 2.3% longer with 32,768 blocks than with 256 (the median of 15 processes), on GitHub's Linux machines with
Node 24 and 26.8.2 and on an Apple M4 Pro with Node 26.8.2. This holds for an `alloc` whose first search finds a range;
one that misses may read its whole size class. The test touches the same amount of memory at every size, so it does not
show cache effects.

**The protection against interrupted calls costs time.** On an Apple M4 Pro with Node 26.8.2, on 2026-12-29, one
`alloc` plus one `free` took about 4% longer than in a plain build of the same allocator without that protection (mean
of 21 rounds, interval 4.2% to 4.5%). That was with a V8 setting that makes Node compile both builds alike. With Node's
default setting it compiles them differently, and the build with the protection even took 5% less time (interval 3.5%
to 6.4%). That is not a gain from the protection, so its exact cost there is not known. Other machines were not tried.
The setting and the runs are in [LEDGER.md](https://github.com/PeshoVurtoleta/lite-tlsf/blob/master/LEDGER.md), entry
C38.

---

## What this is not

- **Not a memory manager.** It does not copy, upload or clear anything.
- **Not a compactor.** It does not move blocks.
- **Not elastic.** The block table does not grow, and the range does not shrink.
- **Not thread-safe.** One instance belongs to one thread.
- **Not safe behind a wrapper that runs your code when a field is written,** such as a `Proxy` with a `set` trap or a
  deeply reactive store. Such code runs in the middle of a call. If it calls the allocator or throws, it can damage
  the instance. Call the instance itself.
- **Not persistent.** Its state cannot be saved and loaded.
- **Not a lookup table.** It gives you no small number per block for tables of your own; use the handle as a `Map`
  key.
- **Not an adapter.** It contains no code for any engine or framework.

Moving blocks, a shorter range, `resize` and a growing table can come later without breaking you. About the rest we
promise nothing.

---

## Ecosystem

None of these uses `lite-tlsf`. They are the better choice when all pieces have the same size, or when the oldest goes
first:

- [`lite-object-pool`](https://www.npmjs.com/package/@zakkster/lite-object-pool) -- reuses objects of one type
- [`lite-arena`](https://www.npmjs.com/package/@zakkster/lite-arena) -- entity slots with generational handles
- [`lite-ring-buffer`](https://www.npmjs.com/package/@zakkster/lite-ring-buffer) -- a circular buffer of floats

---

## License

MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
