// Mutants of the build for the rows of test/limit.test.mjs. An entry is described in ../mutants.mjs.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { within } from "../make.mjs";

const m = (row, name, rx, ...edits) => ({ row, name, edits, rx });
const LIMIT_ALLOC = 'if (this._liveBlocks >= this._maxBlocks) return this._refuse("alloc");';
const LIMIT_ALIGNED = 'if (this._liveBlocks >= this._maxBlocks) return this._refuse("allocAligned");';
const DOOR = "isWhole(maxBlocks, 1, MAX_BLOCKS)";
const ONE_FEWER = ["const nodes = 2 * maxBlocks + 2;", "const nodes = 2 * maxBlocks + 1;"];
const SHORT_SPARES = ["else if (i > any) {", "else if (i > any && i < nodes - 1) {"];
const ONE_MORE = "\n        if (this._fnext[this._fnext[this._spare]] === 0) return NO_BLOCKS;";
const FELL = "limit -= worn & 1;";
const CARRIER = "const m = pfree ? pv : nfree ? nx : x; // carries the merged range\n";
const atLimit = (body) => "if (this._liveBlocks >= this._maxBlocks) {\n" + body.map((l) => "            " + l +
    "\n").join("") + "        }";

export default [
    m("C02", "nodes-one-allowed", /^C02: maxBlocks 0 /, [DOOR, "isWhole(maxBlocks, 0, MAX_BLOCKS)"]),
    m("C02", "nodes-cap-off-by-one", /^C02: maxBlocks 524288 /, [DOOR, "isWhole(maxBlocks, 1, MAX_BLOCKS + 1)"]),
    m("C02", "nodes-limit-doubled", /^C02: maxBlocks 524288 /, [DOOR, "isWhole(maxBlocks, 1, 2 * MAX_BLOCKS)"]),
    m("C02", "cap-one-low", /^C02: maxBlocks 524287 threw/, [DOOR, "isWhole(maxBlocks, 1, MAX_BLOCKS - 1)"]),
    m("C03", "one-node-fewer", /^C03: maxBlocks/, ONE_FEWER),
    m("C03", "one-node-short-spares", /^C03: /, SHORT_SPARES),
    m("N01", "needs-one-node-more", /^N01: alloc gave -2/, [LIMIT_ALLOC, LIMIT_ALLOC + ONE_MORE]),
    m("N01", "needs-one-node-more-aligned", /^N01: allocAligned gave -2/, [LIMIT_ALIGNED, LIMIT_ALIGNED + ONE_MORE]),
    m("N02", "refuses-after-remove", /^N02: alloc.* changed _heads/, [LIMIT_ALLOC, atLimit([
        "const g = this._find(size);", "if (g !== 0) this._heads[classOf(size)] = this._fnext[g];",
        'return this._refuse("alloc");'])]),
    m("N02", "aligned-refuses-after-count", /^N02: allocAligned.* changed _freeBlocks/, [LIMIT_ALIGNED, atLimit([
        "this._freeBlocks--;", 'return this._refuse("allocAligned");'])]),
    m("N02", "exact-fit-over-the-limit", /^N02: alloc\(1\), exact fit/, [LIMIT_ALLOC, atLimit([
        "const g = this._find(size);", 'if (g === 0 || this._size(g) !== size) return this._refuse("alloc");'])]),
    m("N03", "limit-with-greater", /^N03: maxBlocks \d+: /, [LIMIT_ALLOC, LIMIT_ALLOC.replace(">=", ">")]),
    m("N04", "one-node-fewer", /^N04: /, ONE_FEWER),
    m("N04", "one-node-short-spares", /^N04: /, SHORT_SPARES),
    ...["alloc", "allocAligned"].map((way) => m("N05", "free-units-zero-at-the-limit-of-" + way,
        new RegExp("^N05: " + way + ", at the limit: freeUnits 0"), within(way === "alloc" ? "_carve" : "_carveAligned",
            "const units = this._freeUnits - size;",
            "const units = live >= this._maxBlocks ? 0 : this._freeUnits - size;"))),
    m("N06", "worn-not-counted", /^N06: maxBlocks 2 after 7 /, [FELL, ""]),
    m("N06", "rounded-down", /^N06: maxBlocks 2 after 7 /, [FELL, "limit -= (worn & 1) ^ 1;"]),
    // a worn-out node is counted when it carries no range any more, not when its last handle ends
    m("N08", "counted-when-it-leaves-the-chain", /^N08: walk: /,
        ["            worn++;\n            " + FELL + "\n", ""],
        [CARRIER, CARRIER + "        if (ended === DEAD && m !== x) worn++;\n" +
            "        if (nfree && m !== nx && tag[nx] === DEAD) worn++;\n" +
            "        limit -= ((worn + 1) >> 1) - ((this._worn + 1) >> 1);\n"]),
    // alloc, exact fit: only a worn-out node gives the block another node, and only then does the store change anything
    m("N08", "worn-exact-fit-back-link-lost", /^N08: walk: block back link wrong/,
        within("_carve", "            prev[right] = x;\n", "")),
    m("N09", "retires-one-early", /^N09: maxBlocks 524286 after 1022 /,
        ["if (ended >= MAX_HANDLE - this._mask) {", "if (ended >= MAX_HANDLE - 2 * this._mask - 1) {"]),
    m("N10", "one-table-more", /^N10: /, ["this._sl = new Int32Array(ROWS);",
        "this._sl = new Int32Array(ROWS);\n        this._spareCount = new Int32Array(nodes);"]),
];
