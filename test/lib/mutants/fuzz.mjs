// Mutants of the build for the rows of test/fuzz.test.mjs. An entry is described in ../mutants.mjs.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { within } from "../make.mjs";

const LATE = ["            if (size <= this._freeUnits) f = this._late(size);\n", ""];
const LIMIT_ALLOC = 'if (this._liveBlocks >= this._maxBlocks) return this._refuse("alloc");';
const GROW_TEST = "if (this._mask === 0 || !isWhole(newLength, length, MAX_LENGTH)) ";
const NODE = "if (this._tag[n] === handle) return n;";
/** The new head is not linked back from the old one, but only if the list held three or more. */
const f13 = (x, way) => {
    const from = "if (h !== 0) fprev[h] = " + x + ";";
    const to = "if (h !== 0 && (fnext[h] === 0 || fnext[fnext[h]] === 0)) fprev[h] = " + x + ";";
    return [way === undefined ? [from, to] : within(way, from, to)];
};
/** One more edit in a method that within() has changed already. */
const also = ([text, now], from, to) => now.split(from).length === 2 ? [text, now.replace(from, () => to)] :
    ["not once: " + from, to];
const NX_LEAVES = "const a = fnext[nx], b = fprev[nx];\n            if (a !== 0) fprev[a] = b;";

const E = {
    "insert-rounds-up": [["const ti = classOf(off[right] - start);",
        "const total = off[right] - start, ti = classOf(total + (total >>> 5));"]],
    "head-not-checked": [["if (head !== 0 && this._size(head) >= size) return head;", "if (head !== 0) return head;"]],
    "class-one-off": [["if (size < 32) return size;", "if (size < 32) return size > 1 ? size - 1 : 1;"]],
    "no-next-merge": [["nfree = tag[nx] < 0;", "nfree = false;"]],
    "sentinel-looks-free": [["const pfree = tag[pv] < 0,", "const pfree = tag[pv] <= 0,"]],
    "split-back-link-lost": [["            prev[f] = x;\n", ""]],
    "split-back-link-lost-aligned": [within("_carveAligned", "        prev[right] = x;\n",
        "        if (rest === 0) prev[right] = x;\n")],
    "back-link-lost-aligned": [within("_carveAligned", "        prev[right] = x;\n",
        "        if (rest !== 0) prev[right] = x;\n")],
    "own-class-not-walked": [LATE],
    "align-as-power-of-two": [["const over = this._off[f] % align;", "const over = this._off[f] & (align - 1);"]],
    "gap-ignored": [["off[x] = start + gap;", "off[x] = start;"]],
    "rounds-up-to-8": [["        let f = this._find(size);\n",
        "        size = (size + 7) & -8;\n        let f = this._find(size);\n"]],
    "higher-rows-forgotten": [["if (rows === 0) return 0;", "return 0;"]],
    "generation-not-bumped": [["~(ended + this._mask + 1)", "~ended"]],
    "index-only-check": [[NODE, "if (this._tag[n] >= 0) return n;"]],
    "limit-one-too-many": [[LIMIT_ALLOC, LIMIT_ALLOC.replace(">=", ">")]],
    "size-from-own-node": [['return this._size(this._node("sizeOf", handle));',
        'const x = this._node("sizeOf", handle); return this._size(x) - (this._next[x] === 0 ? 1 : 0);']],
    "grow-keeps-list": [["if (wide) { // n leaves its list", "if (wide && this._ib < 0) {"],
        ["} else { // n goes behind the last block", "} else if (!wide) {"]],
    "grow-always-new-node": [["const wide = this._tag[last] < 0;", "const wide = false;"]],
    "grow-forgets-length": [["        this._length = end;\n", ""]],
    "grow-off-by-one": [["off[n] = length;", "off[n] = length - 1;"]],
    "grow-node-not-taken": [["const spare = wide ? this._spare : fnext[n];", "const spare = this._spare;"]],
    "grow-resets": [["        this._fl = fl | (1 << (ti >>> 5));\n    }",
        "        this._fl = fl | (1 << (ti >>> 5));\n        rebuild(this);\n    }"]],
    "grow-end-link-lost": [["            prev[0] = n;\n", ""]],
    "grow-refusal-changes-length": [[GROW_TEST,
        GROW_TEST + "if (newLength < length && ((this._length = newLength), true)) "]],
    "end-not-moved": [["        off[0] = end;\n", ""]],
    "f06-grow-lists-only-the-new-part": [["const ti = classOf(end - start);", "const ti = classOf(end - length);"]],
    "f08-exact-aligned-fit-refused": [["if (this._size(f) - size < gap)", "if (this._size(f) - size <= gap)"]],
    "f10-free-loses-a-node": [["if (pfree && tag[nx] !== DEAD) {", "if (false) {"]],
    "f13-in-free": f13("m"),
    "f13-in-grow": f13("n"),
    "f13-behind-the-block": f13("f", "_carve"),
    "f13-behind-the-aligned-block": f13("f", "_carveAligned"),
    "f13-in-the-gap": f13("g"),
    "late-looks-at-two-only": [["while (n !== 0 && this._size(n) < size) n = fnext[n];",
        "if (n !== 0 && this._size(n) < size) n = 0;"]],
    "rest-fprev-not-cleared": [within("_carve", "            fprev[f] = 0;\n", "")],
    "highest-row-first": [["Math.clz32(rows & -rows)", "Math.clz32(rows)"]],
    "highest-list-first": [["Math.clz32(bits & -bits)", "Math.clz32(bits)"]],
    "taken-back-link-lost": [within("_carve", "if (a !== 0) fprev[a] = b;", "")],
    "taken-back-link-lost-aligned": [within("_carveAligned", "if (a !== 0) fprev[a] = b;", "")],
    "rest-old-head-link-lost": [within("_carve", "if (h !== 0) fprev[h] = f;",
        "if (h !== 0 && h !== a) fprev[h] = f;")],
    "rest-old-head-link-lost-aligned": [within("_carveAligned", "if (h !== 0) fprev[h] = f;",
        "if (h !== 0 && h !== a) fprev[h] = f;")],
    "taken-back-link-too-late": [also(within("_carve", "if (a !== 0) fprev[a] = b;", ""),
        "        this._fl = fl;\n", "        if (a !== 0) fprev[a] = b;\n        this._fl = fl;\n")],
    "taken-link-lost": [within("_carve", "fnext[b] = a;", "void a;")],
    "merged-back-link-lost": [[NX_LEAVES, NX_LEAVES.replace("if (a !== 0) fprev[a] = b;", "")]],
};
const all = (row, names, rx) => names.map((name) => ({ row, name, edits: E[name], rx }));
const one = (row, name, rx, more) => ({ row, name, edits: E[name], rx, ...more });

