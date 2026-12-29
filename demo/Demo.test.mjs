/**
 * Demo.test.mjs -- `node --test demo/Demo.test.mjs`. DETERMINISTIC: counts and equality, no clock.
 *
 * T1 to T5 (snapshot, pictures, search, uploads, allocation) and S1 to S6 (looks, two allocators on one stream, frozen
 * traces, the words about them, HalfFit, four mistakes) run on the files as they are, then on copies with ONE planted
 * fault each. A fault is one exact replacement
 * whose anchor occurs exactly once (a few need two at a time). It counts as found only if the check that is named for
 * it reports it; a copy that does not load, or that ends with a foreign error, fails the test.
 * The copies hold exactly the files that serve.mjs serves, so a file missing there shows here. (An edit of another
 * file, or its name alone in place of an edit, adds that file.)
 * MIT (c) Zahary Shinikchiev
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync }
    from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as C from "./checks.mjs";
import * as Lesson from "./lesson.mjs";
import { Stub, strict, withPage } from "./_stub-dom.mjs";
import { FILES, HOST, START, handle } from "./serve.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ENGINE = "Tlsf.js", SERVE = "demo/serve.mjs";
// the real path, so that only the test about links starts a program through one
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "lite-tlsf-demo-")));
after(() => rmSync(TMP, { recursive: true, force: true }));
let copies = 0;

/**
 * A copy of the served files with replacements [file, from, to]; `from` must occur exactly once. [file] adds a file as
 * it is. Returns the folder.
 */
function copy(list) {
    const dir = join(TMP, "c" + (++copies)), edits = list.filter((e) => e.length > 1), left = [...edits];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), "{ \"type\": \"module\" }");
    for (const url of new Set([...FILES, ...list.map((e) => "/" + e[0])])) {
        const file = url.slice(1);
        let text = readFileSync(join(ROOT, file), "utf8");
        for (const e of left.filter((x) => x[0] === file)) {
            const parts = text.split(e[1]);
            assert.equal(parts.length, 2, "anchor in " + file + " must occur once: " + e[1]);
            text = parts.join(e[2]);
            left.splice(left.indexOf(e), 1);
        }
        const to = join(dir, file);
        mkdirSync(dirname(to), { recursive: true });
        writeFileSync(to, text);
    }
    assert.equal(left.length, 0, "no such file: " + left.map((e) => e[0]).join());
    return pathToFileURL(join(dir, "demo") + "/").href;
}
async function load(base) {
    const get = (f) => import(new URL(f, base).href), makes = new URL("make-fills.mjs", base);
    return { decoder: await get("decoder.mjs"), renderers: await get("renderers.mjs"),
        kernels: await get("kernels.mjs"),
        meshes: await get("meshes.mjs"), firstFit: await get("first-fit.mjs"), pair: await get("pair.mjs"),
        halfFit: await get("half-fit.mjs"), fill: await get("fill.mjs"), breakIt: await get("break-it.mjs"),
        makeFills: existsSync(makes) ? await import(makes.href) : null, base,
        text: (f) => readFileSync(new URL(f, base), "utf8") };
}
const here = await load(new URL("./", import.meta.url).href);

/** The planted fault must be reported by one of the named checks, and as a Red. */
async function mustFind(names, edits, judge) {
    const d = await load(copy(edits));
    let found = null;
    try { await judge(d); } catch (e) { found = e; }
    const what = JSON.stringify(edits.map((e) => e.slice(1))).slice(0, 2000);
    assert.ok(found !== null, "not found: " + what);
    assert.equal(found.name, "Red", "a foreign error is not a report: " + what + "\n" + (found.stack || found));
    assert.ok(names.includes(found.check), "found by " + found.check + ", not by " + names + ": " + what);
    return found.message;
}

// --- the counting build --------------------------------------------------------------------------
/**
 * Tlsf.js itself with a counter at every free block that a search looks at and at every word of bits it reads. The
 * block that _find() takes from another list counts too: its size is not tested there, but it is the block looked at.
 */
const COUNT = [
    [ENGINE, "const ROWS = 26;",
        "const V = globalThis.liteTlsfDemoVisits = { blocks: 0, words: 0 };\nconst ROWS = 26;"],
    // _find: the head of the own list, the own line, the lines, the line found, the head taken
    [ENGINE, "if (head !== 0 && this._size(head) >= size) return head;",
        "if (head !== 0) { V.blocks++; if (this._size(head) >= size) return head; }"],
    [ENGINE, "let bits = this._sl[row] & (-2 << i);", "V.words++; let bits = this._sl[row] & (-2 << i);"],
    [ENGINE, "const rows = this._fl & (-2 << row);", "V.words++; const rows = this._fl & (-2 << row);"],
    [ENGINE, "            bits = this._sl[row];\n", "            V.words++; bits = this._sl[row];\n"],
    [ENGINE, "return this._heads[(row << 5) + 31 - Math.clz32(bits & -bits)];",
        "V.blocks++; return this._heads[(row << 5) + 31 - Math.clz32(bits & -bits)];"],
    // _top: the lines, the highest line, its head
    [ENGINE, "const fl = this._fl;", "V.words++; const fl = this._fl;"],
    [ENGINE, "return this._heads[(row << 5) + 31 - Math.clz32(this._sl[row])];",
        "V.words++; V.blocks++; return this._heads[(row << 5) + 31 - Math.clz32(this._sl[row])];"],
    // _late: every block behind the head, the one that fits included
    [ENGINE, "while (n !== 0 && this._size(n) < size) n = fnext[n];",
        "while (n !== 0) { V.blocks++; if (this._size(n) >= size) break; n = fnext[n]; }"],
];
/** T3 with the counting build under the given faults. */
async function countingT3(edits, judge) {
    const d = await load(copy([...COUNT, ...edits]));
    return judge(d, globalThis.liteTlsfDemoVisits);
}

// --- clean ---------------------------------------------------------------------------------------
test("T1: the model equals the book after every step, the pictures after every hundredth", (t) => {
    t.diagnostic("met: " + JSON.stringify(C.checkT1(here)));
});
test("T1: three rows that wear out", () => {
    const { owners, limits } = C.wearLane(here);
    assert.equal(owners, 1023);
    // one less for the first worn row, and then for every second one
    assert.deepEqual(limits, [524286, 524286, 524285]);
});
test("T2: every declared field changes the picture", () => { assert.equal(C.checkT2(here), 30); });
test("T3: same seed, same run; path(), a recount and the allocator agree on every search", async (t) => {
    await countingT3([], (d, visits) => {
        t.diagnostic("met: " + JSON.stringify(C.checkT3(d, visits)));
        assert.ok(visits.blocks > 0 && visits.words > 0, "the counting build counted nothing");
    });
});
test("T1 and T3 on a range of length 0, and when it gets its first units", async () => {
    // -1 to everything, as the README says; then 7 of the units 0 .. 19 lie at 0, and 4 of them at the next multiple of
    // 8. By hand, for the second one: want = 4 + 8 - 1 = 11, the only free range is 7+13, its list is 13, gap 1
    const want = [-1, -1, -1, -1, 0, 8];
    assert.deepEqual(C.emptyLane(here), want);
    await countingT3([], (d, visits) => assert.deepEqual(C.emptyLane(d, visits), want));
});
test("T4: every live block holds its own mesh, also after growing", () => { C.checkT4(here); });
test("control: an unchanged copy passes T1, T2, T4 and the page's check", async () => {
    const d = await load(copy([]));
    C.checkT1(d);
    C.checkT2(d);
    C.checkT4(d);
    await checkPage(d);
});

function measure(base, lanes) {
    const out = execFileSync(process.execPath, ["--expose-gc", "--min-semi-space-size=64", "--max-semi-space-size=64",
        fileURLToPath(new URL("./_alloc-child.mjs", import.meta.url)), base, ...lanes], { encoding: "utf8" });
    return JSON.parse(out);
}
/** What each lane of _alloc-child.mjs must have met, or its zero would say nothing. */
const MEETS = {
    step: (m) => m.noSpace > 0 && m.noBlocks > 0, visits: (m) => m.more > 0, visitsAligned: (m) => m.more > 0,
    walks: (m) => m.more > 0, pair16: (m) => m.refused > 0 && m.refusedFirst > 0 && m.oneSide > 0,
    pair256: (m) => m.refused > 0 && m.refusedFirst > 0 && m.oneSide > 0, fill: (m) => m.rewinds > 0,
    fillHalf: (m) => m.rewinds > 0, rewind: (m) => m.rewinds > 100000,
    tickHeap: (m) => m.ends > 0 && m.noSpace > 0 && m.noBlocks > 0,
    tickSame256: (m) => m.ends > 0 && m.refused > 0 && m.refusedFirst > 0,
    tickSame4096: (m) => m.ends > 0 && m.refused > 0 && m.refusedFirst > 0, tickFull: (m) => m.ends > 0,
};
const lessEmpty = (rounds) => rounds.map(([empty, bytes]) => bytes - empty);
function median(list) {
    const a = [...list].sort((x, y) => x - y), k = a.length >> 1;
    return a.length % 2 === 1 ? a[k] : (a[k - 1] + a[k]) / 2;
}
/**
 * Bytes per call: the median over the rounds of what the window grew by, less the empty window beside it. A few rounds
 * that read too much or too little change nothing; what every call allocates is in all of them.
 */
const figure = (rounds, calls) => median(lessEmpty(rounds)) / calls;
const listed = (rounds) => "less empty: " + lessEmpty(rounds).join(" ") + "; empty: "
    + rounds.map((r) => r[0]).join(" ");
/** 0 = below a hundredth of a byte per call, over 200,000 calls. The smallest object has 12 bytes. */
function judgeT5(name, { clean, control }, calls, of = figure) {
    const said = name + ": clean " + listed(clean) + "; control " + listed(control);
    assert.ok(Math.min(clean.length, control.length) >= 5, "too few rounds without a collection: " + said);
    assert.ok(of(control, calls) >= 12, "the control does not show its object: " + said);
    const bytes = of(clean, calls);
    if (!(Math.abs(bytes) < 0.01)) {
        throw new C.Red("T5", name + ": " + bytes + " bytes per call (" + listed(clean) + ")");
    }
}
function checkT5(base, ...lanes) {
    const all = measure(base, lanes);
    for (const name of lanes) {
        const met = all.lanes[name].met;
        assert.ok(MEETS[name](met), "the load does not meet what it should: " + name + ": " + JSON.stringify(met));
        judgeT5(name, all.lanes[name], all.calls);
    }
    return all;
}
test("T5: what runs per step allocates nothing once warm", (t) => {
    const { calls, lanes } = checkT5(new URL("./", import.meta.url).href, ...Object.keys(MEETS));
    for (const k in lanes) t.diagnostic(k + ": " + figure(lanes[k].clean, calls) + " bytes per call in "
        + lanes[k].clean.length + " rounds, control " + figure(lanes[k].control, calls) + " in "
        + lanes[k].control.length + ", met " + JSON.stringify(lanes[k].met) + "; " + listed(lanes[k].clean));
});
/** Nine made-up rounds: empty(k) and window(k) in bytes. */
const rounds = (empty, window, n = 9) => Array.from({ length: n }, (_, k) => [empty(k), window(k)]);
// LOW: a red run on GitHub (2026-12-29) had a window this far below the empty windows from the start of its process
const READING = 3000, LOW = 2408;
/** [what, the clean rounds, "green", "red" or "few"], over 200,000 calls: the limit is 2,000 bytes per window. */
const MADE_UP = [
    ["nothing at all", rounds(() => READING, () => READING), "green"],
    ["one window reads too little", rounds(() => READING, (k) => READING - (k === 4 ? LOW : 0)), "green"],
    ["one empty window reads too much", rounds((k) => READING + (k === 4 ? LOW : 0), () => READING), "green"],
    ["four windows read too little", rounds(() => READING, (k) => READING - (k % 2 ? LOW : 0)), "green"],
    ["four empty windows read too much", rounds((k) => READING + (k % 2 ? LOW : 0), () => READING), "green"],
    ["four windows read too much", rounds(() => READING, (k) => READING + (k % 2 ? LOW : 0)), "green"],
    ["five windows read too much", rounds(() => READING, (k) => READING + (k % 2 ? 0 : LOW)), "red"],
    // the reading makes fewer objects from some point on: between two rounds, or inside one
    ...[1, 4, 5, 8].map((at) => ["a cheaper reading from round " + at,
        rounds((k) => READING - (k >= at ? LOW : 0), (k) => READING - (k >= at ? LOW : 0)), "green"]),
    ...[0, 4, 8].map((at) => ["a cheaper reading inside round " + at,
        rounds((k) => READING - (k > at ? LOW : 0), (k) => READING - (k >= at ? LOW : 0)), "green"]),
    ["3,000 bytes in every window", rounds(() => READING, () => READING + 3000), "red"],
    ["3,000 bytes, and one window reads too little",
        rounds(() => READING, (k) => READING + 3000 - (k === 4 ? LOW : 0)), "red"],
    ["3,000 bytes, and four empty windows read too much",
        rounds((k) => READING + (k % 2 ? LOW : 0), () => READING + 3000), "red"],
    ["3,000 bytes, and a cheaper reading from round 4",
        rounds((k) => READING - (k >= 4 ? LOW : 0), (k) => READING + 3000 - (k >= 4 ? LOW : 0)), "red"],
    ["every window reads too little", rounds(() => READING, () => READING - LOW), "red"],
    ["1,999 bytes in every window", rounds(() => READING, () => READING + 1999), "green"],
    ["2,000 bytes in every window", rounds(() => READING, () => READING + 2000), "red"],
    ["2,000 bytes too few in every window", rounds(() => READING, () => READING - 2000), "red"],
    ["five rounds are left", rounds(() => READING, () => READING, 5), "green"],
    ["four rounds are left", rounds(() => READING, () => READING, 4), "few"],
];
function verdict(clean, of) {
    const control = rounds(() => READING, () => READING + 32 * 200000);
    try { judgeT5("made up", { clean, control }, 200000, of); return "green"; } catch (e) {
        if (e.name === "Red") return "red";
        if (/^too few rounds/.test(e.message)) return "few";
        throw e;
    }
}
test("T5 judges made-up rounds as worked out by hand, and four other rules do not", (t) => {
    for (const [what, clean, want] of MADE_UP) assert.equal(verdict(clean), want, what);
    assert.equal(median([10, 9, 1000, 3]), 9.5);
    const nothing = rounds(() => READING, () => READING);
    assert.throws(() => judgeT5("made up", { clean: nothing, control: nothing }, 200000), /the control does not show/);
    assert.throws(() => judgeT5("made up", { clean: nothing, control: nothing.slice(5) }, 200000), /too few rounds/);
    const smallest = (list) => Math.min(...list);
    const windows = (r) => r.map((x) => x[1]), empties = (r) => r.map((x) => x[0]);
    const others = {
        "the smallest window less the first empty one": (r, n) => (smallest(windows(r)) - r[0][0]) / n,
        "the smallest difference": (r, n) => smallest(lessEmpty(r)) / n,
        "the mean difference": (r, n) => lessEmpty(r).reduce((a, b) => a + b) / r.length / n,
        "the median window less the median empty one": (r, n) => (median(windows(r)) - median(empties(r))) / n,
    };
    for (const name in others) {
        const wrong = MADE_UP.filter(([, clean, want]) => verdict(clean, others[name]) !== want).map((m) => m[0]);
        assert.ok(wrong.length > 0, name + " is right on every row, so the rows do not tell it from the rule");
        t.diagnostic(name + " is wrong on: " + wrong.join("; "));
    }
});

