// The built-in controls of the bytecode rows and of the cut-call rows: one fault each, planted in a copy of the build
// under test, and what must be found then. They show on every run that the checks can still see.
// Each edit is [old text, new text], and the old text must occur exactly once in the build. Another wording of the
// source is red here, never a silent skip: then the control gets the new text and has to plant the same fault.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { readFileSync } from "node:fs";
import { SUBJECT, UNSAFE } from "./subject.mjs";
import { must } from "./walk.mjs";
import { variantFile, within } from "./make.mjs";
import { limiter } from "./cut-model.mjs";
import { dump, findingsOf, format, judge } from "../../scripts/leaf.mjs";

// The planted function needs a frame LARGER than every frame that was called before the first store. A smaller one
// always finds room, since those calls ran at the same depth, and the stack could never end behind the store.
const LOCALS = Array.from({ length: 160 }, (_, i) => "v" + i);
/** Text of a statement that calls such a function. */
export const BULKY_CALL = "((a) => { let " + LOCALS.map((v, i) => v + " = a + " + i).join(", ") + "; return " +
    LOCALS.join(" + ") + "; })(1);";

// Pieces of the build that the edits hang on. _release and the two carve methods have the same first store; the line
// behind it tells _release from the others.
const FIRST = "        this._liveBlocks = live;\n        this._freeBlocks = blocks;\n" +
    "        this._freeUnits = units;\n";
const IN_RELEASE = "        this._worn = worn;\n";
const ENDED = "        tag[x] = ended;\n";               // a later store of _release
const FIND = "        const i = classOf(size);\n";         // the first line of _find
const FREE = "    free(handle) { this._release(this._node(\"free\", handle)); }\n";
const LATE = "        let n = this._heads[classOf(size)];\n"; // the first look of _late
const WALK = "        while (n !== 0 && this._size(n) < size) n = fnext[n];\n"; // its loop
const MARK = "    p._mask = mask;\n";                    // the last store of rebuild
const LISTS = "    for (let i = 0; i < ROWS * 32; i++) heads[i] = 0;\n" + // two of its loops
    "    for (let i = 0; i < ROWS; i++) sl[i] = 0;\n";
const after = (line, more) => [line, line + "        " + more + "\n"];
const before = (line, more) => [line, "        " + more + "\n" + line];
/** Behind the first store of _release, of _carve and of _carveAligned. */
const stored = (more) => [FIRST + IN_RELEASE, FIRST.replace("\n", "\n        " + more + "\n") + IN_RELEASE];
const carved = (more) => within("_carve", FIRST, FIRST.replace("\n", "\n        " + more + "\n"));
const carvedAligned = (more) => within("_carveAligned", FIRST, FIRST.replace("\n", "\n        " + more + "\n"));
/** free() with other lines in its body; x is the node. */
const free = (...lines) => [FREE, "    free(handle) {\n        const x = this._node(\"free\", handle);\n" +
    lines.map((l) => "        " + l + "\n").join("") + "    }\n"];

