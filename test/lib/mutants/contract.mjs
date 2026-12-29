// Mutants of the build for the rows C, A, H, S, E of test/contract.test.mjs. An entry is described in ../mutants.mjs.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { within } from "../make.mjs";

const m = (row, name, rx, ...edits) => ({ row, name, edits, rx });
const say = (row, part) => new RegExp("^" + row + ": " + part);

const LENGTH_TEST = "if (!isWhole(length, 0, MAX_LENGTH))";
const CTOR = "    constructor(length, maxBlocks) {\n";
const RESET = "reset() { rebuild(this); }";
const ALLOC = "    alloc(size) {\n";
const ALLOC_TEST = "if (!isWhole(size, 1, MAX_LENGTH)) throwArg(this, \"alloc\", \"size\", size);";
const LIMIT_ALLOC = "if (this._liveBlocks >= this._maxBlocks) return this._refuse(\"alloc\");";
const ALLOC_NONE = "            if (f === 0) return NO_SPACE;\n        }\n        return this._carve(f, size);";
const CARVE_ALL = "return this._carve(f, size);";
const LATE = "            if (size <= this._freeUnits) f = this._late(size);\n";
const WALK = "        while (n !== 0 && this._size(n) < size) n = fnext[n];\n        return n;";
/** The walk of the own class with another loop header, and more code behind the loop. */
const walk = (header, behind = "") => "        " + header + " {\n            if (this._size(n) >= size) return n;\n" +
    "            n = fnext[n];\n        }\n" + behind + "        return 0;";
const HEAD_INSERT = ["        const h = fnext[m] = heads[ti];\n        fprev[m] = 0;\n" +
    "        if (h !== 0) fprev[h] = m;\n        heads[ti] = m;\n",
    "        const h = heads[ti];\n        if (h !== 0) {\n            const second = fnext[h];\n" +
    "            fprev[m] = h;\n            fnext[m] = second;\n            if (second !== 0) fprev[second] = m;\n" +
    "            fnext[h] = m;\n        } else {\n            fprev[m] = 0;\n            fnext[m] = 0;\n" +
    "            heads[ti] = m;\n        }\n"];

const GATE = "if (typeof handle === \"number\" && handle > 0) { // > 0: see isLive()";
const HIT = "if (this._tag[n] === handle) return n;";
const ENDED = "~(ended + this._mask + 1)";
const LAST = "if (ended >= MAX_HANDLE - this._mask) { // the last handle of x";
const WRAPS = [LAST + "\n            ended = DEAD;\n            worn++;\n            limit -= worn & 1;\n" +
    "        } else ended =",
    "if (ended >= MAX_HANDLE - this._mask) ended = ~((this._mask + 1) | x);\n        else ended ="];
const RESET_END = "if (t > 0) tag[i] = t = t >= MAX_HANDLE - mask ? DEAD : ~(t + mask + 1);";
const FIRST_STORES = "        this._liveBlocks = live;\n        this._freeBlocks = blocks;\n" +
    "        this._freeUnits = units;\n";