// --- planted faults ------------------------------------------------------------------------------
const DEC = "demo/decoder.mjs", REN = "demo/renderers.mjs", KER = "demo/kernels.mjs", FF = "demo/first-fit.mjs";
const PAIR = "demo/pair.mjs", HALF = "demo/half-fit.mjs", FILL = "demo/fill.mjs", BREAK = "demo/break-it.mjs";
const FILLS = "demo/fills.json", MAKES = "demo/make-fills.mjs", LAB = "demo/lab.mjs";
const T1_FAULTS = [
    ["an offset", DEC, "off[i] = p._off[n];", "off[i] = p._off[p._next[n]];"],
    ["one offset, by one unit", DEC, "off[i] = p._off[n];", "off[i] = p._off[n] + (n === 7 ? 1 : 0);"],
    ["a size", DEC, "size[i] = p._off[p._next[n]] - p._off[n];",
        "size[i] = p._off[p._next[n]] - p._off[n] - (tag < 0 ? 1 : 0);"],
    ["the link before", DEC, "before[i] = p._prev[n];", "before[i] = p._next[n];"],
    ["the link after", DEC, "after[i] = p._next[n];", "after[i] = p._fnext[n];"],
    ["used and free", DEC, "live[i] = 1;", "live[i] = p._fnext[n] === 0 ? 1 : 0;"],
    ["a handle", DEC, "handle[i] = tag;", "handle[i] = tag & 0xFFFFF;"],
    ["the next handle of a free row", DEC, "handle[i] = -~tag;", "handle[i] = tag;"],
    ["an owner number", DEC, "uses[i] = tag >>> p._ib;", "uses[i] = tag >>> (p._ib + 1);"],
    ["the next owner number", DEC, "uses[i] = ~tag >>> p._ib;", "uses[i] = (~tag >>> p._ib) - 1;"],
    ["the spare handle", DEC, "0 : ~p._tag[p._spare]", "0 : ~p._tag[p._spare] + 1"],
    ["a link of a list", DEC, "nextFree[i] = p._fnext[n];", "nextFree[i] = p._fprev[n];"],
    ["the bits of the lines", DEC, "lineBits: p._fl,", "lineBits: p._fl >>> 1,"],
    ["the bits of the lists", DEC, "columnBits: p._sl.slice(),", "columnBits: p._sl.slice().fill(0, 3, 4),"],
    ["the heads", DEC, "heads: p._heads.slice(),", "heads: p._heads.slice().reverse(),"],
    ["used for free units", DEC, "usedUnits: pool.usedUnits,", "usedUnits: pool.freeUnits,"],
    ["free units", DEC, "freeUnits: pool.freeUnits,", "freeUnits: pool.usedUnits,"],
    ["live blocks", DEC, "liveBlocks: pool.liveBlocks,", "liveBlocks: count,"],
    ["free blocks", DEC, "freeBlocks: pool.freeBlocks,", "freeBlocks: pool.liveBlocks,"],
    ["the limit as it was made", DEC, "maxBlocks: pool.maxBlocks,", "maxBlocks: nodes / 2 - 1,"],
    ["the length", DEC, "length: pool.length, used", "length: pool.length + 1, used"],
    ["the number of rows", DEC, "rows: nodes - 1,", "rows: nodes,"],
    ["worn rows", DEC, "rowsWorn: p._worn,", "rowsWorn: (p._worn + 1) >> 1,"],
    ["owners per row", DEC, "usesPerRow: MAX_HANDLE >>> p._ib,", "usesPerRow: p._mask,"],
    ["the two refusals", DEC, "typedBytes, noSpace, noBlocks,", "typedBytes, noSpace: noBlocks, noBlocks: noSpace,"],
    ["the size of the table", DEC, "for (const k in PER_LIST) typedBytes += p[k].byteLength;", ""],
    ["a worn row promises a handle", DEC, "handle[i] = -~tag;", "handle[i] = -(~tag || 1);"],
    ["answers -1 not counted", KER, "w.counts[1]++;", ""],
    ["the limit falls with every worn row", ENGINE, "limit -= worn & 1;", "limit -= 1;"],
    ["table: used and free", REN, 'live ? "used" : "free"', 'live ? "free" : "used"'],
    ["table: the row before", REN, '"none" : num(m.before[i])', '"none" : num(m.after[i])'],
    ["strip: text", REN, "used += m.size[i]; blocks++;", "used += m.size[i] + 1; blocks++;"],
    ["strip: a block in the wrong place", REN, "x + m.off[i] * scale, wide", "x + (m.off[i] + 5) * scale, wide"],
    ["strip: used drawn as free", REN, "if (m.live[i] === 1) {\n                    g.f",
        "if (m.live[i] === 0) {\n                    g.f"],
    ["strip: the wrong block framed", REN, "x + m.off[c] * scale", "x + m.off[0] * scale"],
    ["strip: the dot", REN, "(m.off[i] + m.size[i] / 2) * scale", "m.off[i] * scale"],
    ["lists: the columns mirrored", REN, "m.columnBits[l] >>> c & 1", "m.columnBits[l] >>> (31 - c) & 1"],
    ["lists: a click below the last line hits a list", REN, "l >= 0 && l < geom.lines ?", "l >= 0 ?"],
    ["lists: a click left of the cells hits a list", REN, "return c >= 0 && c", "return c"],
    ["lists: the click", REN, "(px - geom.x - lists.gutter) / cw)", "(px - geom.x - lists.gutter) / cw + 1)"],
    ["lists: the wrong list framed", REN, "k % COLUMNS * cw - 1", "(k + 1) % COLUMNS * cw - 1"],
    ["table: the handle of a free row", REN, '"next: " + String(-m.handle[i])', '"next: " + String(-m.uses[i])'],
    ["lists: the number in a cell", REN, "g.fillText(num(held[k]),", "g.fillText(num(held[k] + 1),"],
    ["lists: text", REN, "if (n > 0) some++;", "some++;"],
    ["panel: used and free", REN, '["Units used", num(m.usedUnits)]', '["Units used", num(m.freeUnits)]'],
    ["strip: a number in its block's own colour", REN, "g.fillStyle = m.live[i] === 1 ? colors.onUsed : colors.ink;",
        "g.fillStyle = m.live[i] === 1 ? colors.used : colors.ink;"],
    ["strip: used blocks at a ninth of their height", REN, "g.fillRect(a, y, wide, h);",
        "g.fillRect(a, y, wide, h / 9);"],
    ["strip: holes that hang lower", REN, "hatch(g, a, y, wide, h, colors.hatch);",
        "hatch(g, a, y + 5, wide, h - 5, colors.hatch);"],
    ["strip: the note's number", REN, 'num(m.off.length) + " blocks on "', 'num(m.off.length - 1) + " blocks on "'],
    ["strip: the note is never said", REN, 'if (strip.columns(m, w) === null) return "";', 'if (w > 0) return "";'],
    ["lists: a number in its cell's own colour", REN, "g.fillStyle = colors.onUsed;", "g.fillStyle = colors.used;"],
    ["lists: the bars of a search in another colour", REN,
        "for (const s of geom.steps || []) {\n            g.fillStyle = colors.seen;",
        "for (const s of geom.steps || []) {\n            g.fillStyle = colors.grid;"],
    ["lists: no bar for the last list of a line", REN, "Math.min(s.from * cw, COLUMNS * cw - 3)", "s.from * cw"],
    ["lists: no mark for the keyboard", REN, "if (geom.cursor >= 0) lists.box(", "if (geom.cursor < 0) lists.box("],
    ["lists: the keyboard's mark in the colour of the grid", REN, "geom.cursor, colors.ink, 2)",
        "geom.cursor, colors.grid, 2)"],
    ["buffers: one is missing", REN, "i < put.length; i += 3", "i < put.length - 3; i += 3"],
    ["buffers: one has the width of another", REN, "Math.max(n * scale, 2)",
        "Math.max((n === sizes[1] ? sizes[0] : n) * scale, 2)"],
];
test("T1 reports row numbers that are changed everywhere alike", async () => {
    const other = "((n) => (n === 1 ? 2 : n === 2 ? 1 : n))", at = (a, b) => [DEC, a, b];
    const said = await mustFind(["T1"], [
        at("row[i] = n;", "row[i] = " + other + "(n);"), at("= p._prev[n];", "= " + other + "(p._prev[n]);"),
        at("after[i] = p._next[n];", "after[i] = " + other + "(p._next[n]);"),
        at("nextFree[i] = p._fnext[n];", "nextFree[i] = " + other + "(p._fnext[n]);"),
        at("spareRow: p._spare,", "spareRow: " + other + "(p._spare),"),
        at("heads: p._heads.slice(),", "heads: p._heads.map(" + other + "),"),
    ], (d) => C.checkT1(d));
    assert.match(said, /row in the handle/);
});
test("a crash is no report", async () => {
    const line = "        const at = new Map(), out = new", edits = [[REN, line, "        null.x;\n" + line]];
    await assert.rejects(mustFind(["T1"], edits, (d) => C.checkT1(d)), /a foreign error is not a report/);
});
test("T1 reports every fault planted in the decoder and the pictures", async (t) => {
    for (const [what, file, from, to] of T1_FAULTS) {
        const said = await mustFind(["T1"], [[file, from, to]], (d) => { C.checkT1(d); C.wearLane(d); });
        t.diagnostic(what + " -> " + said);
    }
    t.diagnostic(T1_FAULTS.length + " of " + T1_FAULTS.length + " found");
});

/** A renderer that no longer reads one field: every m.field between its marks becomes a constant. */
function deaf(name, field) {
    const text = readFileSync(join(ROOT, REN), "utf8");
    const open = "//#" + name + "\n", from = text.indexOf(open), to = text.indexOf("//#end", from);
    assert.ok(from >= 0 && to > from, "no marks around " + name);
    const part = text.slice(from, to), use = new RegExp("\\bm\\." + field + "\\b", "g");
    assert.ok((part.match(use) || []).length > 0, name + " never reads " + field);
    const base = C.sample(here)[field]; // the value of the unchanged snapshot, so that only a CHANGE goes unseen
    const fixed = typeof base === "number" ? String(base) : "Int32Array.of(" + base.join() + ")";
    return [REN, part, part.replace(use, fixed)];
}
test("T2 reports every renderer that ignores a declared field", async () => {
    let n = 0;
    for (const name in C.RENDERERS) {
        for (const field of C.RENDERERS[name]) {
            const said = await mustFind(["T2"], [deaf(name, field)], (d) => C.checkT2(d));
            assert.equal(said, "T2: " + name + " ignores " + field);
            n++;
        }
    }
    assert.equal(n, 30);
});