export default [
    ...all("F01", ["insert-rounds-up", "head-not-checked", "class-one-off", "no-next-merge", "sentinel-looks-free",
        "split-back-link-lost"], /^F01: TLSF_SEED=\d+, case \d+, .*step \d+: /),
    one("F01", "own-class-not-walked", /^F01: .*alloc\(\d+\) refused with -1, \d+ units in one range/),
    one("F01", "late-looks-at-two-only", /^F01: .*alloc\(\d+\) refused with -1, \d+ units in one range/),
    one("F01", "rest-fprev-not-cleared", /^F01: .*walk: free list back link wrong/),
    ...all("F02", ["no-next-merge", "head-not-checked"], /^F02: TLSF_SEED=\d+, step \d+: /),
    ...all("F03", ["class-one-off", "head-not-checked", "higher-rows-forgotten", "no-next-merge",
        "sentinel-looks-free", "back-link-lost-aligned", "split-back-link-lost-aligned"],
        /^F03: TLSF_SEED=\d+, case seed .* round \d+: /),
    one("F03", "align-as-power-of-two", /^F03: .*allocAligned\(.*\) gave offset \d+$/),
    one("F03", "gap-ignored", /^F03: .*(gave offset|gave \d+ units|walk: )/),
    one("F03", "rounds-up-to-8", /^F03: .*alloc\(\d+\)( gave \d+ units|: -1 with a free range of )/),
    one("F03", "generation-not-bumped", /^F03: .*(isLive of a stale handle|of a stale handle returned)/),
    one("F03", "index-only-check", /^F03: .*(free|sizeOf|offsetOf) of a stale handle returned/),
    one("F03", "limit-one-too-many", /^F03: .*alloc\(\d+\) returned \d+ with (\d+) of \1 blocks/),
    one("F03", "size-from-own-node", /^F03: .*(gave \d+ units|is now at)/),
    one("F03", "f13-in-the-gap", /^F03: .*walk: free list back link wrong/),
    // only the limit is tested, so there is no node budget to leave unchecked: the node that is not taken stands for it
    ...all("F04", ["grow-keeps-list", "grow-always-new-node", "grow-forgets-length", "grow-off-by-one",
        "grow-node-not-taken", "grow-end-link-lost", "end-not-moved", "f06-grow-lists-only-the-new-part"],
        /^F04: TLSF_SEED=\d+, case seed .* round \d+: /),
    one("F04", "grow-resets", /^F04: .*(grow: offsetOf threw|is now at|walk: |counters: )/),
    one("F04", "grow-refusal-changes-length", /^F04: .*a refused grow changed _length/),
    one("F06", "f13-in-free", /^F06: place \d taken by \w+, four in the list: read backwards/),
    one("F06", "taken-back-link-lost", /^F06: place \d taken by alloc, after it: read backwards/),
    // allocAligned takes only the head of a list, so nothing in front of it can lose its link
    one("F06", "taken-back-link-lost-aligned", /^F06: place 0 taken by allocAligned, after it: read backwards/),
    ...all("F06", ["rest-old-head-link-lost", "rest-old-head-link-lost-aligned", "taken-back-link-too-late"],
        /^F06: walk: free list back link wrong/),
    one("F06", "taken-link-lost", /^F06: place \d taken by alloc, after it: the list is/),
    one("F06", "merged-back-link-lost", /^F06: place \d taken by free, after it: read backwards/),
    ...all("F07", ["highest-row-first", "highest-list-first"], /^F07: TLSF_SEED=\d+, case \d+, step \d+, alloc/),
    ...all("X01", ["f06-grow-lists-only-the-new-part", "f08-exact-aligned-fit-refused", "f10-free-loses-a-node",
        "f13-in-free", "f13-in-grow", "f13-behind-the-aligned-block", "limit-one-too-many"],
        /^X01: after new RangeAllocator\(\d, \d\).*: /),
    // the fourth range of a list as the rest behind a block of alloc needs 9 units: alloc(2) out of 3, beside three
    // free single units (alloc(1) would take one of those)
    one("X01", "f13-behind-the-block", /^X01: after new RangeAllocator\(\d, \d\).*: /,
        { cmd: ["scripts/closure.mjs", "9"] }),
    // the fourth range of a list as the gap of an aligned block needs 8 units: only the longer search sees it
    one("X01", "f13-in-the-gap", /^X01: after new RangeAllocator\(\d, \d\).*: /, { cmd: ["scripts/closure.mjs", "8"] }),
];