export default [
    m("C01", "length-any-number", /^C01: length 0\.5 returned/, [LENGTH_TEST,
        "if (!(typeof length === \"number\" && length >= 0 && length <= MAX_LENGTH))"]),
    m("C01", "length-from-buffer", /^C01: length an ArrayBuffer returned/, [CTOR,
        CTOR + "        if (length?.byteLength !== undefined) length = length.byteLength;\n"]),
    m("C04", "length-no-cap", /^C04: length 2\^30 returned/, [LENGTH_TEST, "if (!isWhole(length, 0, 2147483647))"]),
    m("C04", "length-cap-too-low", /^C04: length 2\^30 - 1 threw/, [LENGTH_TEST,
        "if (!isWhole(length, 0, MAX_LENGTH - 1))"]),
    m("C05", "tables-first", /^C05: .* was refused after \d+ tables were made/, [CTOR,
        CTOR + "        this._sl = new Int32Array(ROWS);\n"]),
    m("C07", "minus-zero-stored", /^C07: .* has length -0/, ["this._length = length | 0;", "this._length = length;"]),
    m("C08", "reads-opt-retire", /^C08: the third argument was looked at/, [CTOR,
        "    constructor(length, maxBlocks, ...rest) {\n        if (rest[0]) void rest[0].retire;\n"]),
    m("C09", "rebuild-new-heads", /^C09: the constructor made 9 tables/, ["heads = p._heads, sl",
        "heads = p._heads = new Int32Array(ROWS * 32), sl"]),
    m("C09", "reset-makes-a-table", /^C09: reset made 1 tables/, [RESET,
        "reset() { this._sl = new Int32Array(ROWS); rebuild(this); }"]),
    m("C10", "ctor-calls-reset", /^C10: reset\(\) of the subclass ran \d+ times during construction/,
        ["\n        rebuild(this);\n", "\n        this.reset();\n"]),
    m("A01", "last-unit-lost", /^A01: \d+ units took \d+ blocks/, [ALLOC,
        ALLOC + "        if (this._freeUnits === 1 && this._length > 1) return NO_SPACE;\n"]),
    m("A02", "rounds-up-to-8", /^A02: alloc\(1\) from 2 took 2 units and left 0 /, [CARVE_ALL,
        "return this._carve(f, Math.min((size + 7) & ~7, this._size(f)));"]),
    m("A02", "keeps-one-unit-rest", /^A02: alloc\(1\) from 2 took 2 units and left 1 /,
        ["const rest = whole - size;", "const rest = whole - size > 1 ? whole - size : 0;"]),
    m("A02", "keeps-one-unit-rest-aligned", /^A02: allocAligned\(1, 1\) from 2 took 2 units and left 1 /,
        ["const rest = whole - gap - size;", "const rest = whole - gap - size > 1 ? whole - gap - size : 0;"]),
    m("A03", "top-row-classes-merged", /^A03: walk: a block of \d+ units is in the list of class/,
        ["return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);", "const k = (size >>> (f - 5)) ^ 32;\n" +
            "    return ((f - 4) << 5) | (f >= 20 && k > 0 && k < 31 ? k & 30 || 1 : k);"]),
    m("A03", "no-head-probe", /^A03: alloc of all \d+ units of an empty pool returned -1/,
        ["if (head !== 0 && this._size(head) >= size) return head;", "if (head !== 0 && size < 0) return head;"]),
    // _top() hides a wider search, so "one more" is put on the fit itself
    m("A03", "aligned-asks-one-more", /^A03: allocAligned\(\.\., 1\) of all 1 units of an empty pool returned -1/,
        ["if (this._size(f) - size < gap)", "if (this._size(f) - size <= gap)"]),
    m("A03", "aligned-exact-refused", /^A03: allocAligned\(\.\., 64\) of all 1 units of an empty pool returned -1/,
        ["if (this._size(f) - size < gap)", "if (this._size(f) - size < align - 1)"]),
    m("A04", "higher-rows-forgotten", /^A04: alloc\(1\) returned -1 beside one free block of 40 units/,
        ["if (rows === 0) return 0;", "return 0;"]),
    m("A04", "skips-next-class", /^A04: alloc\(1\) returned -1 beside one free block of 2 units/,
        ["let row = i >>> 5;", "let row = (i + 1) >>> 5;"], ["(-2 << i)", "(-2 << (i + 1))"]),
    m("A04", "row-skipped-for-large-sizes", /^A04: alloc\(512\) returned -1/,
        ["(-2 << row)", "(-2 << (row + (size >= 512 ? 1 : 0)))"]),
    m("A10", "fast-search-only", /^A10: alloc\(130\) returned -1/, [LATE, ""]),
    m("A10", "own-class-two-steps", /^A10: seed \d+ round \d+: alloc\(\d+\) answered -1/,
        [WALK, walk("for (let k = 0; n !== 0 && k < 2; k++)")]),
    m("A22", "walk-stops-after-8", /^A22: alloc\(\d+\) returned -1 with the only fit/,
        [WALK, walk("for (let k = 0; n !== 0 && k < 8; k++)")]),
    // the walk finds a freed block anywhere in its list; the order shows without it
    m("A17", "insert-behind-head", /^A17: alloc\(\d+\) right after a block of \d+ was freed returned -1/,
        HEAD_INSERT, [LATE, ""]),
    m("A15", "walk-into-class-below", /^A15: 3 blocks in the own class: the refusal read blocks of other classes/,
        [WALK, walk("while (n !== 0)", "        let low = this._heads[classOf(size) - 1];\n" +
            "        while (low !== 0) {\n            if (this._size(low) >= size) return low;\n" +
            "            low = fnext[low];\n        }\n")]),
    m("A15", "empty-class-reads-below", /^A15: 0 blocks in the own class: the refusal read blocks of other classes/,
        ["if (n !== 0) n = fnext[n];", "if (n !== 0) n = fnext[n];\n        else {\n" +
            "            const low = this._heads[classOf(size) - 1];\n" +
            "            if (low !== 0) void this._off[low];\n        }"]),
    m("A06", "alloc-no-type-test", /^A06: alloc\('8'\) .* returned/, [ALLOC_TEST,
        "if (!((size | 0) == size && size >= 1 && size <= MAX_LENGTH)) throwArg(this, \"alloc\", \"size\", size);"]),
    m("A06", "bad-size-counted", /^A06: alloc\(NaN\) .* changed _worn/, [ALLOC_TEST,
        "if (!isWhole(size, 1, MAX_LENGTH)) { this._worn++; throwArg(this, \"alloc\", \"size\", size); }"]),
    m("A09", "refusal-breaks-head", /^A09: .* changed _heads\[\d+\]/, [ALLOC_NONE,
        ALLOC_NONE.replace("return NO_SPACE;", "{ this._heads[classOf(size)] = 0; return NO_SPACE; }")]),
    m("A09", "room-reported-as-nodes", /^A09: .* returned -2, want -1/, [ALLOC_NONE,
        ALLOC_NONE.replace("NO_SPACE", "NO_BLOCKS")]),
    m("A12", "place-by-chance", /^A12: seed \d+: the same calls gave another place/, [CARVE_ALL,
        "return this._carveAligned(f, Math.random() < 0.5 ? this._size(f) - size : 0, size);"]),
    m("A20", "or0-before-alloc-test", /^A20: alloc\(4294967312\) returned/, [ALLOC, ALLOC + "        size |= 0;\n"]),
    m("A20", "or0-before-length-test", /^A20: new\(NaN, 8\) returned/, [CTOR, CTOR + "        length |= 0;\n"]),
    m("A20", "or0-before-maxblocks-test", /^A20: new\(64, 4294967312\) returned/,
        [CTOR, CTOR + "        maxBlocks |= 0;\n"]),
    m("A20", "or0-before-aligned-test", /^A20: allocAligned\(4, 4294967312\) returned/,
        ["    allocAligned(size, align) {\n", "    allocAligned(size, align) {\n        align |= 0;\n"]),
    m("A20", "or0-before-grow-test", /^A20: grow\(4294967312\) at length 8 returned/,
        ["    grow(newLength) {\n", "    grow(newLength) {\n        newLength |= 0;\n"]),

    ...["_carve", "_carveAligned"].map((way) => m("H01", "handle-above-30-bits-in" + way, say("H01",
        "handle \\d+ " + (way === "_carve" ? "with" : "of allocAligned") + ".*want a whole number"),
    within(way, "const handle = ~tag[x];", "const handle = x === 3 ? ~tag[x] + 1073741824 : ~tag[x];"))),
    m("H02", "freed-still-valid", say("H02", ".*with a freed handle"),
        [HIT, "if (this._tag[n] === handle || this._tag[n] === ~(handle + this._mask + 1)) return n;"]),
    m("H02", "free-returns-the-node", say("H02", "free returned"),
        ["free(handle) { this._release(this._node(\"free\", handle)); }",
            "free(handle) { const x = this._node(\"free\", handle); this._release(x); return x; }"]),
    m("H08", "generation-not-bumped", say("H08", ".*handle"), [ENDED, "~ended"]),
    m("H08", "index-only-check", say("H08", ".*handle"), [HIT, "if (this._tag[n] >= 0) return n;"]),
    m("H08", "sizeof-trusts-index", say("H08", "sizeOf with"),
        ["this._size(this._node(\"sizeOf\", handle))", "this._size(handle & this._mask)"]),
    m("H08", "offsetof-trusts-index", say("H08", "offsetOf with"),
        ["this._off[this._node(\"offsetOf\", handle)]", "this._off[handle & this._mask]"]),
    m("H03", "reset-keeps-live", say("H03", ".*before reset"), [RESET_END, ""]),
    m("H03", "reset-leaves-last-heads", say("H03", "walk: "),
        ["i < ROWS * 32; i++) heads[i] = 0;", "i < ROWS * 32 - 32; i++) heads[i] = 0;"]),
    m("H03", "reset-returns-this", say("H03", "reset returned"), [RESET, "reset() { rebuild(this); return this; }"]),
    m("H07", "reset-revives", say("H07", ".*before reset"),
        [RESET_END, "if (t !== DEAD) tag[i] = t = ~((1 << p._ib) | i);"]),
    m("H07", "reset-keeps-generations", say("H07", ".*before reset"), [RESET_END, "if (t > 0) tag[i] = t = ~t;"]),
    m("H04", "zero-is-a-handle", say("H04", ".*with -?0"), [GATE, GATE.replace("handle > 0)", "handle >= 0)")]),
    m("H04", "no-type-test-on-handle", say("H04", ".*(valueOf|BigInt)"), [GATE, "if (handle > 0) {"]),
    m("H04", "compares-as-int32", say("H04", ".*returned"),
        [HIT, "if (this._tag[n] === (handle | 0)) return n;"]),
    m("H09", "islive-index-only", say("H09", "isLive\\(.*is true, want false"),
        ["this._tag[handle & this._mask] === handle;", "this._tag[handle & this._mask] > 0;"]),
    m("H05", "retires-one-early", say("H05", ".*gave \\d+ handles"),
        [LAST, LAST.replace("- this._mask", "- 2 * this._mask - 1")]),
    m("H05", "never-retires", say("H05", ".*(given out twice|never|accepted again)"), WRAPS),
    m("H05", "worn-node-carries-a-block", say("H05", "alloc\\(8\\) returned 0"),
        ["if (rest !== 0 || tag[f] === DEAD) {", "if (rest !== 0) {"]),
    m("H05", "worn-node-carries-an-aligned-block", say("H05", "allocAligned\\(8, 1\\) returned 0"),
        ["if (gap !== 0 || rest !== 0 || tag[f] === DEAD) {", "if (gap !== 0 || rest !== 0) {"]),
    // alloc alone can take a range behind the head of a list; allocAligned takes only the head
    m("H05", "worn-node-behind-the-head-carries-a-block", say("H05", "alloc\\(65\\) returned 0"),
        within("_carve", "if (rest !== 0 || tag[f] === DEAD) {",
            "if (rest !== 0 || tag[f] === DEAD && fprev[f] === 0) {")),
    m("H05", "reset-retires-one-early", /^H05: pairs of alloc\(1\) and reset\(\) gave 18/,
        [RESET_END, RESET_END.replace("- mask", "- 2 * mask - 1")]),
    m("H05", "reset-retires-one-late", /^H05: pairs of alloc\(1\) and reset\(\) gave 24/,
        [RESET_END, RESET_END.replace("- mask", "+ 1")]),
    m("H11", "wraps-by-default", say("H11", "the first freed handle is live again"), WRAPS),
    m("H13", "reset-revives-worn-out", say("H13", "after reset\\(\\) a worn-out pool returned"),
        ["if (t === DEAD) worn++;\n        else if (i > any)",
            "if (t === DEAD) tag[i] = ~((1 << p._ib) | i);\n        if (i > any)"]),
    m("H14", "dead-handle-plain-error", say("H14", ".*want a RangeError"),
        ["throw new RangeError(\"[lite-tlsf] \" + op + \": not a live handle: \"",
            "throw new Error(\"[lite-tlsf] \" + op + \": not a live handle: \""]),
    m("H14", "freed-handle-plain-error", say("H14", ".*with a freed handle .*want a RangeError"),
        [HIT, HIT + "\n            throw new Error(op + \": not a live handle\");"]),
    m("H14", "dead-handle-counted", say("H14", ".*changed _dead"),
        [HIT, HIT + "\n            this._dead = (this._dead | 0) + 1;"]),
    m("H15", "handle-not-zero", say("H15", "(isLive\\(-1\\)|.*with -1)"),
        [GATE, GATE.replace("handle > 0)", "handle !== 0)")],
        ["handle > 0 && this._tag", "handle !== 0 && this._tag"]),
    m("H16", "start-generation-per-instance", say("H16", "first handles"),
        ["const tag = this._tag, first = 1 << ib;", "const tag = this._tag, first = " +
            "(globalThis.tlsfFirst = (globalThis.tlsfFirst | 0) + 1) << ib;"]),
    m("H17", "dead-mark-32-bits", say("H17", "_tag\\[\\d+\\] is -2147483648"),
        ["const DEAD = -1;", "const DEAD = -2147483648;"]),

    m("S01", "free-units-drift", say("S01", "seed \\d+ step \\d+ after free"),
        ["this._freeUnits + (off[nx] - off[x]);", "this._freeUnits + (off[nx] - off[x]) + " +
            "(off[nx] - off[x] > 90 ? 1 : 0);"]),
    m("S03", "field-without-underscore", say("S03", "own field 'extra'"),
        ["this._ib = ib;", "this._ib = ib;\n        this.extra = 0;"]),
    m("S03", "getter-with-setter", say("S03", "getter length has a setter"),
        ["get length() {", "set length(v) { this._length = v; }\n    get length() {"]),

    m("E01", "stale-calls-string", say("E01", "(free|offsetOf|sizeOf) with .*ran caller code"),
        ["\": not a live handle: \" + shown(v)", "\": not a live handle: \" + String(v)"]),
    m("E01", "range-calls-string", say("E01", ".*ran caller code"),
        ["\", got \" + shown(v)", "\", got \" + String(v)"]),
    m("E02", "reset-writes-first", say("E02", "reset .*wrote _mask"),
        ["    const off = p._off,", "    p._mask = 0;\n    const off = p._off,"]),
    m("E02", "alloc-counts-first", say("E02", "alloc .*wrote _calls"),
        [LIMIT_ALLOC, "this._calls = (this._calls | 0) + 1;\n        " + LIMIT_ALLOC]),
    m("E05", "message-without-the-method", say("E05", ".*does not name the method"),
        ["\"[lite-tlsf] \" + op + \": \" + what", "\"[lite-tlsf] \" + what"]),
    m("E05", "message-without-the-value", say("E05", ".*does not (show the value|name the type)"),
        ["\", got \" + shown(v)", "\"\""]),
    m("E05", "wrong-limit-of-maxBlocks", say("E05", "constructor with bad maxBlocks .* names the limit 524288"),
        ["? MAX_BLOCKS : MAX_LENGTH;", "? MAX_BLOCKS + 1 : MAX_LENGTH;"]),
    m("E06", "carve-writes-table-first", say("E06", "alloc with.*changed _tag"),
        within("_carve", FIRST_STORES, "        tag[x] = handle;\n" + FIRST_STORES)),
    m("E06", "carveAligned-writes-table-first", say("E06", "allocAligned with.*changed _tag"),
        within("_carveAligned", FIRST_STORES, "        tag[x] = handle;\n" + FIRST_STORES)),
    m("E06", "release-writes-table-first", say("E06", "free.*changed _tag"),
        [FIRST_STORES + "        this._worn", "        tag[x] = ended;\n" + FIRST_STORES + "        this._worn"]),
    m("E06", "grow-writes-table-first", say("E06", "grow.*changed _off"),
        ["        this._length = end;\n", "        off[0] = end;\n        this._length = end;\n"]),
    m("E06", "reset-writes-table-first", say("E06", "reset.*changed _off"),
        ["    p._mask = 0;\n", "    off[0] = length + 1;\n    p._mask = 0;\n"]),
];