const T3_FAULTS = [
    ["path() skips the first hole of the own list", DEC, "const first = head === 0 ? -1 : look(head, want);",
        "const first = -1;"],
    ["path() skips the walk", DEC, "if (align === 0 && size <= s.freeUnits) {", "if (align < 0) {"],
    ["path() starts the bits one column late", DEC, "s.columnBits[line] & (-2 << own);",
        "s.columnBits[line] & (-4 << own);"],
    ["path() reads the next line for the last list of a line", DEC, "let line = own >>> 5;",
        "let line = (own + 1) >>> 5;"],
    ["path() does not search for more units than the range has", DEC, "if (align === 0 || want <= s.length) {",
        "if (want <= s.length) {"],
    ["path() searches also when so many units cannot be aligned", DEC, "if (align === 0 || want <= s.length) {",
        "if (align === 0 || want > 0) {"],
    ["path() does not try the highest list", DEC, "if (align !== 0) { // the", "if (align < 0) { // the"],
    ["path() forgets the gap", DEC, "s.off[index] + gap);", "s.off[index]);"],
    ["path() counts the words of the last try wrongly", DEC, "s.lineBits === 0 ? 1 : 2;", "1;"],
    ["path() counts two words where no list has a block", DEC, "s.lineBits === 0 ? 1 : 2;", "2;"],
    ["path() draws another first list", DEC, 'steps.push({ kind: "list", list: own });',
        'steps.push({ kind: "list", list: own + 1 });'],
    ["path() draws the wrong first bit", DEC, "line, from: (own & 31) + 1 }", "line, from: own & 31 }"],
    ["path() draws the last list of a line as the next line", DEC, "line, from: (own & 31) + 1 }",
        "line: (own + 1) >>> 5, from: (own + 1) & 31 }"],
    ["path() draws the wrong first line", DEC, '"lines", from: line + 1 }', '"lines", from: line }'],
    ["path() says of every block that it fits", DEC, 'steps.push({ kind: "block", index, fits });',
        'steps.push({ kind: "block", index, fits: true });'],
    ["path() says of every block that it does not fit", DEC, 'steps.push({ kind: "block", index, fits });',
        'steps.push({ kind: "block", index, fits: false });'],
    ["path() draws another list than it takes", DEC, 'steps.push({ kind: "list", list });\n            return',
        'steps.push({ kind: "list", list: list + 1 });\n            return'],
    ["path() leaves out the box of the list it found", DEC, 'steps.push({ kind: "list", list });\n            return',
        "return"],
    ["path() leaves out the box of the last aligned try", DEC,
        'steps.push({ kind: "list", list });\n            const index', "const index"],
    ["path() leaves out both levels of an aligned search", DEC, 'steps.push({ kind: "lines", from: line + 1 });',
        'if (align === 0) steps.push({ kind: "lines", from: line + 1 });',
        [DEC, 'steps.push({ kind: "columns", line, from: 0 });',
            'if (align === 0) steps.push({ kind: "columns", line, from: 0 });']],
    // the counting build then agrees with path(), so only the recount can know better
    ["path() and the allocator both leave out the walk", DEC, "if (align === 0 && size <= s.freeUnits) {",
        "if (align < 0) {", [ENGINE, "if (size <= this._freeUnits) f = this._late(size);", ""]],
    ["path() and the allocator both leave out the last aligned try", DEC, "if (align !== 0) { // the",
        "if (align < 0) { // the", [ENGINE, "f = this._top();", "f = 0;"]],
    ["the stream has other sizes", KER, "st.least + 1 + rand(st)", "st.least + 2 + rand(st)"],
    ["path() ignores the limit", DEC, "if (s.liveBlocks >= s.maxBlocks)", "if (s.liveBlocks > s.maxBlocks)"],
    ["listOf() rounds up", DEC, "size = Math.floor(size / width) - COLUMNS;",
        "size = Math.ceil(size / width) - COLUMNS;"],
    ["the seed is not used", KER, "rng: new Int32Array([seed])",
        "rng: new Int32Array([1 + Math.floor(Math.random() * 1e9)])"],
    ["the stream listens to the answers", KER, "        w.counts[1]++;",
        "        w.counts[1]++; w.stream.owned[slot] = 0;"],
    ["first fit counts one hole too few", FF, "visited: seen.length, index };", "visited: seen.length - 1, index };"],
    ["first fit's list is read in the wrong order", FF, "order[i] = at.get(n);", "order[free - 1 - i] = at.get(n);"],
    ["first fit draws free as used", FF, "live[i] = f.tag[n] > 0 ? 1 : 0;", "live[i] = 1;"],
];
test("T3 reports every fault planted in path(), the stream and first fit", async (t) => {
    for (const [what, file, from, to, ...more] of T3_FAULTS) {
        const said = await mustFind(["T3"], [...COUNT, [file, from, to], ...more],
            (d) => C.checkT3(d, globalThis.liteTlsfDemoVisits));
        t.diagnostic(what + " -> " + said);
        if (/both leave out/.test(what) && more[0][0] === ENGINE) assert.match(said, /^T3: recount: /);
    }
    t.diagnostic(T3_FAULTS.length + " of " + T3_FAULTS.length + " found");
});

const T4_FAULTS = [
    ["no upload", "if (w.data !== null) upload(w.data, pool.offsetOf(h), op[SIZE], w.counts[0]);", ""],
    ["one upload in 64 is left out", "if (w.data !== null) upload(",
        "if (w.data !== null && (w.counts[0] & 63) !== 5) upload("],
    ["upload one unit too far", "upload(w.data, pool.offsetOf(h),", "upload(w.data, pool.offsetOf(h) + 1,"],
    ["upload to the place of an old handle", "upload(w.data, pool.offsetOf(h),",
        "upload(w.data, (w.old ||= []).push(pool.offsetOf(h)) > 1 ? w.old[w.old.length - 2] : 0,"],
    ["growing without the copy", "larger.set(w.data);", ""],
    ["growing copies the new buffer into the old one", "larger.set(w.data);",
        "w.data.set(larger.subarray(0, w.data.length));"],
    ["growing keeps the old buffer", "w.data = larger;", ""],
];
test("T4 reports every fault planted in the uploads and the copy", async (t) => {
    for (const [what, from, to] of T4_FAULTS) {
        const said = await mustFind(["T4"], [[KER, from, to]], (d) => C.checkT4(d));
        t.diagnostic(what + " -> " + said);
    }
    t.diagnostic(T4_FAULTS.length + " of " + T4_FAULTS.length + " found");
});

const T5_FAULTS = [
    ["step", "an object per step", KER, "export function step(w) {\n",
        "export function step(w) {\n    w.last = { op: w.stream.op[0] };\n"],
    ["step", "an object per step that is kept", KER, "export function step(w) {\n",
        "export function step(w) {\n    (w.log ||= []).push({ op: w.stream.op[0] });\n"],
    ["step", "an array per step", KER, "    const op = st.op;\n",
        "    const op = st.op;\n    st.pair = [op[0], op[1]];\n"],
    ["step", "an object with the answer -1", KER, "        w.counts[1]++;\n",
        "        w.counts[1]++;\n        w.last = { h };\n"],
    ["step", "a closure per step", KER, "    w.counts[0]++;\n", "    w.counts[0]++;\n    w.undo = () => slot;\n"],
    ["step", "an object every thousandth step", KER, "    w.counts[0]++;\n",
        "    w.counts[0]++;\n    if (w.counts[0] % 1000 === 0) w.last = { slot };\n"],
    ["visits", "an object per question", DEC, "function checkCall(pool, size, align) {\n",
        "function checkCall(pool, size, align) {\n    pool.asked = { size, align };\n"],
    ["visitsAligned", "an array per question about an aligned request", DEC, "    let looks = 0;\n",
        "    let looks = 0;\n    if (align !== 0) pool.asked = [size, align];\n"],
    ["walks", "a list of the blocks behind the head", DEC, "    let count = 0;\n    for (let n = p._fnext[",
        "    let count = 0;\n    p.seen = [];\n    for (let n = p._fnext["],
    ["pair16", "an object per request of a pair", PAIR, "function count(sums, looks, granted) {\n",
        "function count(sums, looks, granted) {\n    sums.last = { looks, granted };\n"],
    ["fill", "an object per resize", FILL, "if (resize) pool.free(handles[id]);",
        "if (resize) pool.free(handles[id], run.old = { id });"],
    ["fillHalf", "an object per request of a trace", FILL, "const h = pool.alloc(size);",
        "const h = pool.alloc(size);\n        run.last = { h, size };"],
    ["rewind", "a new table per rewind", FILL, "run.handles.fill(0);",
        "run.handles = new Int32Array(run.handles.length);"],
    ["tickHeap", "an object per tick of scene 01", LAB, "    at[CHANGED] = -1;\n    return n;",
        "    at[CHANGED] = -1;\n    s.last = { n };\n    return n;"],
    ["tickSame256", "an object per tick of scene 02", LAB, "for (; i < n; i++) stepPair(pair);\n",
        "for (; i < n; i++) stepPair(pair);\n        s.last = {};\n"],
    ["tickSame4096", "a list per request that is refused", PAIR, "if (!granted) sums[REFUSED]++;",
        "if (!granted) { sums[REFUSED]++; sums.last = [looks]; }"],
    ["tickFull", "an object per tick of scene 03", LAB, "        s.at[0] += i;\n",
        "        s.at[0] += i;\n        s.last = { i };\n"],
];
test("T5 reports every planted allocation", (t) => {
    checkT5(copy([]), "step", "fill"); // the unchanged copy is clean
    for (const [lane, what, file, from, to] of T5_FAULTS) {
        assert.throws(() => checkT5(copy([[file, from, to]]), lane),
            (e) => { t.diagnostic(what + " -> " + e.message); return e.name === "Red"; });
    }
    // so much that the engine collects inside every window: no figure, and no zero either
    const heavy = copy([[KER, "    w.counts[0]++;\n", "    w.counts[0]++;\n    w.big = new Array(200).fill(slot);\n"]]);
    assert.throws(() => checkT5(heavy, "step"), /too few rounds without a collection/);
    t.diagnostic(T5_FAULTS.length + " of " + T5_FAULTS.length + " found");
});

