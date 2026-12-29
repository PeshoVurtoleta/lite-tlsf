// Mutants of the build for the rows of test/aligned.test.mjs and test/grow.test.mjs. An entry is described in
// ../mutants.mjs. MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
const m = (row, name, rx, ...edits) => ({ row, name, edits, rx });
const SIZE_TEST = '        if (!isWhole(size, 1, MAX_LENGTH)) throwArg(this, "allocAligned", "size", size);\n';
const ALIGN_TEST = '        if (!isWhole(align, 1, MAX_LENGTH)) throwArg(this, "allocAligned", "align", align);\n';
const GROW_TEST = "if (this._mask === 0 || !isWhole(newLength, length, MAX_LENGTH)) " +
    'throwArg(this, "grow", "newLength", newLength);';
const OLD_LENGTH = "        const length = this._length;\n";
const GAP = "const gap = over === 0 ? 0 : align - over;";
const FITS = "if (this._size(f) - size < gap) return NO_SPACE;";
const NO_TOP = ["            f = this._top();\n", ""];
const NO_LATE = ["            if (size <= this._freeUnits) f = this._late(size);\n", ""];
// a new or widened range goes behind the head of its list
const BEHIND = ["        const h = fnext[n] = heads[ti];\n        fprev[n] = 0;\n" +
    "        if (h !== 0) fprev[h] = n;\n        heads[ti] = n;\n",
    "        const h = heads[ti];\n        if (h !== 0) {\n            const second = fnext[h];\n" +
    "            fprev[n] = h;\n            fnext[n] = second;\n            if (second !== 0) fprev[second] = n;\n" +
    "            fnext[h] = n;\n        } else {\n            fprev[n] = 0;\n            fnext[n] = 0;\n" +
    "            heads[ti] = n;\n        }\n"];

export default [
    m("A05", "aligned-asks-four-times", /^A05: -1 for size/,
        ["this._find(size + (align - 1))", "this._find(size + 4 * align)"], NO_TOP),
    m("A07", "align-as-power-of-two", /^A07: allocAligned\(33, \d+\)/,
        [GAP, "const gap = ((this._off[f] + align - 1) & -align) - this._off[f];"]),
    m("A07", "gap-given-to-block", /^A07: allocAligned\(33, \d+\)/,
        ["return this._carveAligned(f, gap, size);", "return this._carveAligned(f, 0, gap + size);"]),
    m("A08", "no-gap-of-0", /^A08: the only free block/, [GAP, "const gap = align - over;"]),
    m("A08", "aligned-no-fallback", /^A08: the only free block/, NO_TOP),
    m("A11", "aligned-size-wraps", /^A11: .*not refused/,
        [FITS, "if ((((gap + size) << 1) >> 1) > this._size(f)) return NO_SPACE;"]),
    m("A13", "aligned-size-no-test", /^A13: allocAligned\([^8]/, [SIZE_TEST, ""]),
    m("A13", "align-no-test", /^A13: allocAligned\(8, /, [ALIGN_TEST, ""]),
    m("A14", "aligned-refusal-breaks", /^A14: .*changed _fprev/, [FITS, "if (this._size(f) - size < gap) {\n" +
        "            this._fprev[f] = align;\n            return NO_SPACE;\n        }"]),
    m("A21", "aligned-no-length-test", /^A21: .*read outside/,
        ["let f = size > this._length - (align - 1) ? 0 : this._find(", "let f = this._find("]),
    m("G01", "grow-always-new-node", /^G01: grow behind a free block/,
        ["const wide = this._tag[last] < 0;", "const wide = false;"]),
    m("G01", "grow-not-listed", /^G01: walk/, ["        heads[ti] = n;\n", ""]),
    m("G01", "grow-returns-the-length", /^G01: grow returned/, ["    grow(newLength) {\n",
        "    grow(newLength) { this._grow(newLength); return newLength; }\n    _grow(newLength) {\n"]),
    m("G02", "grow-shrinks", /^G02: grow to a smaller length returned/,
        ["isWhole(newLength, length, MAX_LENGTH)", "isWhole(newLength, 0, MAX_LENGTH)"]),
    m("G02", "grow-same-counts", /^G02: grow to the same length/, ["if (newLength === length) return;",
        'if (newLength === length) throwArg(this, "grow", "newLength", newLength);']),
    m("G04", "grow-stops-below-top", /^G04: grow\(1073741823\) threw/,
        ["isWhole(newLength, length, MAX_LENGTH)", "isWhole(newLength, length, 536870912)"]),
    // the walk of the own class finds a range behind the head too, so it has to go as well
    m("G05", "insert-behind-head-and-no-late", /^G05: after growing by/, BEHIND, NO_LATE),
    m("G09", "insert-behind-head", /^G09: after growing by/, BEHIND),
    m("G06", "reset-old-length", /^G06: .*100 units/, ["this._length = length | 0;",
        "this._length = length | 0;\n        this._first = length | 0;"],
    ["reset() { rebuild(this); }", "reset() { this._length = this._first; rebuild(this); }"]),
    m("G07", "grow-no-type-test", /^G07: grow\(.* returned /, [GROW_TEST, 'if (this._mask === 0) throwTorn("grow");\n' +
        '        if (newLength < length) throwArg(this, "grow", "newLength", newLength);']),
    m("G08", "length-0-with-a-free-block", /^G08: walk: /, ["const any = length === 0 ? 0 : 1;", "const any = 1;"]),
    m("E04", "grow-writes-first", /^E04: grow\(\d\) .*wrote _length/,
        [OLD_LENGTH, OLD_LENGTH + "        this._length = newLength | 0;\n"]),
];