/** Faults for the judge of the bytecode: want = the complete list of findings, says = a piece of one of them. */
export const CODE = [
    { row: "O01", name: "loop-in-find", want: ["_find loop"], says: "JumpLoop in a HOT function",
        edits: [[FIND, FIND.replace("const", "let") + "        while (i > 900) i--;\n"]] },
    { row: "O01", name: "loop-in-reset", want: ["reset loop", "reset mark-order"], says: "JumpLoop in a RESET function",
        edits: [["    reset() { rebuild(this); }\n",
            "    reset() {\n        for (let i = 0; i < 3; i++) this._spare = 0;\n        rebuild(this);\n    }\n"]] },
    { row: "O01", name: "late-renamed", says: "the module has no such function",
        want: ["_late loop-count", "_late no-bytecode", "_stroll loop", "_stroll not-in-table"],
        edits: [["    _late(size) {\n", "    _stroll(size) {\n"], ["this._late(size)", "this._stroll(size)"]] },
    { row: "O01", name: "second-loop-in-late", want: ["_late loop-count"], says: "2 JumpLoop in a WALK function",
        edits: [after(LATE, "for (let i = 0; i < 2; i++) if (this._heads[i] === -5) return 0;")] },
    { row: "O01", name: "fourth-loop-in-rebuild", want: ["rebuild loop-count"],
        says: "4 JumpLoop in a COLD function, want 3", edits: [["    p._spare = spare;\n",
            "    p._spare = spare;\n    for (let i = 0; i < 2; i++) p._worn = i;\n"]] },
    { row: "O01", name: "second-loop-in-the-constructor", want: ["RangeAllocator loop-count"],
        says: "2 JumpLoop in a COLD function, want 1",
        edits: [after("        this._worn = 0;\n", "for (let i = 0; i < 2; i++) this._fl = i;")] },
    { row: "O01", name: "loop-at-import", want: ["(module) loop"], says: "JumpLoop in a COLD function, want 0",
        edits: [["const MAX_BLOCKS = 524287;\n",
            "const MAX_BLOCKS = 524287;\nfor (let i = 0; i < 2; i++) Math.clz32(i);\n"]] },
    { row: "O01", name: "free-calls-reset", want: ["free hot-calls-loop"], says: "calls the RESET function reset",
        edits: [free("if (this._liveBlocks === 1) return this.reset();", "this._release(x);")] },
    { row: "O01", name: "grow-calls-rebuild", want: ["grow hot-calls-loop"], says: "calls the COLD function rebuild",
        edits: [after("        if (newLength === length) return;\n", "if (length === 0) return rebuild(this);")] },
    { row: "O01", name: "allocAligned-walks", want: ["allocAligned hot-calls-loop"],
        says: "calls the WALK function _late", edits: [["            f = this._top();\n",
            "            f = align === 1 ? this._late(size) : 0;\n            if (f === 0) f = this._top();\n"]] },
    { row: "O01", name: "recursion", want: ["_find loop"], says: "calls itself, directly or",
        edits: [before(FIND, "if (size > 1 << 28) return this._find(size - 1);")] },
    { row: "O01", name: "recursion-through-another", want: ["_find loop", "_top loop"],
        says: "or through another function", edits: [before(FIND, "if (size > 1 << 28) return this._top(size);"),
            ["    _top() {\n", "    _top(n = 0) {\n        if (n > 1) return this._find(n - 1);\n"]] },
    { row: "O01", name: "recursion-in-late", want: ["_late hot-calls-loop", "_late loop"],
        says: "calls itself, directly or", edits: [after(LATE, "if (n === -5) return this._late(size);")] },
    { row: "O01", name: "scan-by-a-computed-method", want: ["isLive unresolved-call"],
        says: "whose callee nobody can name", edits: [["this._tag[handle & this._mask] === handle;",
            "this._tag[\"incl\" + (handle > 0 ? \"udes\" : \"\")](handle);"]] },
    { row: "O01", name: "spread", says: "Spread",
        want: ["_top call-after-store", "_top iterates", "_top unresolved-call", "allocAligned call-after-store",
            "allocAligned hole-after-store"],
        edits: [before("        if (fl === 0) return 0;\n", "if (Math.clz32(...this._sl) < 0) return 0;")] },

    { row: "I02", name: "helper-after-store", want: ["_release call-after-store"], says: "calls classOf",
        edits: [stored("classOf(live);")] },
    { row: "I02", name: "helper-after-store-of-carve", want: ["_carve call-after-store"], says: "calls classOf",
        edits: [carved("classOf(live);")] },
    { row: "I02", name: "helper-after-store-of-carveAligned", want: ["_carveAligned call-after-store"],
        says: "calls classOf", edits: [carvedAligned("classOf(live);")] },
    // the last classOf before the stores, moved behind the first one
    { row: "I02", name: "store-before-the-last-helper-of-carve", want: ["_carve call-after-store"],
        says: "calls classOf", edits: [within("_carve", "        const ri = rest !== 0 ? classOf(rest) : 0;\n",
            "        this._spare = spare;\n        const ri = rest !== 0 ? classOf(rest) : 0;\n")] },
    { row: "I02", name: "loop-after-store-of-carve", want: ["_carve loop", "_carve loop-after-store"],
        says: "JumpLoop at", edits: [carved("for (let i = 0; i < live; i++) tag[0] = 0;")] },
    { row: "I02", name: "loop-after-store", want: ["_release loop", "_release loop-after-store"],
        says: "JumpLoop at", edits: [stored("for (let i = 0; i < live; i++) tag[0] = 0;")] },
    { row: "I02", name: "store-in-callee", want: ["free call-after-store"], says: "after the store inside _release",
        edits: [free("this._release(x);", "classOf(1);")] },
    { row: "I02", name: "store-in-walk", says: "after the store inside _late",
        want: ["_late call-after-store", "_late loop-after-store", "alloc call-after-store", "alloc hole-after-store"],
        edits: [[WALK, WALK.replace("n = fnext[n];", "{\n            n = fnext[n];\n            this._spare = 0;\n" +
            "        }")]] },
    { row: "I02", name: "getter-after-store", want: ["_release call-after-store", "_release getter-read"],
        says: "calls get usedUnits", edits: [stored("if (this.usedUnits < 0) return;")] },
    { row: "I02", name: "private-method", says: "after the store inside #mark",
        // the name of a private method is a brand: the constructor writes this[#brand], the caller reads it
        want: ["#mark not-in-table", "RangeAllocator computed-property", "RangeAllocator hole-after-store",
            "free call-after-store", "free computed-property"],
        edits: [free("this.#mark(0);", "this._release(x);"),
            ["    offsetOf(handle) {", "    #mark(n) { this._tag[n] = 0; }\n    offsetOf(handle) {"]] },
    { row: "I02", name: "length-of-a-table-after-a-store", want: ["_release length-after-store"],
        says: "reads the length of a table at",
        edits: [stored("if (tag.length < 0 || this._heads.length < 0) return;")] },
    { row: "I02", name: "length-of-a-table-in-rebuild", want: ["rebuild length-after-store"],
        says: "reads the length of a table at",
        edits: [["    p._spare = spare;\n", "    p._spare = spare;\n    worn += heads.length - ROWS * 32;\n"]] },
    // rebuild and its mark: _mask is 0 from the first store on, and gets its value back by the very last one
    { row: "I02", name: "call-behind-the-mark", want: ["rebuild mark-order"], says: "a call behind the final _mask",
        edits: [[MARK, MARK + "    classOf(1);\n"]] },
    { row: "I02", name: "store-behind-the-mark", want: ["rebuild mark-order"], says: "a store behind the final _mask",
        edits: [[MARK, MARK + "    p._worn = worn;\n"]] },
    { row: "I02", name: "loop-behind-the-mark", want: ["rebuild loop-count", "rebuild mark-order"],
        says: "a back edge behind the final _mask",
        edits: [[MARK, MARK + "    for (let i = 0; i < 2; i++) worn = i;\n"]] },
    { row: "I02", name: "mark-before-the-numbers", want: ["rebuild mark-order"], says: "a store behind the final _mask",
        edits: [[MARK, ""], ["    p._spare = spare;\n", MARK + "    p._spare = spare;\n"]] },
    { row: "I02", name: "store-before-the-mark-is-0", want: ["rebuild mark-order"],
        says: "_mask = 0 does not stand before",
        edits: [["    p._mask = 0;\n    p._liveBlocks = 0;\n", "    p._liveBlocks = 0;\n    p._mask = 0;\n"]] },
    { row: "I02", name: "path-without-the-mark", want: ["rebuild mark-order"], says: "a path ends without its _mask",
        edits: [["    p._spare = spare;\n", "    p._spare = spare;\n    if (any === 0) return;\n"]] },
    { row: "I02", name: "mark-stays-0", want: ["rebuild mark-order"], says: "a path ends without its _mask",
        edits: [[MARK, "    p._mask = 0;\n"]] },
    { row: "I02", name: "mark-by-a-computed-name", want: ["rebuild computed-property", "rebuild mark-order"],
        says: "nobody can say what is stored", edits: [[MARK, "    const k = \"_mask\";\n    p[k] = mask;\n"]] },
    // reset() itself has no mark to show a cut
    { row: "I02", name: "store-in-reset-before-rebuild", want: ["reset mark-order"], says: "calls rebuild at",
        edits: [["    reset() { rebuild(this); }\n",
            "    reset() { this._liveBlocks = 0; rebuild(this); }\n"]] },
    { row: "I02", name: "call-in-reset-behind-rebuild", want: ["reset mark-order"], says: "calls isWhole at",
        edits: [["    reset() { rebuild(this); }\n",
            "    reset() { rebuild(this); isWhole(1, 0, 1); }\n"]] },
    // no fault: the loops may stand in another order
    { row: "I02", name: "loops-in-another-order-are-legal", want: [], says: "",
        edits: [[LISTS, ""], ["    // From here on nothing loops either",
            LISTS + "    // From here on nothing loops either"]] },

    { row: "O04", name: "loop-in-a-helper-that-no-list-names", want: ["_spin loop", "_spin not-in-table"],
        says: "without a row in TABLE", edits: [["    _find(size) {\n", "    _spin(v) { while (v > 900) v--; " +
            "return v; }\n    _find(size) {\n        size = this._spin(size);\n"]] },
    { row: "O04", name: "helper-that-no-list-names", want: ["half not-in-table"], says: "without a row in TABLE",
        edits: [["function classOf(size) {\n", "function half(v) { return v >> 1; }\nfunction classOf(size) {\n"]] },
    ...["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks"].map((g) => (
        { row: "O04", name: "reads-the-getter-" + g, want: ["_find getter-read"], says: "reads the getter " + g + " at",
            edits: [before(FIND, "if (this." + g + " < 0) return 0;")] })),
    { row: "O04", name: "getter-read-in-rebuild", want: ["rebuild getter-read"], says: "reads the getter length at",
        edits: [["    const length = p._length;\n", "    const length = p.length;\n"]] },
    { row: "O04", name: "length-of-something-unknown", want: ["_find getter-read"], says: "reads the getter length at",
        edits: [before(FIND, "if ((size > 0 ? this : 0).length < 0) return 0;")] },
    // no fault: the length of a table is not the getter of the class. Behind a store it is one, see I02
    { row: "O04", name: "length-of-a-table-before-a-store-is-legal", want: [], says: "",
        edits: [after("        const pv = prev[x], nx = next[x];\n",
            "if (tag.length < 0 || this._heads.length < 0) return;")] },
    { row: "O04", name: "unknown-property", want: ["_find unknown-property"], says: "loads sizes at",
        edits: [before(FIND, "if (this.sizes === size) return 0;")] },
    { row: "O04", name: "unknown-property-stored", want: ["RangeAllocator unknown-property"], says: "stores spare at",
        edits: [after("        this._spare = 0;\n", "this.spare = 0;")] },
    { row: "O04", name: "computed-property", want: ["_find computed-property"], says: "a computed property of this",
        edits: [before(FIND, "if (this[size] === size) return 0;")] },
    { row: "O04", name: "computed-getter-read", want: ["_release computed-property"],
        says: "a computed property of this",
        edits: [stored("const k = \"usedUnits\"; if (this[k] < 0) return;")] },
    { row: "O04", name: "computed-on-what-may-be-this", want: ["_release computed-property"],
        says: "of something that is no table at", edits: [stored(
            "const o = live > 0 ? this : tag, k = \"usedUnits\"; if (o[k] < 0) return;")] },
    { row: "O04", name: "two-underscores", want: ["_release unknown-property"], says: "loads __proto__ at",
        edits: [stored("if (this.__proto__ === null) return;")] },
    { row: "O04", name: "field-over-a-method", want: ["RangeAllocator unknown-property"], says: "stores _top at",
        edits: [before("        this._spare = 0;\n", "this._top = rebuild;")] },
    { row: "O04", name: "computed-in-rebuild", want: ["rebuild computed-property"], says: "or of an argument at",
        edits: [["    const length = p._length;\n", "    const k = \"_length\", length = p[k];\n"]] },
    { row: "O04", name: "computed-method", want: ["free computed-property", "free unresolved-call"],
        says: "a computed property of this", edits: [free("const m = \"_release\";", "this[m](x);")] },
    { row: "O04", name: "text-by-String", want: ["shown unknown-property"], says: "loads the global String at",
        edits: [["? \"\" + v :", "? String(v) :"]] },
    { row: "O04", name: "unlisted-builtin", says: "callee unknown, so it counts as storing",
        want: ["_find call-after-store", "_find unknown-property", "_find unresolved-call", "alloc call-after-store",
            "alloc hole-after-store", "allocAligned call-after-store", "allocAligned hole-after-store"],
        edits: [before(FIND, "this._heads.indexOf(size);")] },
    { row: "O04", name: "try-finally", want: ["free handler-table", "free own-context"], says: "for-of is not modelled",
        edits: [free("try { this._release(x); } finally { handle = 0; }")] },
    // Constants of the module that are read after a store, see HOLES: an allowed name in a function that has no row
    // there, a name that the row of another function has, one that no row has, and a variable that only has the name.
    { row: "O04", name: "constant-after-a-store-of-carve", want: ["_carve hole-after-store"], says: " DEAD at",
        edits: [carved("if (live === DEAD) return 0;")] },
    { row: "O04", name: "constant-after-a-store-of-carveAligned", want: ["_carveAligned hole-after-store"],
        says: " DEAD at", edits: [carvedAligned("if (live === DEAD) return 0;")] },
    { row: "O04", name: "constant-of-another-row", want: ["_release hole-after-store"], says: " ROWS at",
        edits: [stored("if (live === -ROWS) return;")] },
    { row: "O04", name: "constant-that-no-row-names", want: ["_release hole-after-store"], says: " MAX_BLOCKS at",
        edits: [stored("if (live > MAX_BLOCKS) return;")] },
    { row: "O04", name: "variable-with-an-allowed-name", want: ["_release hole-after-store"],
        says: "of no constant of the module",
        edits: [stored("switch (live) { case -1: let DEAD = 0; case -2: if (DEAD === 5) return; }")] },
];