// --- the decoder's guard -------------------------------------------------------------------------
test("the decoder refuses a layout that it does not know", () => {
    const { RangeAllocator, snapshot } = here.decoder;
    const bend = [
        ["no field _next", (p) => { delete p._next; }], ["has a new field extra", (p) => { p.extra = 0; }],
        ["_prev", (p) => { p._prev = p._prev.slice(1); }], ["_tag", (p) => { p._tag = new Float64Array(p._tag); }],
        ["_heads", (p) => { p._heads = new Int32Array(100); }], ["_sl", (p) => { p._sl = new Int32Array(27); }],
        ["row 0", (p) => { p._off[0]++; }], ["no end", (p) => { p._next[1] = 1; }],
        ["_fl is not a whole number", (p) => { p._fl = undefined; }], ["_mask does not", (p) => { p._mask = 1; }],
    ];
    for (const [said, change] of bend) {
        const pool = new RangeAllocator(100, 4);
        snapshot(pool);
        change(pool);
        const right = (e) => /unknown allocator layout/.test(e.message) && e.message.includes(said);
        assert.throws(() => snapshot(pool), right, said);
    }
    for (const x of [null, undefined, {}, new Int32Array(4)]) assert.throws(() => snapshot(x), /not a RangeAllocator/);
});
test("the decoder refuses an instance whose reset() was cut short, until one completes", () => {
    const { RangeAllocator, snapshot } = here.decoder, pool = new RangeAllocator(100, 4);
    const said = /reset\(\) was cut short/;
    pool.alloc(30);
    // cut for real: the store after _mask = 0 throws once
    Object.defineProperty(pool, "_liveBlocks", { configurable: true, enumerable: true, get: () => 1,
        set() { throw new Error("cut"); } });
    assert.throws(() => pool.reset(), /cut/);
    Object.defineProperty(pool, "_liveBlocks", { configurable: true, enumerable: true, writable: true, value: 1 });
    assert.equal(pool._mask, 0);
    assert.throws(() => snapshot(pool), said);
    pool.reset();
    assert.equal(snapshot(pool).freeBlocks, 1);
    pool._mask = 0; // and bent
    assert.throws(() => snapshot(pool), said);
});
/** A pool whose reset() was cut short, as the test above does it for real. */
function torn() {
    const pool = new here.decoder.RangeAllocator(100, 4);
    pool._mask = 0;
    return pool;
}
test("chain() refuses what is no unbroken range", () => {
    const { RangeAllocator, chain } = here.decoder;
    // the rows: 1 is the free range 30 + 70, 2 the block 0 + 10, 3 the block 10 + 20
    const bend = [
        [/no table _off, _next or _tag/, (p) => { p._tag = new Float64Array(p._tag); }],
        [/no table _off, _next or _tag/, (p) => { delete p._next; }],
        [/differ in length/, (p) => { p._tag = p._tag.slice(1); }],
        [/differ in length/, (p) => { p._next = p._next.slice(1); }],
        [/_length is not a whole number/, (p) => { p._length = 100.5; }],
        [/row 0 does not close the range/, (p) => { p._off[0]++; }],
        [/row 0 does not close the range/, (p) => { p._length = 99; }],
        [/does not come back/, (p) => { p._next[1] = 1; }], [/one behind the other/, (p) => { p._off[3] = 40; }],
        [/one behind the other/, (p) => { p._off[2] = 5; }], [/does not come back/, (p) => { p._next[2] = 2 ** 20; }],
        [/neither used nor free/, (p) => { p._tag[3] = 0; }], [/do not fill the range/, (p) => { p._next[0] = 0; }],
        [/reset\(\) was cut short/, (p) => { p._mask = 0; }],
    ];
    for (const [said, change] of bend) {
        const pool = new RangeAllocator(100, 4);
        pool.alloc(10);
        pool.alloc(20);
        assert.deepEqual(chain(pool), { length: 100, off: Int32Array.of(0, 10, 30), size: Int32Array.of(10, 20, 70),
            live: Int32Array.of(1, 1, 0) });
        change(pool);
        assert.throws(() => chain(pool), said);
    }
    for (const x of [null, undefined, 5]) assert.throws(() => chain(x), /not an allocator/);
    assert.deepEqual(chain(new RangeAllocator(0, 1)).off, new Int32Array(0));
});
test("visits() and walks() refuse what alloc refuses", () => {
    const { RangeAllocator, visits, walks, MAX_LENGTH } = here.decoder, pool = new RangeAllocator(100, 4);
    for (const x of [0, -1, 1.5, NaN, "5", undefined, null, MAX_LENGTH + 1, 2 ** 32 + 1]) {
        assert.throws(() => pool.alloc(x), RangeError);
        assert.throws(() => visits(pool, x), RangeError);
        assert.throws(() => walks(pool, x), RangeError);
    }
    for (const x of [-1, 1.5, NaN, "5", null, MAX_LENGTH + 1]) assert.throws(() => visits(pool, 5, x), RangeError);
    assert.equal(visits(pool, MAX_LENGTH, MAX_LENGTH), 1); // only the last try: the head of the highest list
    for (const f of [visits, walks]) {
        assert.throws(() => f({}, 5), /not a RangeAllocator/);
        assert.throws(() => f(torn(), 5), /cut short/);
    }
});
test("a renderer refuses a snapshot without its fields", () => {
    const good = C.sample(here);
    for (const name in C.RENDERERS) {
        for (const f of C.RENDERERS[name]) {
            const { [f]: gone, ...rest } = good;
            assert.throws(() => here.renderers[name].model(rest), new RegExp("no field " + f));
        }
    }
    assert.throws(() => here.renderers.strip.model({ ...good, size: good.size.slice(1) }), /wrong length/);
    assert.throws(() => here.renderers.strip.model({ ...good, length: null }), /whole number/);
});
test("drawing by pixel column keeps every unit", () => {
    const { decoder: D, kernels: K, renderers: R } = here;
    const w = K.createWorld(new D.RangeAllocator(9000, 900), K.createStream(9, 900, 4), false);
    for (let i = 0; i < 4000; i++) K.step(w);
    const s = D.snapshot(w.pool), m = R.strip.model(s), c = R.strip.columns(m, 333.5);
    assert.ok(c !== null && c.used.length === 333);
    assert.ok(Math.abs(c.used.reduce((a, b) => a + b, 0) - s.usedUnits) < 1e-6);
    assert.ok(c.used.every((u) => u >= 0 && u <= c.per + 1e-9));
    assert.equal(R.strip.columns(m, 4 * m.off.length), null);
});

// --- the parts of the lab that have no page ------------------------------------------------------
test("S1: visits() and walks() agree with a recount, with path() and with the counting build", async (t) => {
    const d = await load(copy(COUNT)), visits = globalThis.liteTlsfDemoVisits;
    t.diagnostic("met: " + JSON.stringify(C.checkS1(d, visits)));
    assert.ok(visits.blocks > 0, "the counting build counted nothing");
    C.checkS1(here, null);
});
test("S2: both sides of the pair play the same requests, and every count is right", (t) => {
    t.diagnostic(JSON.stringify(C.checkS2(here)));
});
test("S3: fills.json holds the recorded numbers, and both builds come to them again", async (t) => {
    t.diagnostic(JSON.stringify(await C.checkS3(here)));
});
test("S4: what the page says about each trace follows from the numbers", (t) => {
    t.diagnostic(JSON.stringify(C.checkS4(here)));
});
test("S5: HalfFit is Tlsf.js with three edits, and differs where it must by hand", () => C.checkS5(here));
test("S6: the four mistakes end as worked out by hand", () => { assert.equal(C.checkS6(here), 4); });

const TRACES = join(ROOT, "benchmark/traces"), LOADER = "benchmark/Traces.mjs";
/** Is benchmark/traces there? If not, says loudly what is left out. A folder with wrong files is not absent. */
function traces(t) {
    if (existsSync(TRACES)) return true;
    const said = "NOT CHECKED: there is no folder benchmark/traces, so demo/fills.json was not made again";
    console.error("\n*** " + said + " ***\n");
    t.skip(said);
    return false;
}
test("S3: all 40 seeds again, and fills.json is what make-fills.mjs makes of the traces", async (t) => {
    if (!traces(t)) return;
    const { loadTrace } = await import(pathToFileURL(join(ROOT, LOADER)).href);
    assert.equal(await C.checkMade(here, loadTrace), 320);
});
/** make-fills.mjs --check in a copy: { status, said }. */
function remake(base) {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("make-fills.mjs", base)), "--check"],
        { encoding: "utf8" });
    return { status: r.status, said: r.stdout + r.stderr };
}
const folderOf = (base) => fileURLToPath(new URL("../benchmark/traces", base));
test("make-fills.mjs --check tells no folder of traces from a wrong one", (t) => {
    const base = copy([[MAKES], [LOADER]]), dir = folderOf(base);
    const none = remake(base);
    assert.equal(none.status, 3, none.said);
    assert.match(none.said, /there is no folder benchmark\/traces/);
    mkdirSync(dir);
    const empty = remake(base);
    assert.ok(empty.status !== 0 && empty.status !== 3 && /MANIFEST\.json/.test(empty.said), empty.said);
    if (!traces(t)) return;
    writeFileSync(join(dir, "MANIFEST.json"), readFileSync(join(TRACES, "MANIFEST.json")));
    const packed = readFileSync(join(TRACES, "phase-6M.json.br"));
    packed[1000] ^= 1;
    writeFileSync(join(dir, "phase-6M.json.br"), packed);
    const wrong = remake(base);
    assert.ok(wrong.status !== 0 && wrong.status !== 3 && /not the one in the manifest/.test(wrong.said), wrong.said);
});
/**
 * Both programs, started through a linked folder: each has to see that it is the one that was started. A copy without
 * benchmark/traces, and a port that is no port, so nothing is made and no server is left running.
 */
function checkLinks(d) {
    const link = join(TMP, "link" + (++copies));
    symlinkSync(fileURLToPath(new URL("../", d.base)), link);
    for (const [file, arg, status, said] of [["make-fills.mjs", "--check", 3, /no folder benchmark\/traces/],
        ["serve.mjs", "x", 2, /bad port/]]) {
        const r = spawnSync(process.execPath, [join(link, "demo", file), arg], { encoding: "utf8", timeout: 20000 });
        if (r.status !== status || !said.test(r.stderr)) throw new C.Red("links", file + " through a link ended with "
            + r.status + " and said \"" + r.stdout + r.stderr + "\"");
    }
}
const LINK_FAULTS = [
    ["make-fills.mjs compares the path as it was given", MAKES, "realpathSync(path) === realpathSync(", "path === ("],
    ["serve.mjs compares the path as it was given", SERVE, "realpathSync(path) === realpathSync(", "path === ("],
];
test("make-fills.mjs and serve.mjs do their work when they are started through a link", async (t) => {
    checkLinks({ base: copy([[MAKES], [SERVE]]) });
    for (const [what, file, from, to] of LINK_FAULTS) {
        t.diagnostic(what + " -> " + await mustFind(["links"], [[MAKES], [SERVE], [file, from, to]], checkLinks));
    }
    t.diagnostic(LINK_FAULTS.length + " of " + LINK_FAULTS.length + " found");
});
/** make-fills.mjs in a copy, never here: a wrong argument makes nothing, and no argument writes the file. */
function checkMakes(d, withTraces) {
    const main = fileURLToPath(new URL("make-fills.mjs", d.base)), file = fileURLToPath(new URL("fills.json", d.base));
    assert.ok(main.startsWith(TMP + sep), "this check writes, so it runs in a copy only");
    const start = (...args) => {
        const r = spawnSync(process.execPath, [main, ...args], { encoding: "utf8", timeout: 60000 });
        return { status: r.status, said: r.stdout + r.stderr };
    };
    const is = (what, got, want) => {
        if (got !== want) throw new C.Red("makes", what + " is " + got + ", should be " + want);
    };
    writeFileSync(file, "old");
    for (const args of [["--chek"], ["--check", "again"], [""]]) {
        const { status, said } = start(...args);
        is("the end with " + JSON.stringify(args), status + " " + /^usage: /.test(said), "64 true");
    }
    is("the file after wrong arguments", readFileSync(file, "utf8"), "old");
    if (!withTraces) return;
    symlinkSync(TRACES, folderOf(d.base));
    const { status, said } = start();
    is("the end without arguments", status + " " + /wrote demo\/fills\.json/.test(said), "0 true");
    is("the file is the one in demo/", readFileSync(file, "utf8") === readFileSync(join(ROOT, FILLS), "utf8"), true);
}
const MAKES_FAULTS = [
    ["a wrong argument is not refused", "args[0] !== \"--check\"", "args[0] === \"--help\""],
    ["two arguments are not refused", "args.length > 1 || (", "("],
    ["nothing is written", "        writeFileSync(FILE, text);\n", ""],
];
test("make-fills.mjs writes its file, and refuses a wrong argument", async (t) => {
    const all = traces(t);
    checkMakes({ base: copy([[MAKES], [LOADER]]) }, all);
    const faults = all ? MAKES_FAULTS : MAKES_FAULTS.slice(0, 2);
    for (const [what, from, to] of faults) {
        const said = await mustFind(["makes"], [[LOADER], [MAKES, from, to]], (d) => checkMakes(d, all));
        t.diagnostic(what + " -> " + said);
    }
    t.diagnostic(faults.length + " of " + MAKES_FAULTS.length + " found");
});
test("make-fills.mjs --check: 0 for the file as it is, 1 for one changed number", (t) => {
    if (!traces(t)) return;
    const good = copy([[MAKES], [LOADER]]);
    const bad = copy([[MAKES], [LOADER], [FILLS, "1568188,1569617", "1568189,1569617"]]);
    for (const base of [good, bad]) symlinkSync(TRACES, folderOf(base));
    const a = remake(good), b = remake(bad);
    assert.equal(a.status, 0, a.said);
    assert.equal(b.status, 1, b.said);
    const lines = readFileSync(join(ROOT, FILLS), "utf8").split("\n");
    const line = lines.findIndex((l) => l.includes("1568188,1569617")) + 1;
    assert.match(a.said, /demo\/fills\.json is what this program makes/);
    assert.match(b.said, new RegExp("first difference in line " + line + "\\b"));
});

const NO_WALK = [[DEC, "return looks + behindHead(pool, own, size);", "return looks;"],
    [DEC, "if (align === 0 && size <= s.freeUnits) {", "if (align < 0) {"],
    [ENGINE, "if (size <= this._freeUnits) f = this._late(size);", ""]];
const NO_TOP = [[DEC, "return pool._fl === 0 ? looks : looks + 1;", "return looks;"],
    [DEC, "if (align !== 0) { // the", "if (align < 0) { // the"], [ENGINE, "f = this._top();", "f = 0;"]];
