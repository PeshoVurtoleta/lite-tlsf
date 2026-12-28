/**
 * HalfFit.mjs -- the must-fail control for fill: the pool with one level of lists, nothing else changed.
 *
 * Use: import { halfFit } from "./HalfFit.mjs". Not a program. Made from the text of ../Tlsf.js by three edits, each
 * of which must match exactly once. One free list per power of two; the second level is gone. A fill row in which this
 * does not fill worse than the pool cannot tell a good search from a poor one: rule V2 makes it void.
 */
import { RangeAllocator, VERSION } from "../Tlsf.js";
import { engineSha, engineSource, poolAdapter } from "./Pool.mjs";

const EDITS = [
    ["    if (size < 32) return size;\n", ""],
    ["return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);", "return f << 5;"],
    ["const ROWS = 26;", "const ROWS = 30;"],
];

let source = engineSource;
for (const [from, to] of EDITS) {
    const hits = source.split(from).length - 1;
    if (hits !== 1) throw new Error("HalfFit.mjs: " + hits + " matches and not 1 for " + JSON.stringify(from));
    source = source.replace(from, () => to);
}

/** The class itself, for Misuse.mjs. */
export const HalfFitAllocator =
    (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).RangeAllocator;

/** Free holes of 40 and then of 60 units, both between live blocks; which of them serves a request for 33? */
function holeTaken(Class) {
    const p = new Class(1024, 64);
    const small = p.alloc(40);
    p.alloc(1);
    const large = p.alloc(60);
    p.alloc(1);
    const holes = new Map([[p.offsetOf(small), 40], [p.offsetOf(large), 60]]);
    p.free(small);
    p.free(large);
    return holes.get(p.offsetOf(p.alloc(33)));
}
if (holeTaken(RangeAllocator) !== 40 || holeTaken(HalfFitAllocator) !== 60) {
    throw new Error("HalfFit.mjs: the edits do not have their effect: the pool takes the hole of "
        + holeTaken(RangeAllocator) + ", HalfFit that of " + holeTaken(HalfFitAllocator));
}

export const halfFit = poolAdapter(HalfFitAllocator, {
    name: "halfFit",
    label: "HalfFit: the pool with one level of lists, nothing else changed (must-fail control for fill)",
    version: VERSION + " with three edits, Tlsf.js sha256 " + engineSha.slice(0, 8),
});
