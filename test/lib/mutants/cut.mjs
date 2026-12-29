// Mutants of the bytecode rows and of the rows of cut calls (O01 O04 I01 I02 I04 I05 I06), for test/teeth.test.mjs.
// An entry: { row, name, edits: [[old text, new text], ...], rx }. Every old text occurs exactly once in Tlsf.js, and
// the row's own test must fail on the mutant with a message that fits rx. Unsafe.mjs, which no edit can make, and the
// other built-in controls of these rows are in test/lib/code-controls.mjs.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { BULKY_CALL } from "../code-controls.mjs";
import { within } from "../make.mjs";

const after = (line, more) => [line, line + more + "\n"];
const OWN = "        const i = classOf(size);\n";
const FREE = "    free(handle) { this._release(this._node(\"free\", handle)); }\n";
const free = (body) => [FREE, "    free(handle) {\n        const x = this._node(\"free\", handle);\n" + body +
    "    }\n"];
const WALK = "        while (n !== 0 && this._size(n) < size) n = fnext[n];\n";
const WORN = "        this._worn = 0;\n", GROWN = "        this._length = end;\n";
// the first store of _release and of both carve methods is the same line
const HEAD = "        this._liveBlocks = live;\n", TAIL = "        this._freeBlocks = blocks;\n" +
    "        this._freeUnits = units;\n";
const released = (more) => [HEAD + TAIL + "        this._worn = worn;\n",
    HEAD + more + "\n" + TAIL + "        this._worn = worn;\n"];
const carved = (more) => within("_carve", HEAD, HEAD + more + "\n");
const carvedAligned = (more) => within("_carveAligned", HEAD, HEAD + more + "\n");
const MASK = "    const mask = (1 << p._ib) - 1;\n", MARK = "    if (p._mask === 0) throwTorn(op);\n";
const COUNT = "    let worn = 0, spare = 0;\n";