/** Per check: [what, ...edits]. */
const S_FAULTS = {
    S1: [
        ["visits() leaves out the walk", NO_WALK[0]],
        ["visits() puts the length test on alloc too", [DEC, "if (align === 0 || size <= pool._length - (align - 1)) {",
            "if (size <= pool._length - Math.max(align - 1, 0)) {"]],
        ["visits() puts the length test one unit too low", [DEC, "if (align === 0 || size <= pool._length - (align "
            + "- 1)) {",
            "if (align === 0 || size < pool._length - (align - 1)) {"]],
        ["the walk does not stop at a block that fits", [DEC, "if (sizeNow(p, n) >= size) break;", ""]],
        ["the own list counts as one above", [DEC, "(-2 << list)) !== 0", "(-1 << list)) !== 0"]],
        ["the last aligned try is not counted", NO_TOP[0]],
        ["the last aligned try counts where nothing is free", [DEC, "return pool._fl === 0 ? looks : looks + 1;",
            "return looks + 1;"]],
        ["visits() ignores the limit", [DEC, "    if (pool._liveBlocks >= pool._maxBlocks) return 0;\n", ""]],
        ["walks() ignores the limit", [DEC, "pool._liveBlocks >= pool._maxBlocks || anyAbove(pool, own)",
            "anyAbove(pool, own)"]],
        ["walks() counts where a higher list has a block", [DEC,
            "pool._liveBlocks >= pool._maxBlocks || anyAbove(pool, own)", "pool._liveBlocks >= pool._maxBlocks"]],
        ["walks() counts behind a head that fits", [DEC, "return head !== 0 && sizeNow(pool, head) >= size ? 0 : ",
            "return "]],
        ["visits() asks the allocator's own search", [DEC, "    let looks = 0;\n",
            "    let looks = 0;\n    pool._find(size);\n"]],
        ["the wrong own list", [DEC, "(size >>> (line - 1));", "(size >>> line);"]],
        ["visits(), path() and the allocator all leave out the walk", ...NO_WALK],
        ["visits(), path() and the allocator all leave out the last aligned try", ...NO_TOP],
        ["chain(): used and free", [DEC, "live[i] = tag[n] > 0 ? 1 : 0;", "live[i] = tag[n] > 0 ? 0 : 1;"]],
        ["chain(): one size", [DEC, "size[i] = end - off[i];", "size[i] = end - off[i] - (i === 3 ? 1 : 0);"]],
        ["chain(): the length", [DEC, "return { length, off, size, live };",
            "return { length: length + 1, off, size, live };"]],
    ],
    S2: [
        ["two different streams", [PAIR, "createWorld(new FirstFit(length, slots), stream, false)",
            "createWorld(new FirstFit(length, slots), createStream(seed + 1, slots, SIZE_BITS, 0, true), false)"]],
        ["the looks are worked out after the call", [PAIR, "    const looks = visits(",
            "    applyOp(tlsf);\n    const looks = visits("], [PAIR, "    applyOp(tlsf);\n    const before",
            "    const before"]],
        ["the looks of first fit are read after its call", [PAIR,
            "    const before = first.pool.visited;\n    applyOp(first);\n",
            "    applyOp(first);\n    const before = first.pool.visited;\n"]],
        ["blocks held by one side never become fewer", [PAIR, "bothCounts[HELD_APART]--;", ";"]],
        ["more than two is counted from two", [PAIR, "if (looks > 2) sums", "if (looks > 1) sums"]],
        ["the most is the last", [PAIR, "if (looks > sums[MOST]) sums", "sums"]],
        ["the sum misses refused requests", [PAIR, "sums[SUM] += looks;", "sums[SUM] += granted ? looks : 0;"]],
        ["the refusals of the other side", [PAIR, "count(pair.tlsfCounts, looks, ours);",
            "count(pair.tlsfCounts, looks, theirs);"]],
        ["every request walks", [PAIR, "op[SIZE]) > 0) pair", "op[SIZE]) >= 0) pair"]],
        ["a request that both refuse counts as one side", [PAIR, "    if (ours !== theirs) {\n",
            "    if (!ours || !theirs) {\n"]],
        ["another length", [PAIR, "const length = PER_SLOT * slots;", "const length = PER_SLOT * slots + 1;"]],
        ["another limit for first fit", [PAIR, "new FirstFit(length, slots)", "new FirstFit(length, slots + 1)"]],
        ["the plain stream leaves out a draw", [KER, "const align = STRIDES[rand(st) & 7];",
            "const align = st.plain ? 1 : STRIDES[rand(st) & 7];"]],
        ["the plain stream has aligned requests", [KER, "if (!st.plain) {", "if (st.plain !== null) {"]],
    ],
    S3: [
        ["a resize frees the old block first", ...[["const h = pool.alloc(size);",
            "if (resize) pool.free(handles[id]);\n        const h = pool.alloc(size);"],
        ["        if (resize) pool.free(handles[id]);\n        else run.ids", "        if (!resize) run.ids"]]
            .map((e) => [FILL, ...e])],
        ["a trace without an op is not at its end after a rewind", [FILL,
            "run.refused = 0;\n    run.done = run.ops.length === 0;",
            "run.refused = 0;\n    run.done = false;"]],
        ["the curve is one request late", [FILL, "run.curve[run.count] = run.live;\n            run.refused",
            "run.curve[run.count] = run.live;\n            run.refused"], [FILL,
            "        run.curve[run.count] = run.live;\n        run.count++;",
            "        run.count++;\n        run.curve[run.count] = run.live;"]],
        ["the end mark is missing", [FILL, "run.curve[run.count] = run.live;\n            run.refused",
            "run.refused"]],
        ["a resize adds its size and forgets the old one", [FILL, "run.live += size - sizes[id];",
            "run.live += size;"]],
        ["the answer -2 is taken for a refusal", [FILL, "if (h === NO_SPACE) {", "if (h < 0) {"]],
        ["a finished run goes on", [FILL, "if (run.done) return false;", "if (run.done) return run.at++ < 0;"]],
        ["a rewind keeps the sizes", [FILL, "    run.sizes.fill(0);\n", ""]],
        ["a rewind keeps the curve", [FILL, "    run.curve.fill(0);\n", ""]],
        ["why() names the last free range as the largest", [FILL, "if (c.size[i] > largest) largest", "largest"]],
        ["why() counts used units", [FILL, "        if (c.live[i] === 1) continue;\n        freeRanges++;",
            "        if (c.live[i] === 0) freeRanges++;"]],
        ["why() gives each build the list of the other", [FILL, "list: half ? half", "list: !half ? half"]],
        ["one number of the table", [FILLS, "1568188,1569617", "1568189,1569617"]],
        ["another label", [FILLS, '"label": "sizes measured, order assumed"', '"label": "measured"']],
        ["another number of blocks", [FILLS, '"plannedLive": 5494', '"plannedLive": 5495']],
        ["the traces in another order", ...[["msg", "grow", 262144], ["grow", "msg", 1048576]].map(
            ([was, is, length]) => [FILLS, '"name": "' + was + '",\n   "label": "synthetic",\n   "length": ' + length,
                '"name": "' + is + '",\n   "label": "synthetic",\n   "length": ' + length])],
    ],
    made: [
        ["the two builds are swapped", [MAKES, "a = play(classes.engine, t, s.ops), b = play(classes.half, t, s.ops);",
            "a = play(classes.half, t, s.ops), b = play(classes.engine, t, s.ops);"]],
        ["the ops are cut one request early", [MAKES, "cut = Math.max(a.at, b.at);",
            "cut = Math.max(a.at, b.at) - 1;"]],
        ["the ops end at the first refusal of the two", [MAKES, "cut = Math.max(a.at, b.at);",
            "cut = Math.min(a.at, b.at);"]],
        ["the ops of another seed", [MAKES, "t.seeds[0].ops.subarray", "t.seeds[1].ops.subarray"]],
        ["the blocks of the first seed only", [MAKES, "plannedLive: t.plannedLive, seeds",
            "plannedLive: t.seeds[0].peakBlocks, seeds"]],
        ["a resize frees the old block first", [MAKES]],
    ],
};
S_FAULTS.made.at(-1).push(...S_FAULTS.S3[0].slice(1));
/** One list of numbers of fills.json as an edit: every number becomes f(number, i). */
function numbers(trace, field, f) {
    const text = readFileSync(join(ROOT, FILLS), "utf8"), at = text.indexOf('"' + field + '": [',
        text.indexOf('"name": "' + trace + '"')), from = text.indexOf("[", at) + 1, to = text.indexOf("]", from);
    const list = text.slice(from, to);
    return [FILLS, list, JSON.parse("[" + list + "]").map(f).join()];
}
const table = (name) => JSON.parse(readFileSync(join(ROOT, FILLS), "utf8")).traces.find((t) => t.name === name);
S_FAULTS.S4 = [
    ["on grow HalfFit becomes worse by a point", numbers("grow", "half", (x) => x - 10486)],
    ["on grow HalfFit becomes better by a point", numbers("grow", "half", (x) => x + 10486)],
    ["on nodeperf HalfFit is as good as lite-tlsf", numbers("nodeperf", "half", (x, i) => table("nodeperf").engine[i]
        + i % 3 - 1)],
    ["on msg HalfFit is better", numbers("msg", "half", (x) => x + 10000)],
    ["two names are swapped", ...S_FAULTS.S3.at(-1).slice(1)],
];
S_FAULTS.S5 = [
    ["the edit for the sizes below 32 is lost", [HALF, '    ["    if (size < 32) return size;\\n", ""],\n', ""]],
    ["the edit for the lines is lost", [HALF, '    ["const ROWS = 26;", "const ROWS = 30;"],', "    "]],
    ["the edit for the list is lost", [HALF,
        '    ["return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);", "return f << 5;"],\n', ""]],
    ["an edit may match twice", [HALF, "if (hits !== 1) throw", "if (hits < 1) throw"]],
    ["an edit may match nowhere", [HALF, "if (hits !== 1) throw", "if (hits > 1) throw"]],
    ["the list of a size ends one too late", [HALF, "return [lo, 2 * lo - 1];", "return [lo, 2 * lo];"]],
    ["every build is called HalfFit", [HALF, "return built.has(Class);", "return built !== Class;"]],
];
S_FAULTS.S6 = [
    ["the library gives a row the same handle again", [ENGINE, "} else ended = ~(ended + this._mask + 1);",
        "} else ended = ~ended;"]],
    ["the library does not test whether a handle is live", [ENGINE, "if (this._tag[n] === handle) return n;",
        "return n;"]],
    ["the library counts something before it refuses", [ENGINE, "    return throwHandle(this, op, handle);",
        "    this._freeUnits--;\n        return throwHandle(this, op, handle);"]],
    ["the write stays inside A", [BREAK, "written = 20;", "written = 16;"]],
    ["the changed bytes are not compared", [BREAK, "if (bytesAfter[i] !== bytesBefore[i]) changed++;", "changed++;"]],
    ["the lost units are those of the caller's own block", [BREAK, "lost = second.sizeOf(theirs)",
        "lost = first.sizeOf(mine)"]],
    ["the wrong block is called live", [BREAK,
        '"pool.isLive(b)", () => pool.isLive(b)).value;\n    return { calls, snap, a',
        '"pool.isLive(b)", () => pool.isLive(a)).value;\n    return { calls, snap, a']],
    ["an error is written down as no error", [BREAK, "error, threw: true });", "error, threw: false });"]],
    ["the wrong instance is shown", [BREAK, "const snap = snapshot(second);", "const snap = snapshot(first);"]],
    ["the instance is shown before free(b)", [BREAK, "return { calls, snap: snapshot(pool), a, b, written",
        "return { calls, snap: before, a, b, written"]],
];
const S_JUDGE = { S1: (d) => C.checkS1(d, globalThis.liteTlsfDemoVisits), S2: (d) => C.checkS2(d),
    S3: (d) => C.checkS3(d), S4: (d) => C.checkS4(d), S5: (d) => C.checkS5(d), S6: (d) => C.checkS6(d) };
for (const name in S_JUDGE) {
    test(name + " reports every fault planted for it", async (t) => {
        for (const [what, ...edits] of S_FAULTS[name]) {
            // all three agree then, so only the recount can know better: the cases by hand are left out
            const alone = /^visits\(\), path\(\) and the allocator/.test(what);
            const said = await mustFind([name], [...(name === "S1" ? COUNT : []), ...edits], alone
                ? (d) => C.checkS1(d, globalThis.liteTlsfDemoVisits, false) : S_JUDGE[name]);
            t.diagnostic(what + " -> " + said.slice(0, 300));
            if (alone) assert.match(said, /^S1: recount: /);
        }
        t.diagnostic(S_FAULTS[name].length + " of " + S_FAULTS[name].length + " found");
    });
}
test("S3 reports every fault planted in make-fills.mjs, on the first four seeds", async (t) => {
    if (!traces(t)) return;
    const { loadTrace } = await import(pathToFileURL(join(ROOT, LOADER)).href);
    await C.checkMade(await load(copy([[MAKES]])), loadTrace, 4); // the unchanged copy passes
    for (const [what, ...edits] of S_FAULTS.made) {
        const said = await mustFind(["S3"], edits, (d) => C.checkMade(d, loadTrace, 4));
        t.diagnostic(what + " -> " + said.slice(0, 300));
    }
    t.diagnostic(S_FAULTS.made.length + " of " + S_FAULTS.made.length + " found");
});