/** Faults for the stack-limit lane, one in each function that stores: _release, its caller free, both carves, grow. */
export const LANE = {
    // The overflow lands between two stores: the node counts as free, but it is still a block. Right after the very
    // first store the instance would only miscount, so I01 would be blind there; I04 sees that one.
    "call-between-two-stores": { row: "I01", edits: [after(ENDED, BULKY_CALL)] },
    // the block is gone and the caller gets an error: nothing is damaged, but the call that threw took effect
    "threw-after-effect": { row: "I04", edits: [free("this._release(x);", BULKY_CALL)] },
    // right after the first store: a counter or the length is new, everything else is old
    "call-in-carve": { row: "I04", edits: [carved(BULKY_CALL)] },
    "call-in-carveAligned": { row: "I04", edits: [carvedAligned(BULKY_CALL)] },
    "call-in-grow": { row: "I04", edits: [after("        this._length = end;\n", BULKY_CALL)] },
};

/** The build under test with control c planted: the path of a file. Throws unless every old text fits exactly once. */
export function plant(c, name) {
    const text = readFileSync(SUBJECT, "utf8"), lost = c.edits.filter(([from]) => text.split(from).length !== 2);
    must(lost.length === 0, c.row, "control " + name + ": not exactly once in " + SUBJECT + ": " +
        lost.map(([from]) => from.trim().slice(0, 90)).join(" | "));
    return variantFile(c.edits, name);
}

