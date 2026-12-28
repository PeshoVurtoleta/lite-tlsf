/**
 * half-fit.mjs -- HalfFit, the foil of the third scene: Tlsf.js with three edits, so that it has one list of free
 * ranges per power of two and not 32. Everything else stays, the walk of alloc through its own list too.
 * The edits are copied from .handoff/m/pool.mjs (HALF). Each must match exactly once, else this throws.
 * MIT (c) Zahary Shinikchiev
 */
const EDITS = [
    ["    if (size < 32) return size;\n", ""],
    ["return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);", "return f << 5;"],
    ["const ROWS = 26;", "const ROWS = 30;"], // one row per power of two up to 2^29, the row of the largest sizes
];
const built = new WeakSet();

/** The text of HalfFit, made from the text of Tlsf.js. */
export function halfFitSource(tlsfText) {
    let text = tlsfText;
    for (const [from, to] of EDITS) {
        const hits = text.split(from).length - 1;
        if (hits !== 1) throw new Error("[demo] HalfFit: " + hits + " matches and not 1 for " + JSON.stringify(from));
        text = text.replace(from, () => to);
    }
    return text;
}

/** The RangeAllocator class of that text. The same way in a page and in Node. */
export async function loadHalfFit(tlsfText) {
    const m = await import("data:text/javascript," + encodeURIComponent(halfFitSource(tlsfText)));
    built.add(m.RangeAllocator);
    return m.RangeAllocator;
}

/** Was this class made by loadHalfFit()? */
export function isHalfFit(Class) { return built.has(Class); }

/** Smallest and largest size of the HalfFit list that a free range of `size` units belongs to, as [lo, hi]. */
export function halfSizesOf(size) {
    const lo = 2 ** (31 - Math.clz32(size));
    return [lo, 2 * lo - 1];
}