// --- the lesson ----------------------------------------------------------------------------------
const { STEPS } = Lesson;
/** Runs actions of a step, returns the state and the last sentence. */
function play(id, ...ids) {
    const st = STEPS[id - 1], s = st.start();
    let said = "";
    for (const a of ids) {
        const action = st.actions.find((x) => x.id === a);
        assert.ok(action.needs === undefined || action.needs(s), "step " + id + ": " + a + " is switched off");
        said = Lesson.say(st, s, action.run(s));
    }
    return { s, f: s.facts, said, right: st.guess.right(s.facts) };
}
function has(facts, want) { for (const k in want) assert.equal(facts[k], want[k], k); }

test("lesson 1: one buffer is one thing to bind", () => {
    const five = play(1, "few");
    has(five.f, { buffersEach: 5, bindsEach: 5, buffersOne: 1, bindsOne: 1, drawsEach: 5, drawsOne: 5 });
    const many = play(1, "many");
    has(many.f, { buffersEach: 200, bindsEach: 200, buffersOne: 1, bindsOne: 1, drawsEach: 200, drawsOne: 200 });
    assert.equal(many.right, 0);
    assert.deepEqual(many.s.view.counters.rows.map((r) => r.slice(1)), [["200", "1"], ["200", "1"], ["200", "200"]]);
    assert.equal(many.s.view.strips[0].snap.liveBlocks, 200);
});
test("lesson 2: the allocator never touches the range", () => {
    const { f, right } = play(2, "note", "load");
    has(f, { given: 2, first: 0, second: 120, third: 180, touched: 0 });
    assert.equal(right, 1);
});
test("lesson 3: free is not the same as one free range", () => {
    has(play(3).f, { free: 100, holes: 2, hole: 50 });
    const { f, said, right } = play(3, "big");
    has(f, { asked: 60, answer: -1, free: 100, largest: 50 });
    assert.equal(right, 1);
    assert.match(said, /^No\. alloc\(60\) answered -1, which means no space\. 100 units are free in all, but the /);
    assert.match(said, /largest hole has 50, and a block has to lie in one piece/);
    const small = play(3, "small");
    assert.ok(small.f.answer > 0 && small.f.free === 50);
    assert.match(play(3, "small", "big").said, /Only 50 units are free now, fewer than asked for\.$/);
});
test("lesson 4: the neighbours are joined", () => {
    const { s, f, right, said } = play(4, "free");
    has(f, { holesBefore: 2, holesAfter: 1, largest: 160 });
    const { row } = STEPS[3].start().view.table.snap; // the hole, the block between, the other hole
    has(f, { rowBefore: row[0], row: row[1], rowAfter: row[2] });
    assert.equal(right, 0);
    assert.match(said, /2 holes and the block became 1 hole of 160 units/);
    assert.equal(s.view.table.snap.row.length, 1);
    assert.equal(play(4, "ask").f.answer, -1);
    assert.ok(play(4, "free", "ask").f.answer > 0);
    assert.match(play(4, "free", "ask", "ask", "ask").said, /Only 40 units are free now, fewer than asked for\.$/);
});
test("lesson 5: first fit looks at every hole, the allocator at one", () => {
    const five = play(5, "next", "next", "next", "next", "next", "next");
    has(five.f, { ffVisited: 6, poolVisited: 1, looked: 6 });
    assert.equal(five.right, -1); // the question is about the long one
    const many = play(5, "many");
    has(many.f, { ffVisited: 501, poolVisited: 1 });
    assert.equal(many.right, 2);
    assert.deepEqual(many.s.view.counters.rows[0].slice(1), ["501", "1"]);
    assert.equal(many.s.view.strips[0].seen.length, 501);
});
test("lesson 6: listOf and sizesOf are the allocator's own, for every size on the slider", () => {
    const { listOf, sizesOf, snapshot, RangeAllocator } = here.decoder, st = STEPS[5];
    for (let n = 1; n <= st.slider.max + 1; n++) {
        const { list } = Lesson.listByLibrary(n), [low, high] = sizesOf(list);
        assert.equal(listOf(n), list, "size " + n);
        assert.ok(low <= n && n <= high, "size " + n + " in " + low + " .. " + high);
        assert.equal(Lesson.listByLibrary(low).list, list);
        assert.equal(Lesson.listByLibrary(high).list, list);
        assert.notEqual(Lesson.listByLibrary(high + 1).list, list);
    }
    for (let k = 12; k < 30; k++) {
        for (const n of [2 ** k - 1, 2 ** k, 2 ** k + 1]) {
            assert.equal(snapshot(new RangeAllocator(n, 1)).heads.findIndex((r) => r !== 0), listOf(n), "size " + n);
        }
    }
    const { f, right } = play(6, "pair");
    has(f, { sameList: true, low: 992, high: 1007, single: 63, lines: 8 });
    assert.equal(right, 0);
    const s = st.start();
    assert.match(Lesson.say(st, s, st.slide(s, 20)),
        /^A hole of 20 units: the line that starts at 0, column 20\. This list takes only/);
    assert.equal(st.slide(s, 63), "alone");
    assert.match(Lesson.say(st, s, st.slide(s, 64)), /at 64, column 0\. This list takes the sizes 64 to 65\./);
    has(s.facts, { line: 2, column: 0, lineFrom: 64, low: 64, high: 65 });
});
test("lesson 7: two levels of bits", () => {
    const { s, f, right } = play(7, "find");
    has(f, { want: 100, taken: 300, passed: 50, words: 3 });
    assert.equal(right, 1);
    const st = STEPS[6], { listOf } = here.decoder;
    const told = (name) => { assert.ok(Lesson.say(st, s, name).length > 0); return name; };
    assert.equal(told(st.toggle(s, listOf(300))), "removed");
    assert.equal(st.actions[0].run(s), "found");
    assert.equal(s.facts.taken, 1000);
    st.toggle(s, listOf(1000));
    assert.equal(told(st.actions[0].run(s)), "none");
    assert.equal(st.guess.right(s.facts), -1);
    assert.equal(told(st.toggle(s, listOf(100))), "added");
    assert.equal(told(st.actions[0].run(s)), "own");
    has(s.facts, { taken: 100, words: 0 });
    st.toggle(s, listOf(40));
    st.toggle(s, listOf(100));
    assert.equal(s.facts.holes, 0);
    assert.equal(st.toggle(s, 0), null); // there is no hole of 0 units
});
test("lesson 8: a hidden hole is found, and a no is certain", () => {
    const first = play(8, "ask");
    assert.ok(first.f.answer > 0);
    assert.equal(first.f.visited, 5);
    assert.equal(first.right, 0);
    const second = play(8, "ask", "ask");
    has(second.f, { answer: -1, visited: 4, largest: 128 });
    assert.match(second.said, /^Now alloc says no: you asked for 130 units again, and the answer is -1, /);
    assert.match(second.said, / The hole of 131 is in use now\. .* looked at 4 holes, .* the largest has 128 units\./);
    assert.ok(!Array.from(second.s.view.strips[0].snap.size).includes(131));
    assert.match(first.said, /^Yes\. .* It looked at 5 holes in all/);
    // what the first text claims about the picture: the four small ones stand before the large one, and nothing else is
    // free
    const start = STEPS[7].start(), { snap, target } = start.view.lists, chain = [];
    for (let r = snap.heads[target]; r !== 0; r = snap.nextFree[snap.row.indexOf(r)]) {
        chain.push(snap.size[snap.row.indexOf(r)]);
    }
    assert.deepEqual(chain, [128, 128, 128, 128, 131]);
    assert.equal(snap.freeBlocks, 5);
    assert.equal(snap.size[snap.live.indexOf(0)], 131, "the first free range, and the last of its list");
});
test("lesson 9: old handles are refused, and a row wears out", () => {
    assert.match(play(9, "twice").said, /refused: ".*not a live handle/);
    const stale = play(9, "stale");
    has(stale.f, { samePlace: true, newOwnerLives: true });
    assert.equal(stale.right, 1);
    assert.deepEqual([stale.f.fresh, stale.f.handle].map((h) => stale.s.pool.isLive(h)), [true, false]);
    const { f, s } = play(9, "wear");
    has(f, { owners: 16383, answer: -2, limit: 32767, limitAfter: 32766, free: 1, firstRefused: true });
    assert.equal(s.view.table.snap.rowsWorn, 1);
});
test("lesson 10: two budgets", () => {
    has(play(10, "range").f, { answer: -1, live: 4, free: 0 });
    const table = play(10, "table");
    has(table.f, { answer: -2, live: 8, free: 56 });
    assert.equal(table.right, 0);
    const grown = play(10, "range", "grow");
    has(grown.f, { moved: 0, kept: 4, place: 64 });
    assert.ok(grown.f.answer > 0);
    has(play(10, "table", "grow").f, { moved: 0, kept: 8, answer: -2 });
});
test("lesson: what a picture marks is what the sentence speaks of", () => {
    const { listOf } = here.decoder;
    /** The block that the k-th strip of the last action frames. */
    const marked = (p, k = 0) => {
        const { snap, changed } = p.s.view.strips[k];
        assert.ok(changed >= 0, "nothing is marked");
        return { off: snap.off[changed], size: snap.size[changed], live: snap.live[changed], snap, changed };
    };
    has(marked(play(2, "load")), { off: 180, size: 240, live: 1 });
    has(marked(play(3, "small")), { off: play(3, "small").f.place, size: 50, live: 1 });
    assert.equal(play(3, "big").s.view.strips[0].changed, -1);
    has(marked(play(4, "free")), { off: 0, size: 160, live: 0 });
    for (const k of [0, 1]) has(marked(play(5, "many"), k), { size: 12, live: 0 });
    assert.equal(play(5, "next").s.view.strips[0].seen.length, 1);
    const pair = play(6, "pair").s.view.lists;
    assert.ok(pair.target === listOf(1005) && pair.snap.heads[pair.target] !== 0);
    const found = play(7, "find");
    has(marked(found), { size: 300, live: 0 });
    assert.equal(found.s.view.lists.target, listOf(300));
    assert.equal(found.s.view.lists.steps[0].list, listOf(100));
    const hidden = play(8, "ask");
    has(marked(hidden), { size: 131, live: 0 });
    assert.equal(hidden.s.view.lists.target, listOf(130));
    assert.equal(new Set(hidden.s.view.strips[0].seen).size, 5);
    assert.equal(STEPS[7].start().view.lists.target, listOf(130));
    const twice = marked(play(9, "twice"));
    has(twice, { off: 40, live: 0 });
    has(marked(play(9, "stale")), { off: 40, live: 1 });
    const worn = marked(play(9, "wear"));
    has(worn, { size: 1, live: 0 });
    assert.equal(worn.snap.uses[worn.changed], 0);
    has(marked(play(10, "range", "grow")), { off: 64, live: 1 });
});
test("the allocator keeps what the lesson leans on", () => {
    const { RangeAllocator } = here.decoder, pool = new RangeAllocator(100, 4);
    const hs = [10, 20, 30].map((n) => pool.alloc(n));
    for (const x of [0, -1, NaN, 1.5, undefined, "18", hs[0] + 1e9]) {
        assert.equal(pool.isLive(x), false);
        assert.throws(() => pool.free(x), RangeError);
        assert.throws(() => pool.offsetOf(x), RangeError);
    }
    for (const x of [0, -1, NaN, 1.5, 2 ** 31]) assert.throws(() => pool.alloc(x), RangeError);
    assert.throws(() => pool.grow(99), RangeError);
    pool.reset();
    assert.deepEqual([pool.liveBlocks, pool.freeUnits, pool.freeBlocks], [0, 100, 1]);
    for (const h of hs) assert.equal(pool.isLive(h), false);
});
test("lesson: no text holds a digit, and every slot of a line that is said has a fact", () => {
    assert.deepEqual(STEPS.map((s) => s.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const st of STEPS) {
        const options = st.guess.options.filter((o) => typeof o === "string");
        const texts = [st.short, st.question, st.lead, st.guess.ask, st.remember, ...options,
            ...st.actions.map((a) => a.label), ...Object.values(st.lines)];
        for (const t of texts) assert.ok(!/[0-9]/.test(t), "step " + st.id + ": a number that is no fact: " + t);
        const s = st.start();
        const first = [st.lead, st.guess.ask, ...options, ...st.actions.map((a) => a.label)];
        for (const t of first) assert.ok(Lesson.fill(t, s.facts).length > 0);
    }
    const code = readFileSync(join(ROOT, "demo/lesson.mjs"), "utf8")
        .replace(/\/\*[^]*?\*\//g, "").replace(/\/\/ .*/g, "");
    for (const [t] of code.matchAll(/"[^"\n]*"/g)) assert.ok(!/[0-9]/.test(t), "a digit in a text of lesson.mjs: " + t);
    assert.throws(() => Lesson.fill("{gone}", {}), /no fact/);
    assert.equal(Lesson.fill("{n|hole|holes}, {m|hole|holes}, {n}", { n: 1, m: 12345 }), "1 hole, 12,345 holes, 1");
});

// --- the page ------------------------------------------------------------------------------------
function pageIs(what, got, want) {
    if (got !== want) throw new C.Red("page", what + " is " + String(got) + ", should be " + String(want));
}
/** Which option of the question is right after which last action: worked out by hand from the ten steps, from 0. */
const RIGHT = { "1 many": 0, "2 load": 1, "3 big": 1, "4 free": 0, "5 many": 2, "6 pair": 0, "7 find": 1, "8 ask": 0,
    "9 stale": 1, "10 table": 0 };
/**
 * lesson-page.mjs through all ten steps. The same step runs beside the page (lesson.mjs has its own tests), and every
 * text, table and canvas of the page must show that state.
 */
async function checkPage(d) {
    const { STEPS, fill, say } = await import(new URL("lesson.mjs", d.base).href), R = d.renderers;
    const shown = (o, f) => (typeof o === "number" ? R.num(o) : fill(o, f));
    await withPage(d.base, ({ $, fire, go }) => {
        let st = null, s = null;
        const pickOption = (i) => $("guess").querySelectorAll("input").forEach((x, k) => { x.checked = k === i; });
        const buttons = () => $("actions").children;
        /** The canvas in `box` holds, since it was cleared last, what the renderer puts out by itself. */
        const drawn = (box, what, draw) => {
            const $canvas = box.querySelector("canvas"), log = $canvas.ink.log, g = C.recorder();
            draw(g, { x: 0, y: 0, w: box.of.className === "book" ? 378 : 700, h: 60, colors: C.COLORS });
            pageIs(what + ": pixels", $canvas.width + " x " + $canvas.height,
                2 * (box.of.className === "book" ? 378 : 700) + " x 120");
            pageIs(what + ": picture", log.slice(log.findLastIndex((x) => x.startsWith("clearRect")) + 1).join("\n"),
                g.log.join("\n"));
        };
        const look = (at) => {
            const { view } = s, strips = view.strips || [];
            pageIs(at + "buffers hidden", $("buffers").hidden, !view.buffers);
            if (view.buffers) pageIs(at + "buffers: text", $("buffers-fact").textContent, R.num(view.buffers.length)
                + " buffers, one box each, as wide as its mesh is large.");
            if (view.buffers) drawn($("buffers"), at + "buffers", (g, geom) => R.drawBuffers(g, view.buffers, geom));
            ["strip-a", "strip-b"].forEach((id, i) => {
                const one = strips[i], box = $(id), what = at + id;
                pageIs(what + " hidden", box.hidden, one === undefined);
                if (one === undefined) return;
                const m = R.strip.model(one.snap), dots = (one.seen || []).length > 0;
                pageIs(what + ": name", box.querySelector("h3").textContent, one.label);
                pageIs(what + ": text", $(id + "-fact").textContent, R.strip.text(m) + R.strip.note(m, 700)
                    + (dots ? " A dot marks a hole that was looked at." : ""));
                drawn(box, what, (g, geom) => R.strip.draw(g, m, { ...geom, changed: one.changed, seen: one.seen }));
            });
            pageIs(at + "counters hidden", $("counters").hidden, !view.counters);
            if (view.counters) {
                const cells = $("counters").querySelectorAll("tr").map((r) => r.children.map((c) => c.textContent));
                pageIs(at + "counters", cells.join("; "), [view.counters.head, ...view.counters.rows].join("; "));
            }
            pageIs(at + "lists hidden", $("lists").hidden, !view.lists);
            if (view.lists) {
                const { snap, lines, steps, target, cursor } = view.lists, m = R.lists.model(snap);
                drawn($("lists"), at + "lists", (g, geom) => R.lists.draw(g, m, { ...geom, lines, steps, target,
                    cursor: st.toggle ? cursor : -1 }));
                pageIs(at + "lists: text", $("lists-fact").textContent, R.lists.text(m)
                    + (steps ? " Thin frame: a list that was looked at. Lines: bits that were read. Thick frame: the "
                        + "right list." : "")
                    + (st.toggle && cursor >= 0 ? " Marked: line " + (cursor >> 5) + ", column " + cursor % 32 + "."
                        : ""));
            }
            pageIs(at + "table hidden", $("rows").hidden, !view.table);
            if (view.table) {
                const { snap } = view.table, { changed } = strips[strips.length - 1];
                const rows = $("rows").querySelector("tbody").children;
                pageIs(at + "table: rows", rows.length, Math.min(7, snap.row.length));
                const starts = rows.map((r) => r.children[1].textContent);
                // the marked row is the block that the lowest strip frames, and the next rows are its neighbours
                const want = starts.map((x) => {
                    const i = Array.from(snap.off, (o) => R.num(o)).indexOf(x);
                    return changed < 0 ? "" : i === changed ? "changed" : Math.abs(i - changed) === 1 ? "next" : "";
                });
                pageIs(at + "table: marks", rows.map((r) => r.className).join(), want.join());
                if (changed >= 0) pageIs(at + "table: the changed row", want.includes("changed"), true);
                const line = (cells) => cells.join(" | "), all = R.table.cells(R.table.model(snap)).map(line);
                const got = rows.map((r) => line(r.children.map((c) => c.textContent))), first = all.indexOf(got[0]);
                pageIs(at + "table: head", line($("rows").querySelectorAll("th").map((c) => c.textContent)),
                    line(R.table.head));
                pageIs(at + "table: cells", got.join("; "), all.slice(first, first + got.length).join("; "));
                pageIs(at + "table: text", $("rows").querySelector(".fact").textContent, "One entry for each block, "
                    + "used or free, in the order of the range. " + (got.length < all.length ? "Shown: "
                    + R.num(got.length) + " of " + R.num(all.length) + "." : ""));
            }
            st.actions.forEach((a, i) => pageIs(at + "button " + a.id + " off", buttons()[i].disabled,
                a.needs !== undefined && !a.needs(s)));
        };
        /** The slider stands at the size that the step shows. A slide itself is the browser's: no script moves it. */
        const slider = (at) => {
            const { value, min, max } = $("slide").querySelector("input");
            if (st.slider) pageIs(at + "slider", [value, min, max].join(), [s.facts.size, st.slider.min,
                st.slider.max].join());
        };
        const press = (i, guess) => {
            const a = st.actions[i], at = "step " + st.id + ", " + a.id + ": ";
            pickOption(guess);
            const line = a.run(s);
            fire(buttons()[i], "click");
            pageIs(at + "answer", $("said").textContent, say(st, s, line));
            pageIs(at + "remember", $("remember").hidden + " " + $("remember").textContent, "false " + st.remember);
            const right = RIGHT[st.id + " " + a.id];
            if (right !== undefined) pageIs(at + "verdict on guess " + guess, $("verdict").textContent, guess === right
                ? "Your guess was right." : "Not this time. The answer is: " + shown(st.guess.options[right], s.facts)
                    + ".");
            slider(at);
            look(at);
        };
        const enter = (at) => {
            s = st.start();
            pageIs(at + "question", $("question").textContent, st.question);
            pageIs(at + "lead", $("lead").textContent, fill(st.lead, s.facts));
            pageIs(at + "guess", $("guess").querySelector("legend").textContent, fill(st.guess.ask, s.facts));
            pageIs(at + "options", $("guess").querySelectorAll("label").map((x) => x.textContent).join("; "),
                st.guess.options.map((o) => shown(o, s.facts)).join("; "));
            pageIs(at + "buttons", buttons().map((b) => b.textContent).join("; "),
                st.actions.map((a) => fill(a.label, s.facts)).join("; "));
            pageIs(at + "old words", $("said").textContent + $("verdict").textContent + $("remember").hidden, "true");
            pageIs(at + "slider hidden", $("slide").hidden, st.slider === undefined);
            slider(at);
            pageIs(at + "place in the row of steps", $("steps").querySelectorAll("button")
                .filter((b) => b.attrs["aria-current"] === "step").map((b) => b.textContent).join(), st.id + st.short);
            pageIs(at + "back and next", $("back").disabled + " " + $("next").disabled,
                (st.id === 1) + " " + (st.id === STEPS.length));
            look(at);
        };
        for (const step of STEPS) {
            st = step;
            const at = "step " + st.id + ": ", focused = $("question").focused;
            if (st.id === 2) fire($("next"), "click");
            else if (st.id === 3) fire($("steps").querySelectorAll("button")[2], "click");
            else if (st.id > 1) go(st.id);
            pageIs(at + "focus", $("question").focused - focused, st.id === 1 ? 0 : 1);
            enter(at);
            for (let i = 0; i < st.actions.length; i++) {
                const guesses = RIGHT[st.id + " " + st.actions[i].id] === undefined ? 1 : st.guess.options.length;
                for (let g = 0; g < guesses; g++) {
                    if (g > 0 || (st.actions[i].needs && !st.actions[i].needs(s))) {
                        fire($("again"), "click");
                        enter(at + "again: ");
                    }
                    if (st.actions[i].needs && !st.actions[i].needs(s)) press(0, 0); // growing comes after filling
                    press(i, g);
                }
            }
            if (st.slider) {
                for (const size of [20, 64, 4095]) {
                    $("slide").querySelector("input").valueAsNumber = size;
                    const line = st.slide(s, size);
                    fire($("slide").querySelector("input"), "input");
                    pageIs(at + "slider at " + size, $("said").textContent, say(st, s, line));
                    look(at + "slider at " + size + ": ");
                }
            }
            if (st.toggle) {
                fire($("again"), "click");
                enter(at + "again: ");
                const canvas = $("lists").querySelector("canvas"), start = s.cursor;
                pageIs(at + "keyboard", canvas.tabIndex + " " + canvas.attrs.role, "0 application");
                for (const [key, by] of [["ArrowRight", 1], ["ArrowUp", -32], ["ArrowLeft", -1], ["ArrowDown", 32],
                    ["ArrowDown", 32]]) {
                    st.move(s, s.cursor + by);
                    pageIs(at + key + " is used up", fire(canvas, "keydown", { key }).stopped, true);
                    look(at + key + ": ");
                }
                pageIs(at + "place of the mark", s.cursor, start + 32);
                pageIs(at + "another key is left alone", fire(canvas, "keydown", { key: "Tab" }).stopped, false);
                /** A click into the middle of a cell: 58 pixels are left of the cells, and 8 lines share the height. */
                const click = (k) => {
                    fire(canvas, "pointerdown", { offsetX: 58 + (k % 32 + 0.5) * 10, offsetY: ((k >> 5) + 0.5) * 7.5 });
                    fire(canvas, "click");
                };
                const key = (k) => pageIs(at + "key " + k + " is used up", fire(canvas, "keydown", { key: k }).stopped,
                    true);
                for (const [by, act] of [["Enter", () => key("Enter")], ["a click", () => click(s.cursor)],
                    ["the space key", () => key(" ")]]) {
                    const line = st.toggle(s, s.cursor);
                    act();
                    pageIs(at + "a cell, by " + by, $("said").textContent, say(st, s, line));
                    look(at + "a cell, by " + by + ": ");
                }
                const said = $("said").textContent;
                click(8 * 32 + 5); // below the last line
                pageIs(at + "a click below the lists", $("said").textContent, said);
                look(at + "a click below the lists: ");
                // a guess, a search that finds something, and one that finds nothing: then no verdict is left. By hand:
                // 300 = 256 + 5 * 8 + 4 is in line 4, column 5, and 1000 = 512 + 30 * 16 + 8 in line 5, column 30
                fire($("again"), "click");
                enter(at + "again: ");
                press(0, 1);
                pageIs(at + "a verdict after the search", $("verdict").textContent !== "", true);
                for (const k of [4 * 32 + 5, 5 * 32 + 30]) {
                    pageIs(at + "a hole", st.toggle(s, k), "removed");
                    click(k);
                    pageIs(at + "verdict after a hole is gone", $("verdict").textContent, "");
                }
                pageIs(at + "a search without a hole", st.actions[0].run(s), "none");
                fire(buttons()[0], "click");
                pageIs(at + "answer without a hole", $("said").textContent, say(st, s, "none"));
                pageIs(at + "verdict without a hole", $("verdict").textContent, "");
                look(at + "without a hole: ");
            } else if (s.view.lists) {
                pageIs(at + "keyboard", $("lists").querySelector("canvas").attrs.role, "img");
            }
        }
        fire($("back"), "click");
        pageIs("back from the last step", $("question").textContent, STEPS[STEPS.length - 2].question);
        pageIs("the version", $("foot").textContent.startsWith("Allocator version " + d.decoder.VERSION + "."), true);
        // the two strips of step 5 have the same blocks, so nothing above can tell one from the other: give the lower
        // one the range of step 3
        const { start } = st = STEPS[4];
        st.start = () => {
            const other = start();
            other.view.strips[1] = { ...other.view.strips[1], snap: STEPS[2].start().view.strips[0].snap };
            return other;
        };
        try {
            go(st.id);
            enter("two strips that differ: ");
        } finally {
            st.start = start;
        }
    });
}
test("the page shows, in all ten steps, what the lesson says", () => checkPage(here));

const PAGE = "demo/lesson-page.mjs";
/** [what, from, to, file]; without a file it is lesson-page.mjs. */
const PAGE_FAULTS = [
    ["the verdict of step 7 comes from an earlier search",
        "(f) => (f.answer > 0 ? step7.guess.options.indexOf(f.taken) : -1) }",
        "(f) => step7.guess.options.indexOf(f.taken) }", "demo/lesson.mjs"],
    ["the verdict of step 7 stays when a hole is taken away",
        "    text($verdict, \"\"); // it spoke of the search before this change\n", ""],
    ["a wrong number of buffers", "text($buffersFact, num(view.buffers.length)",
        "text($buffersFact, num(view.buffers.length + 1)"],
    ["the names of the columns reversed", "fillTable($rows, table.head, rows);",
        "fillTable($rows, [...table.head].reverse(), rows);"],
    ["two cells in the wrong columns", 'table.cells(m, from, to).map((c) => rowOf("td", c));',
        'table.cells(m, from, to).map((c) => rowOf("td", [c[0], c[1], c[3], c[2], ...c.slice(4)]));'],
    ["a wrong count of the rows shown", '"Shown: " + num(to - from) +', '"Shown: " + num(to - from + 1) +'],
    ["the legend of the lists is dropped",
        's += " Thin frame: a list that was looked at. Lines: bits that were read. Thick frame: the right list.";', ""],
    ["the space key does nothing", 'e.key === "Enter" || e.key === " "', 'e.key === "Enter"'],
    ["the slider stays where it was after an action", "if (step.slider) $slider.value = state.facts.size;", ""],
    ["the verdict turned round", 'guess === right ? "Your', 'guess !== right ? "Your'],
    ["the verdict names the guess", "step.guess.options[right])", "step.guess.options[guess])"],
    ["the wrong row marked", 'rows[changed - from].className = "changed";', 'rows[0].className = "changed";'],
    ["the row before is not marked", 'if (changed > from) rows[changed - from - 1].className = "next";', ""],
    ["no mark for the keyboard", "cursor: step.toggle ? cursor : -1 });", "cursor: -1 });"],
    ["the second strip shows the first one", "const m = strip.model(one.snap);",
        "const m = strip.model(view.strips[0].snap);"],
    ["the note about too many blocks is dropped", "strip.text(m) + strip.note(m, surface.w) + dots",
        "strip.text(m) + dots"],
    ["the dots are not drawn", "changed: one.changed,\n            seen: one.seen });", "changed: one.changed });"],
    ["the frame is not drawn", "colors, changed: one.changed,", "colors, changed: -1,"],
    ["the slider does nothing", "slideTo = $slider.valueAsNumber; wake();", ""],
    ["a button is never switched off", "$b.disabled = $b.action.needs !== undefined && !$b.action.needs(state);",
        "$b.disabled = false;"],
    ["the old answer stays", '    text($said, "");\n', ""],
    ["a click hits the next line", "lists.hit(pointerX, pointerY, listsGeom)",
        "lists.hit(pointerX, pointerY + 8, listsGeom)"],
    ["nothing but the words changes after an action", "    refresh();\n}\n\n// --- one step", "}\n\n// --- one step"],
];
test("the page's check reports every fault planted in lesson-page.mjs", async (t) => {
    for (const [what, from, to, file = PAGE] of PAGE_FAULTS) {
        const said = await mustFind(["page"], [[file, from, to]], checkPage);
        t.diagnostic(what + " -> " + said.split("\n")[0].slice(0, 300));
    }
    t.diagnostic(PAGE_FAULTS.length + " of " + PAGE_FAULTS.length + " found");
});
test("the stub document and the stub canvas throw on what they do not have", async () => {
    const line = "readColors();\nopen(fromHash(), false);";
    for (const [more, said] of [["$foot.animate([], 1);", /<footer> has no animate/],
        ["$foot.lang = 1;", /<footer> has no lang/],
        ["document.title = 1;", /document has no title/], ["listsSurface.g.ellipse(1);", /recorder has no ellipse/],
        ["listsSurface.g.filter = 1;", /recorder has no filter/],
        ["$rows.querySelector('a > b');", /know the selector/]]) {
        await assert.rejects(mustFind(["page"], [[PAGE, line, more + "\n" + line]], checkPage),
            (e) => /a foreign error is not a report/.test(e.message) && said.test(e.message));
    }
    assert.throws(() => C.recorder().fillRect(0, NaN, 1, 1), /T1: a picture calls fillRect\(0, NaN, 1, 1\)/);
    // a list of lengths for setLineDash, and only there; what is written down is a copy
    const g = C.recorder(), dash = [6, 5];
    g.setLineDash(dash);
    dash[0] = 9;
    g.setLineDash([]);
    assert.deepEqual(g.log, ["setLineDash(6,5)", "setLineDash()"]);
    assert.deepEqual(g.calls.map((c) => c.args), [[[6, 5]], [[]]]);
    for (const a of [[], [6, 5], ["6"], [[6, NaN]], [[6, -1]], [["6"]], [[6], 1], [[[6]]], [null]]) {
        assert.throws(() => C.recorder().setLineDash(...a), /T1: a picture calls setLineDash/, JSON.stringify(a));
    }
    assert.throws(() => C.recorder().fillRect([0], 0, 1, 1), /T1: a picture calls fillRect/);
});

test("the stub document carries another page: more names, a page that plays, a second kind of element", async () => {
    const dir = join(TMP, "other");
    mkdirSync(dir);
    writeFileSync(join(dir, "other.html"), "<html><body><p class=\"a\">one<br>two</p><button id=\"go\"></button>"
        + "<div><canvas id=\"c\"></canvas></div></body></html>");
    writeFileSync(join(dir, "other.mjs"), `const $go = document.getElementById("go"), $c = document.getElementById("c");
let on = false, n = 0;
function play() { $c.steps = ++n; if (on && !document.hidden) requestAnimationFrame(play); }
$go.addEventListener("click", () => { on = !on; if (on) requestAnimationFrame(play);
    else history.replaceState(null, "", "#n=" + n); });
new ResizeObserver((l) => { $c.width = l[0].contentRect.width; }).observe($c);`);
    class More extends Stub { constructor(tag, attrs) { super(tag, attrs); this.steps = 0; } }
    const written = [], had = Object.getOwnPropertyDescriptor(globalThis, "history");
    await withPage(pathToFileURL(dir + "/").href, ({ $, fire, frame, frames, at }) => {
        assert.equal($("c").width, 343);
        assert.equal(document.querySelectorAll(".a")[0].textContent, "onetwo");
        fire($("go"), "click");
        for (let i = 0; i < 30; i++) assert.equal(frame(16.7), 1); // more frames than a page that rests may ask for
        assert.equal($("c").steps, 30);
        fire($("go"), "click");
        assert.deepEqual([written, at.hash], [["#n=30"], "#n=30"]);
        assert.equal(frame(16.7), 1);
        assert.equal(frames.length, 0);
        assert.throws(() => document.title, /document has no title/);
    }, { html: "other.html", script: "other.mjs", Element: More, size: () => ({ width: 343, height: 60 }), rest: false,
        more: ({ at }) => ({ document: { hidden: false }, globals: { history: strict({ replaceState(state, title, to) {
            written.push(to);
            at.hash = to;
        } }, "history") } }) });
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, "history"), had);
    assert.equal("document" in globalThis, false);
});

// --- the files -----------------------------------------------------------------------------------
/** Every file that the page may ask for. One more is a decision: whoever adds it, adds it here too. */
const SERVED = ["/demo/lesson.html", "/demo/lesson-page.mjs", "/demo/lesson.mjs", "/demo/decoder.mjs",
    "/demo/snapshot.mjs", "/demo/renderers.mjs", "/demo/first-fit.mjs", "/demo/meshes.mjs", "/demo/kernels.mjs",
    "/demo/half-fit.mjs", "/demo/fill.mjs", "/demo/break-it.mjs", "/demo/pair.mjs", "/demo/fills.json",
    "/demo/index.html", "/demo/lab-page.mjs", "/demo/lab.mjs",
    "/Tlsf.js", "/benchmark/Foils.mjs", "/benchmark/Oracle.mjs"];
async function checkServer(d) {
    const url = new URL("serve.mjs", d.base), S = await import(url.href);
    const is = (what, got, want) => {
        if (got !== want) throw new C.Red("server", what + " is " + got + ", should be " + want);
    };
    is("the address", S.HOST, "127.0.0.1");
    is("the list of files", S.FILES.join(" "), SERVED.join(" "));
    is("listen() with that address", /\.listen\(port, HOST, /.test(readFileSync(url, "utf8")), true);
}
const SERVER_FAULTS = [
    ["the server listens on every address", 'HOST = "127.0.0.1";', 'HOST = "0.0.0.0";'],
    ["the server is started without its address", ".listen(port, HOST, ", ".listen(port, "],
    ["one more file is served", '"/Tlsf.js", ', '"/Tlsf.js", "/package.json", '],
    ["a file is no longer served", '"/Tlsf.js", ', ""],
];
test("the server listens on this machine only and serves a fixed list", async (t) => {
    await checkServer(here);
    for (const [what, from, to] of SERVER_FAULTS) {
        t.diagnostic(what + " -> " + await mustFind(["server"], [[SERVE, from, to]], checkServer));
    }
    t.diagnostic(SERVER_FAULTS.length + " of " + SERVER_FAULTS.length + " found");
});
test("the server gives exactly its files", async () => {
    const server = createServer(handle);
    await new Promise((r) => server.listen(0, HOST, r));
    const ask = (path, method = "GET") => new Promise((resolve, reject) => {
        const q = request({ host: HOST, port: server.address().port, path, method }, (res) => {
            let body = "";
            res.setEncoding("utf8").on("data", (c) => { body += c; });
            res.on("end", () => resolve({ status: res.statusCode, head: res.headers, body }));
        });
        q.on("error", reject).end();
    });
    try {
        for (const f of FILES) {
            const r = await ask(f + "?x=1");
            assert.equal(r.status, 200, f);
            assert.equal(r.body, readFileSync(join(ROOT, f), "utf8"), f);
            const kind = /\.html$/.test(f) ? "text/html" : /\.json$/.test(f) ? "application/json" : "text/javascript";
            assert.equal(r.head["content-type"], kind + "; charset=utf-8", f);
        }
        assert.equal((await ask("/")).head.location, START);
        for (const f of ["/demo/Demo.test.mjs", "/demo/", "/LEDGER.md", "/demo/../LEDGER.md", "/demo/%2e%2e/LEDGER.md",
            "//etc/passwd", "/.git/config"]) {
            assert.equal((await ask(f)).status, 404, f);
        }
        assert.equal((await ask(START, "POST")).status, 405);
        const head = await ask(START, "HEAD");
        assert.ok(head.status === 200 && head.body === "");
    } finally {
        server.close();
    }
});
test("page rules: ASCII, no inline style, hover only where a pointer hovers, nothing from outside", () => {
    const own = FILES.filter((f) => f.startsWith("/demo/")).concat("/demo/serve.mjs", "/demo/checks.mjs",
        "/demo/Demo.test.mjs", "/demo/_alloc-child.mjs", "/demo/_stub-dom.mjs", "/demo/make-fills.mjs",
        "/demo/Lab.test.mjs");
    for (const f of own) {
        const text = readFileSync(join(ROOT, f), "utf8");
        assert.ok(!/[^\x00-\x7F]/.test(text), f + " is not ASCII");
        text.split("\n").forEach((l, i) => assert.ok(l.length <= 120,
            f + ":" + (i + 1) + " is longer than 120 columns"));
    }
    const html = readFileSync(join(ROOT, START), "utf8");
    const page = readFileSync(join(ROOT, "demo/lesson-page.mjs"), "utf8");
    assert.ok(!/\sstyle="/.test(html));
    assert.ok(!/(src|href)="(https?:)?\/\//.test(html) && !/@import|url\(/.test(html));
    const hover = html.indexOf("@media (hover: hover)"), end = html.indexOf("\n        }\n", hover);
    assert.ok(hover > 0 && end > hover);
    assert.ok(!/:hover/.test(html.slice(0, hover) + html.slice(end)));
    // reads that force a layout have no place in the page's script
    assert.ok(!/offset(Width|Height|Top|Left)|client(Width|Height)/.test(page));
    assert.ok(!/scroll(Width|Height|IntoView)|getBoundingClientRect/.test(page));
    assert.ok(!/toLocaleString|toFixed|Intl\./.test(page));
    const ids = Array.from(page.matchAll(/\$\("([\w-]+)"\)/g), (x) => x[1]);
    for (const id of ids) assert.ok(html.includes("id=\"" + id + "\""), "no element " + id);
});
