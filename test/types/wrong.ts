// Every line under a directive is a wrong use and must be an error. check.mjs compiles each one alone, after the
// lines above the first directive; one use is one line. MIT (c) Zahary Shinikchiev
import { RangeAllocator, NO_SPACE, NO_BLOCKS, MAX_LENGTH, VERSION } from "@zakkster/lite-tlsf";
const r = new RangeAllocator(1000, 10);
const h = r.alloc(10);

// @ts-expect-error the length alone is not enough
new RangeAllocator(1000);
// @ts-expect-error there is no options object
new RangeAllocator(1000, 10, { retire: false });
// @ts-expect-error a buffer is not a length
new RangeAllocator(new ArrayBuffer(1000), 10);
// @ts-expect-error maxBlocks is a number
new RangeAllocator(1000, "10");
// @ts-expect-error a class, not a function
RangeAllocator(1000, 10);
// @ts-expect-error a size is a number
r.alloc("10");
// @ts-expect-error a size is needed
r.alloc();
// @ts-expect-error alloc takes no alignment
r.alloc(10, 4);
// @ts-expect-error allocAligned needs its alignment
r.allocAligned(10);
// @ts-expect-error a size is a number
r.allocAligned("10", 4);
// @ts-expect-error an alignment is a number
r.allocAligned(10, "4");
// @ts-expect-error a handle is a number
r.free("5");
// @ts-expect-error a handle is a number
r.offsetOf("5");
// @ts-expect-error a handle is a number
r.sizeOf("5");
// @ts-expect-error a handle is a number
r.isLive("5");
// @ts-expect-error a length is a number
r.grow("2000");
// @ts-expect-error reset takes nothing
r.reset(1);
// @ts-expect-error alloc returns a number, not an object with an offset
h.offset;
// @ts-expect-error free returns nothing
const freed: number = r.free(h);
// @ts-expect-error grow returns nothing
const grown: number = r.grow(2000);
// @ts-expect-error reset returns nothing
const cleared: number = r.reset();
// @ts-expect-error null is not a handle
r.offsetOf(null);
// @ts-expect-error a missing handle is not a handle
r.sizeOf(new Map<string, number>().get("kick"));
// @ts-expect-error read-only
r.length = 2000;
// @ts-expect-error read-only
r.usedUnits = 0;
// @ts-expect-error read-only
r.freeUnits = 0;
// @ts-expect-error read-only
r.liveBlocks = 0;
// @ts-expect-error read-only
r.freeBlocks = 0;
// @ts-expect-error read-only
r.maxBlocks = 20;
// @ts-expect-error not in 1.0.0
r.resize(h, 20);
// @ts-expect-error not in 1.0.0
r.compact(1, () => {});
// @ts-expect-error not in 1.0.0
r.statsInto(new Float64Array(8));
// @ts-expect-error not in 1.0.0
r.growBlocks(20);
// @ts-expect-error a constant
MAX_LENGTH = 5;
// @ts-expect-error -1 and -2 are different answers
const same: -2 = NO_SPACE;
// @ts-expect-error -2 is not -1
const other: -1 = NO_BLOCKS;
// @ts-expect-error the largest length is one below 2^30
const over: 1073741824 = MAX_LENGTH;
// @ts-expect-error another version
const older: "0.9.0" = VERSION;
// @ts-expect-error an argument is needed
r.free();
// @ts-expect-error an argument is needed
r.offsetOf();
// @ts-expect-error an argument is needed
r.sizeOf();
// @ts-expect-error an argument is needed
r.isLive();
// @ts-expect-error an argument is needed
r.grow();
// @ts-expect-error a plain value comes back, never any
r.allocAligned(10, 4).offset;
// @ts-expect-error a plain value comes back, never any
r.offsetOf(h).offset;
// @ts-expect-error a plain value comes back, never any
r.sizeOf(h).offset;
// @ts-expect-error a plain value comes back, never any
r.isLive(h).offset;
// @ts-expect-error a plain value comes back, never any
r.length.offset;
// @ts-expect-error a plain value comes back, never any
r.usedUnits.offset;
// @ts-expect-error a plain value comes back, never any
r.freeUnits.offset;
// @ts-expect-error a plain value comes back, never any
r.liveBlocks.offset;
// @ts-expect-error a plain value comes back, never any
r.freeBlocks.offset;
// @ts-expect-error a plain value comes back, never any
r.maxBlocks.offset;
// @ts-expect-error there is no default export
import Tlsf from "@zakkster/lite-tlsf";
