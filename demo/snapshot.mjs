/**
 * snapshot.mjs -- the one shape that every picture is drawn from. Knows no allocator.
 *
 * A snapshot is a plain object, made at one moment and never changed. "Row" = a row of the allocator's table, which the
 * README and the page call an entry; 0 = none. Blocks, live and free, stand in the order of their place in the range.
 * List number = 32 * line + column.
 *
 *   ints     length, usedUnits, freeUnits, liveBlocks, freeBlocks, maxBlocks   the allocator's six public numbers
 *            rows          rows of the table                  rowsWorn     rows that are used up for ever
 *            usesPerRow    owners one row can have            typedBytes   bytes of all its typed arrays
 *            noSpace, noBlocks   how often it answered -1 and -2 (counted by the caller, the library does not)
 *            spareRow, spareHandle   the row that the next split takes, and the handle it will give
 *            lineBits      bit k set: line k of the lists has a free block
 *   per block (Int32Array, all of one length)
 *            row, off, size
 *            live          1 or 0
 *            handle        live: the handle. Free: minus the handle that the next owner gets, 0 if the row is worn out
 *            uses          live: which owner of this row it is, from 1. Free: which one comes next, 0 if worn out
 *            before, after the rows of the two neighbours
 *            nextFree      next row in the same list of free blocks
 *   per list (Int32Array)
 *            columnBits    26 lines: bit c set: list (line, c) is not empty
 *            heads         832 lists: the first row
 * MIT (c) Zahary Shinikchiev
 */
export const LINES = 26; // enough for every size up to 2^30 - 1
export const COLUMNS = 32;

const INTS = ["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks", "rows", "rowsWorn",
    "usesPerRow",
    "typedBytes", "noSpace", "noBlocks", "spareRow", "spareHandle", "lineBits"];
const PER_BLOCK = ["row", "off", "size", "live", "handle", "uses", "before", "after", "nextFree"];
const PER_LIST = { columnBits: LINES, heads: LINES * COLUMNS };

/** Field -> "int", "block" or "list". */
export const SHAPE = Object.freeze(Object.fromEntries([
    ...INTS.map((f) => [f, "int"]), ...PER_BLOCK.map((f) => [f, "block"]),
        ...Object.keys(PER_LIST).map((f) => [f, "list"]),
]));

/** The named fields of a snapshot, checked. Throws on a field that is missing, of the wrong type or the wrong length.
 * */
export function pick(who, snap, fields) {
    if (snap === null || typeof snap !== "object") throw new Error("[demo] " + who + ": no snapshot");
    const out = {};
    let blocks = -1;
    for (const f of fields) {
        const kind = SHAPE[f];
        if (kind === undefined) throw new Error("[demo] " + who + ": unknown field " + f);
        if (!Object.hasOwn(snap, f)) throw new Error("[demo] " + who + ": the snapshot has no field " + f);
        const v = snap[f];
        if (kind === "int") {
            if (!Number.isInteger(v)) throw new Error("[demo] " + who + ": " + f + " is not a whole number");
        } else {
            if (!(v instanceof Int32Array)) throw new Error("[demo] " + who + ": " + f + " is not an Int32Array");
            if (kind === "block" && blocks < 0) blocks = v.length;
            const want = kind === "block" ? blocks : PER_LIST[f];
            if (v.length !== want) throw new Error("[demo] " + who + ": " + f + " has the wrong length");
        }
        out[f] = v;
    }
    return out;
}