const run = limiter(4);
const read = (file) => run(async () => { const text = await dump(file); return { text, ...judge(text) }; });
const line = (f) => f.fn + " [" + f.rule + "] " + f.detail;
let own = null;
/** The verdict on the build under test: { text, findings, rows }. One run per process. */
export const subjectCode = () => (own ??= read(SUBJECT));

/** Subtests of one bytecode row: the build under test, then every control of that row. */
export async function codeRow(t, row) {
    await t.test("the build", async (s) => {
        const r = await subjectCode(), hits = findingsOf(row, r);
        s.diagnostic("build " + SUBJECT);
        if (row === "O01") for (const l of format(r).split("\n")) s.diagnostic(l); // the whole table, once
        must(r.rows.length > 0, row, "no function was judged");
        must(hits.length === 0, row, hits.length + " findings, want 0: " + hits.map(line).join("; "));
    });
    const mine = CODE.filter((c) => c.row === row);
    must(mine.length > 0, row, "there is no control");
    await Promise.all(mine.map((c) => t.test("control " + c.name, async () => {
        const r = await read(plant(c, c.name)), all = r.findings.map(line).join("; ");
        const got = [...new Set(r.findings.map((f) => f.fn + " " + f.rule))].sort().join(", ");
        must(got === [...c.want].sort().join(", "), row, "control " + c.name + " found " + (all || "nothing") +
            "; want " + c.want.join(", "));
        const said = c.want.length === 0 || r.findings.some((f) => f.detail.includes(c.says));
        must(said, row, "control " + c.name + ": no finding says '" + c.says + "' in " + all);
    })));
}

/** Functions of Unsafe.mjs that call something after they have started to write. */
const UNSAFE_FNS = "_carve, _remove, free, grow";
/** Subtest: Unsafe.mjs must be found, in exactly these functions. */
export const unsafeRow = (t, row) => t.test("control Unsafe.mjs", async (s) => {
    const r = await read(UNSAFE), hit = r.findings.filter((f) => f.rule === "call-after-store");
    const got = [...new Set(hit.map((f) => f.fn))].sort().join(", ");
    s.diagnostic(hit.length + " calls after a store, in " + got);
    must(got === UNSAFE_FNS, row, "control Unsafe.mjs: calls after a store in " + (got || "no function") + ", want " +
        UNSAFE_FNS);
    must(!r.findings.some((f) => f.fn === "(output)"), row, "control Unsafe.mjs could not be read");
});