export default [
    { row: "O01", name: "loop-in-find", rx: /^O01: 1 findings.* _find \[loop\]/,
        edits: [[OWN, "        let i = classOf(size);\n        while (i > 9999) i--;\n"]] },
    { row: "O01", name: "late-renamed", rx: /^O01: \d findings.*_late \[loop-count\] the module has no such function/,
        edits: [["    _late(size) {", "    _stroll(size) {"], ["this._late(size)", "this._stroll(size)"]] },
    { row: "O01", name: "late-without-loop", rx: /^O01: 1 findings.*_late \[loop-count\] 0 JumpLoop/,
        edits: [[WALK, WALK.replace("while", "if")]] },
    { row: "O01", name: "second-loop-in-late", rx: /^O01: 1 findings.*_late \[loop-count\] 2 JumpLoop/,
        edits: [["        if (n !== 0) n = fnext[n];\n", "        if (n !== 0) n = fnext[n];\n" +
            "        for (let i = 0; i < 2; i++) if (this._heads[i] === -5) return 0;\n"]] },
    { row: "O01", name: "two-loops-in-rebuild", rx: /^O01: 1 findings.*rebuild \[loop-count\] 2 JumpLoop.*want 3/,
        edits: [["i++) heads[i] = 0;\n    for (let i = 0; i < ROWS; i++) sl[i] = 0;\n",
            "i++) heads[i] = sl[i >>> 5] = 0;\n"]] },
    { row: "O01", name: "loop-in-cold-thrower", rx: /^O01: 1 findings.*throwArg \[loop\]/,
        edits: [["    const lo = what ===", "    for (let i = 0; i < 2; i++) op += \"\";\n    const lo = what ==="]] },
    { row: "O01", name: "free-calls-reset",
        rx: /^O01: 1 findings.*free \[hot-calls-loop\] calls the RESET function reset/,
        edits: [free("        if (this._liveBlocks === 1) return this.reset();\n        this._release(x);\n")] },
    { row: "O01", name: "allocAligned-walks",
        rx: /^O01: 1 findings.*allocAligned \[hot-calls-loop\] calls the WALK function _late/,
        edits: [["            f = this._top();\n",
            "            f = this._late(size);\n            if (f === 0) f = this._top();\n"]] },
    { row: "O01", name: "scan-by-a-computed-method", rx: /^O01: 1 findings.*isLive \[unresolved-call\]/,
        edits: [["this._tag[handle & this._mask] === handle;",
            "this._tag[\"incl\" + (handle > 0 ? \"udes\" : \"\")](handle);"]] },
    { row: "O01", name: "spread", rx: /^O01: \d findings.*_top \[iterates\]/,
        edits: [["        if (fl === 0) return 0;\n",
            "        if (Math.clz32(...this._sl) < 0) return 0;\n        if (fl === 0) return 0;\n"]] },
    { row: "O01", name: "recursion", rx: /^O01: 1 findings.*_find \[loop\] calls itself/,
        edits: [[OWN, "        if (size > 1 << 28) return this._find(size - 1);\n" + OWN]] },
    { row: "O01", name: "walk-by-recursion-in-top", rx: /^O01: 1 findings.*_top \[loop\] calls itself/,
        edits: [["    _top() {\n", "    _top(n = 0) {\n" +
            "        if (n !== 0) return this._fnext[n] === 0 ? n : this._top(this._fnext[n]);\n"]] },
    { row: "O01", name: "recursion-through-another",
        rx: /^O01: 2 findings.*shown \[loop\] calls itself.*throwHandle \[loop\] calls itself/,
        edits: [[": \"a value of type \" + typeof v;",
            ": v === true ? throwHandle(v, \"\", v) : \"a value of type \" + typeof v;"]] },

    { row: "O04", name: "loop-in-unlisted-helper", rx: /^O04: 1 findings.*_spin \[not-in-table\]/,
        edits: [["    _find(size) {\n", "    _spin(v) { while (v > 9999) v--; return v; }\n    _find(size) {\n" +
            "        size = this._spin(size);\n"]] },
    { row: "O04", name: "getter-read", rx: /^O04: 1 findings.*alloc \[getter-read\] reads the getter freeUnits/,
        edits: [["size <= this._freeUnits", "size <= this.freeUnits"]] },
    { row: "O04", name: "getter-read-in-rebuild", rx: /^O04: 1 findings.*rebuild \[getter-read\]/,
        edits: [["    const length = p._length;", "    const length = p.length;"]] },
    { row: "O04", name: "unknown-property", rx: /^O04: 1 findings.*RangeAllocator \[unknown-property\] stores worn/,
        edits: [after(WORN, "        this.worn = 0;")] },
    { row: "O04", name: "two-underscores",
        rx: /^O04: 1 findings.*_release \[unknown-property\] loads __lookupGetter__/,
        edits: [released("        if (this.__lookupGetter__ === live) return;")] },
    { row: "O04", name: "field-over-a-method", rx: /^O04: 1 findings.*RangeAllocator \[unknown-property\] stores _late/,
        edits: [after(WORN, "        this._late = this._find;")] },
    { row: "O04", name: "computed-property", rx: /^O04: 1 findings.*free \[computed-property\]/,
        edits: [free("        const m = \"_release\";\n        this[m](x);\n")] },
    { row: "O04", name: "computed-on-a-field-that-holds-this",
        rx: /^O04: 1 findings.*_release \[computed-property\].*no table/,
        edits: [after(WORN, "        this._me = this;"),
            released("        const o = this._me, k = \"usedUnits\"; if (o[k] < 0) return;")] },
    { row: "O04", name: "constant-read-after-the-first-store", // tag[nx] !== DEAD is allowed in _release, not here
        rx: /^O04: 1 findings.*_carve \[hole-after-store\] ThrowReferenceErrorIfHole DEAD/,
        edits: [carved("        if (live === DEAD) return 0;")] },
    { row: "O04", name: "constant-read-after-the-first-store-aligned",
        rx: /^O04: 1 findings.*_carveAligned \[hole-after-store\] ThrowReferenceErrorIfHole DEAD/,
        edits: [carvedAligned("        if (live === DEAD) return 0;")] },

    { row: "I02", name: "helper-call-after-first-store",
        rx: /^I02: 1 findings.*_release \[call-after-store\] calls classOf/,
        edits: [released("        classOf(live);")] },
    { row: "I02", name: "helper-call-after-first-store-of-alloc",
        rx: /^I02: 1 findings.*_carve \[call-after-store\] calls classOf/, edits: [carved("        classOf(live);")] },
    { row: "I02", name: "helper-call-after-first-store-of-allocAligned",
        rx: /^I02: 1 findings.*_carveAligned \[call-after-store\] calls classOf/,
        edits: [carvedAligned("        classOf(live);")] },
    { row: "I02", name: "loop-after-first-store", rx: /^I02: 1 findings.*grow \[loop-after-store\]/,
        edits: [after(GROWN, "        for (let i = 0; i < 2; i++) off[0] = end;")] },
    { row: "I02", name: "length-of-a-table-after-first-store", rx: /^I02: 1 findings.*grow \[length-after-store\]/,
        edits: [after(GROWN, "        if (off.length < 0) return;")] },
    { row: "I02", name: "call-after-a-callee-that-stores", rx: /^I02: 1 findings.*free \[call-after-store\] calls _top/,
        edits: [free("        this._release(x);\n        this._top();\n")] },
    // the instance looks healthy when the stack ends in that call, but its last numbers are missing
    { row: "I02", name: "usable-before-the-last-call", rx: /^I02: \d findings.*rebuild \[mark-order\] a call behind/,
        edits: [["    p._fl = any << (li >>> 5);\n", "    p._mask = mask;\n    " + BULKY_CALL +
            "\n    p._fl = any << (li >>> 5);\n"]] },

    { row: "I01", name: "call-between-two-stores-of-free", rx: /^I01: cut calls, interp: .*free-both damaged/,
        edits: [after("        tag[x] = ended;\n", BULKY_CALL)] },
    { row: "I01", name: "call-between-two-stores-of-alloc", rx: /^I01: cut calls, interp: .*alloc-split damaged/,
        edits: [after("            off[f] = start + size;\n", BULKY_CALL)] },
    { row: "I01", name: "call-between-two-stores-of-allocAligned",
        rx: /^I01: cut calls, interp: .*aligned-gap-rest damaged/,
        edits: [after("        off[x] = start + gap;\n", BULKY_CALL)] },
    { row: "I04", name: "call-after-first-store-of-free", rx: /^I04: cut calls, interp: free-none changed/,
        edits: [released(BULKY_CALL)] },
    { row: "I04", name: "call-after-first-store-of-alloc", rx: /^I04: cut calls, interp: alloc-tail changed/,
        edits: [carved(BULKY_CALL)] },
    { row: "I04", name: "call-after-first-store-of-allocAligned",
        rx: /^I04: cut calls, interp: aligned-gap-rest changed/, edits: [carvedAligned(BULKY_CALL)] },
    { row: "I04", name: "call-after-first-store-of-grow",
        rx: /^I04: cut calls, interp: grow-last-free changed, grow-last-live changed/,
        edits: [after(GROWN, BULKY_CALL)] },
    { row: "I04", name: "free-threw-after-effect",
        rx: /^I04: cut calls, interp: free-none changed, free-next changed, free-prev changed, free-both changed/,
        edits: [free("        this._release(x);\n" + BULKY_CALL + "\n")] },
    { row: "I04", name: "alloc-threw-after-effect", rx: /^I04: cut calls, interp: alloc-tail changed/,
        edits: [["        return this._carve(f, size);\n",
            "        const h = this._carve(f, size);\n" + BULKY_CALL + "\n        return h;\n"]] },
    { row: "I04", name: "allocAligned-threw-after-effect", rx: /^I04: cut calls, interp: aligned-gap-rest changed/,
        edits: [["        return this._carveAligned(f, gap, size);\n",
            "        const h = this._carveAligned(f, gap, size);\n" + BULKY_CALL + "\n        return h;\n"]] },

    { row: "I05", name: "usable-before-the-last-write",
        rx: /^I05: reset\(\) cut after the first handle ended left _mask \d+, want 0/,
        edits: [[COUNT, "    p._mask = mask;\n" + COUNT]] },
    { row: "I05", name: "never-marked", rx: /^I05: reset\(\) cut at store 1 of _heads left _mask/,
        edits: [["    p._mask = 0;\n", ""]] },
    // the planted cuts use a small instance, so only the lane of real overflows sees this one
    { row: "I05", name: "large-ones-never-marked", rx: /^I05: \d+ rounds: a cut reset\(\) left _mask \d+, want 0/,
        edits: [["    p._mask = 0;\n", "    if (nodes < 4096) p._mask = 0;\n"]] },
    { row: "I05", name: "argument-before-the-mark", rx: /^I05: \w+\(.*threw RangeError/,
        edits: [[MARK + "    const lo", "    const lo"]] },
    { row: "I05", name: "dead-handle-before-the-mark", rx: /^I05: \w+\(.*threw RangeError/,
        edits: [[MARK + "    throw new RangeError(", "    throw new RangeError("]] },
    { row: "I05", name: "limit-before-the-mark", rx: /^I05: alloc\(1\) after a cut reset\(\) returned -2/,
        edits: [["        if (this._mask === 0) throwTorn(op);\n", ""]] },
    { row: "I05", name: "grow-without-its-own-test", rx: /^I05: grow\(4096\) after a cut reset\(\) returned undefined/,
        edits: [["if (this._mask === 0 || !isWhole(newLength", "if (!isWhole(newLength"]] },
    { row: "I05", name: "text-does-not-name-reset", rx: /^I05: .*does not name reset\(\)/,
        edits: [[": an earlier reset() was cut short; call reset() again first", ": an earlier call was cut short"]] },
    { row: "I05", name: "isLive-throws", rx: /^I05: isLive\(.*want false/,
        edits: [["        return typeof handle === \"number\" && handle", "        if (this._mask === 0) " +
            "throwTorn(\"isLive\");\n        return typeof handle === \"number\" && handle"]] },
    { row: "I05", name: "getter-throws", rx: /^I05: liveBlocks after a cut/,
        edits: [["get liveBlocks() { return",
            "get liveBlocks() { if (this._mask === 0) throwTorn(\"liveBlocks\"); return"]] },
    { row: "I05", name: "second-reset-refused", rx: /^I05: the next reset\(\) threw/,
        edits: [["    reset() { rebuild", "    reset() { if (this._mask === 0) throwTorn(\"reset\"); rebuild"]] },

    { row: "I06", name: "reads-maxBlocks-back", rx: /^I06: maxBlocks is -?\d+ after the next reset\(\), want 5/,
        edits: [[MASK, MASK + "    const limit = p._maxBlocks + ((p._worn + 1) >> 1);\n"],
            ["    p._maxBlocks = (nodes >> 1) - 1 - ", "    p._maxBlocks = limit - "],
            ["        this._maxBlocks = 0;\n", "        this._maxBlocks = maxBlocks;\n"]] },
    { row: "I06", name: "reads-mask-back", rx: /^I06: the next reset\(\) left _mask 0/,
        edits: [[MASK, "    const mask = p._mask;\n"],
            ["        this._mask = 0;\n", "        this._mask = (1 << ib) - 1;\n"]] },
    { row: "I06", name: "adds-what-it-ended", rx: /^I06: maxBlocks is 6 after the next reset\(\), want 5/,
        edits: [[COUNT, "    let worn = p._worn, spare = 0;\n"], ["        let t = tag[i];\n",
            "        let t = tag[i];\n        const live = t > 0;\n"],
        ["        if (t === DEAD) worn++;\n        else if (i > any) {",
            "        if (t === DEAD) { if (live) worn++; } else if (i > any) {"]] },
];
