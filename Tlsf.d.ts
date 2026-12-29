// @zakkster/lite-tlsf 1.0.1 -- MIT (c) Zahary Shinikchiev
// Hands out ranges of a length. Never reads or writes the memory that the length stands for.

/**
 * Opaque, a whole number above 0. Works as a Map key.
 * Belongs to the instance that returned it; another instance may accept it by mistake.
 * After `free` or `reset` it is refused for ever.
 */
export type RangeHandle = number;

/**
 * No room. From `alloc`: no free range holds `size` units.
 * From `allocAligned`: no free range is 1/32 or more larger than `size + align - 1`;
 * one below that limit can fit and still be missed.
 */
export declare const NO_SPACE: -1;
/** `maxBlocks` blocks are live. Growing the range does not help. */
export declare const NO_BLOCKS: -2;
/** The largest length, in units: 2^30 - 1. */
export declare const MAX_LENGTH: 1073741823;
export declare const VERSION: "1.0.1";

/**
 * Sizes, offsets and lengths are whole numbers of a unit that you choose (a byte, a float, a vertex).
 *
 * A refused argument, a handle that is not live included, throws a RangeError before anything changes;
 * only `isLive` answers false instead.
 *
 * A `reset()` that is cut short, by a stack overflow or a time limit, is the exception. It may have changed
 * nothing; if not, every method but `reset` and `isLive` then throws a plain Error, whatever its arguments
 * are, and the six numbers mean nothing, until a `reset()` completes.
 *
 * The six numbers cannot be written, and reading them does not throw.
 */
export declare class RangeAllocator {
    /**
     * @param length    units to manage, 0 .. MAX_LENGTH; `grow` can extend it later
     * @param maxBlocks most blocks that may be live at one time, 1 .. 524287; it can never be raised
     */
    constructor(length: number, maxBlocks: number);

    /** Units managed now. */
    readonly length: number;
    /** `length - freeUnits`: the units in live blocks. */
    readonly usedUnits: number;
    /** Units in free ranges. That many free units are no promise that a block of that size fits. */
    readonly freeUnits: number;
    /** Blocks that are live now. */
    readonly liveBlocks: number;
    /** Number of separate free ranges. */
    readonly freeBlocks: number;
    /** Most live blocks now. Falls by one with the first worn-out table entry, then with every second one. */
    readonly maxBlocks: number;

    /**
     * Reserve `size` units, 1 .. MAX_LENGTH.
     * Returns a handle above 0, or NO_SPACE, or NO_BLOCKS. If both refusals apply, either may come.
     * A refusal changes nothing. Which free range is picked is unspecified, and nothing is cleared.
     */
    alloc(size: number): number;
    /**
     * As `alloc`, and the offset is a multiple of `align`, any whole number of units, 1 .. MAX_LENGTH.
     * NO_SPACE is weaker here (see NO_SPACE). After it, growing by `size + align - 1` always makes
     * room, where MAX_LENGTH allows it.
     */
    allocAligned(size: number, align: number): number;
    /**
     * Give a block back.
     * Do not free a range that a module or a thread is still reading, or that a recorded but not yet submitted draw
     * uses.
     */
    free(handle: RangeHandle): void;

    /** First unit of a live block. */
    offsetOf(handle: RangeHandle): number;
    /** Exactly the size that was asked for. */
    sizeOf(handle: RangeHandle): number;
    /** True for a live handle, false for every other number. No argument makes it throw. */
    isLive(handle: number): boolean;

    /**
     * Extend the range to `newLength` units, at most MAX_LENGTH. Moves nothing and cannot be undone.
     * The current length does nothing; a smaller one is a RangeError.
     */
    grow(newLength: number): void;
    /**
     * Free everything. Every handle given out before is refused.
     * The length stays, and worn-out table entries stay worn out.
     */
    reset(): void;
}
