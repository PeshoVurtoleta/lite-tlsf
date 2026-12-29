// Every use here must compile under strict. MIT (c) Zahary Shinikchiev
import { RangeAllocator, NO_SPACE, NO_BLOCKS, MAX_LENGTH, VERSION } from "@zakkster/lite-tlsf";
import type { RangeHandle } from "@zakkster/lite-tlsf";

const ranges: RangeAllocator = new RangeAllocator(0, 1024);
const minusOne: -1 = NO_SPACE;
const minusTwo: -2 = NO_BLOCKS;
const most: 1073741823 = MAX_LENGTH;
const version: "1.0.1" = VERSION;

const a: number = ranges.alloc(100);
if (a === NO_SPACE) ranges.grow(ranges.length + 100);
else if (a === NO_BLOCKS) throw new Error("too many blocks");
const b: RangeHandle = ranges.allocAligned(100, 24);
const names = new Map<RangeHandle, string>([[b, "kick"]]);
const place: number = ranges.offsetOf(b) + ranges.sizeOf(b);
const live: boolean = ranges.isLive(b) && ranges.isLive(-1);
const numbers: number[] = [ranges.length, ranges.usedUnits, ranges.freeUnits, ranges.liveBlocks, ranges.freeBlocks,
    ranges.maxBlocks];
const nothing: void = ranges.free(b);
const alsoNothing: void = ranges.grow(MAX_LENGTH);
const reset: void = ranges.reset();
export { minusOne, minusTwo, most, version, names, place, live, numbers, nothing, alsoNothing, reset };
