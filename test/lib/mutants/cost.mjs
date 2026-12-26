// Mutants of the build for the rows that count table entries, collections and kept memory. Each `old` text of an edit
// occurs exactly once in Tlsf.js; `rx` is what the row's own message has to say. The allocating ones are the built-in
// controls of ../gc-controls.mjs, here run as if they were the engine. The entries of Z07 need a d8.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { BOX, CONTROLS, KEEPER, KEEPS_BAD_ARGUMENTS, KEEPS_RECORDS, KEEPS_REFUSED, KEEPS_TABLES,
    KEEPS_TIMER } from "../gc-controls.mjs";
import { LANES } from "../lanes.mjs";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const rowOf = (n) => LANES.find((l) => l.name === n).row;
const ROW = "        let row = i >>> 5;\n"; // in _find, behind the look at the head of the own class
const SCAN = [[ROW,
    "        for (let b = head; b !== 0; b = this._fnext[b]) if (this._size(b) >= size) return b;\n" + ROW]];
const FREE = "        const ti = classOf(off[right] - start);\n";
const GROW = "        const n = wide ? last : this._spare;\n";
const chain = (anchor, when = "") => [[anchor, anchor + "        " + when +
    "for (let b = next[0]; b !== 0; b = next[b]) if (b < 0) return;\n"]];
const upTo = "for (let b = this._next[0]; b !== x; b = this._next[b]); ";
const OFFSET = "return this._off[this._node(\"offsetOf\", handle)];";
const SIZE = "return this._size(this._node(\"sizeOf\", handle));";
const STEP = "        while (n !== 0 && this._size(n) < size) n = fnext[n];\n";
const LAST = "const ROWS = 26;\n", MAKE = "    constructor(length, maxBlocks) {\n";
const HEAP = /^Z08: torture failed: retention: heap \+\d{6,} bytes/;
const PLAIN = /^Z08: torture failed: .*retention: plain tracker size 4096, want 0/;

export default [
    { row: "O02", name: "scan-own-class", edits: SCAN, rx: /^O02: alloc touched \d+ table entries/ },
    { row: "O03", name: "scan-own-class", edits: SCAN, rx: /^O03: allocAligned touched \d+ table entries/ },
    { row: "O02", name: "free-scans-blocks", edits: chain(FREE), rx: /^O02: free touched \d+ table entries/ },
    { row: "O02", name: "offsetOf-scans-blocks", rx: /^O02: offsetOf touched \d+ table entries/,
        edits: [[OFFSET, "const x = this._node(\"offsetOf\", handle); " + upTo + "return this._off[x];"]] },
    { row: "O02", name: "sizeOf-scans-blocks", rx: /^O02: sizeOf touched \d+ table entries/,
        edits: [[SIZE, "const x = this._node(\"sizeOf\", handle); " + upTo + "return this._size(x);"]] },
    { row: "O02", name: "walk-gives-up", rx: /^O02: a walk past 16383 ranges .* gave -1/, edits: [[STEP,
        "        for (let k = 0; n !== 0 && this._size(n) < size; k++) n = k < 9000 ? fnext[n] : 0;\n"]] },
    { row: "O03", name: "grow-scans-blocks", edits: chain(GROW), rx: /^O03: grow touched \d+ table entries/ },
    { row: "O03", name: "grow-scans-blocks-if-last-live", edits: chain(GROW, "if (!wide) "),
        rx: /^O03: grow touched \d+ table entries/ },
    { row: "O03", name: "grow-scans-own-class", rx: /^O03: grow touched \d+ table entries as it added a range to/,
        edits: [[GROW, GROW + "        for (let b = heads[classOf(end - start)]; b !== 0; b = fnext[b]) " +
            "if (b < 0) return;\n"]] },
    { row: "O03", name: "grow-scans-own-class-if-behind", rx: /^O03: grow touched \d+ table entries as it widened a/,
        edits: [[GROW, GROW + "        if (wide && fprev[last] !== 0) for (let b = last; b !== 0; b = fnext[b]) " +
            "if (b < 0) return;\n"]] },
    ...CONTROLS.map((c) => ({ row: rowOf(c.lanes[0]), name: c.name, edits: [c.edit], rx: new RegExp("^" +
        rowOf(c.lanes[0]) + ": .*lane " + esc(c.lanes[0]) + ": [1-9]\\d* collections in 400000 steps") })),
    { row: "Z07", name: "gc-alloc on d8", edits: [CONTROLS.find((c) => c.name === "gc-alloc").edit],
        rx: /^Z07: .*lane alloc-split: [1-9]\d* GCs in the window, want 0/ },
    { row: "Z07", name: "box on every 8th step", edits: [BOX.edit],
        rx: /^Z07: .*lane alloc-split: [2-9] GCs in the window, want 0/ },
    { row: "Z07", name: "31-bit sum in allocAligned",
        rx: /^Z07: .*lane aligned-2p30: [1-9]\d* GCs in the window, want 0/,
        edits: [["        align |= 0;\n", "        align |= 0;\n        (this.sink ??= [{}])[0] = size + align;\n"]] },
    { row: "Z07", name: "31-bit sum in grow", rx: /^Z07: .*lane grow-last-free: [1-9]\d* GCs in the window, want 0/,
        edits: [[GROW, GROW + "        (this.sink ??= [{}])[0] = length - start + end;\n"]] },
    { row: "Z08", name: "keeps-in-reset", rx: PLAIN, edits: [[LAST, LAST + "const KEPT = [];\n"],
        ["    reset() { rebuild(this); }\n", "    reset() { KEPT.push(this); rebuild(this); }\n"]] },
    { row: "Z08", name: KEEPS_RECORDS.name, edits: [KEEPS_RECORDS.edit], rx: HEAP },
    { row: "Z08", name: "keeps-records-by-length", rx: HEAP, edits: [[LAST, LAST + "const KEPT = new Map();\n"],
        [MAKE, MAKE + "        KEPT.set(length, { length, maxBlocks });\n"]] },
    { row: "Z08", name: KEEPS_REFUSED.name, edits: [KEEPS_REFUSED.edit], rx: HEAP },
    { row: "Z08", name: KEEPS_BAD_ARGUMENTS.name, edits: [KEEPS_BAD_ARGUMENTS.edit], rx: HEAP },
    { row: "Z08", name: KEEPS_TABLES.name, edits: [KEEPS_TABLES.edit],
        rx: /^Z08: torture failed: .*retention: array buffers \+\d{7,} bytes \(plain\)/ },
    { row: "Z08", name: KEEPS_TIMER.name, edits: [KEEPS_TIMER.edit], rx: PLAIN },
    { row: "Z08", name: KEEPER.name, edits: [KEEPER.edit],
        rx: /^Z08: torture failed: .*retention: tracker size 4096, want 0/ },
    { row: "Z08", name: "gc-alloc", edits: [CONTROLS.find((c) => c.name === "gc-alloc").edit],
        rx: /^Z08: torture failed: .*lane alloc-split: [1-9]\d* collections/ },
];
