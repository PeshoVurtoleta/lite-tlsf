/**
 * Lab.test.mjs -- `node --test demo/Lab.test.mjs`. DETERMINISTIC: counts, texts and equality, no clock.
 *
 * Built like Demo.test.mjs: every check runs on the files as they are and then on copies with one planted fault each,
 * and a fault counts as found only if the check that is named for it reports it.
 *   S7     the address: there and back, bad ones, the same address = the same state, in steps of any number
 *   heap   scene 01: its words and marks against cases worked out by hand
 *   curve  the picture with the two lines
 *   lists  a dot where a number has no room, the mark on the strip
 * and the page itself on the stub document of _stub-dom.mjs, which has no layout, at two widths:
 *   page heap, page same, page full, page break   one scene each: every button and key, every sentence with a number,
 *                                                 every table and picture, against books that this file keeps itself
 *   load   the files of scene 03 are missing, wrong, late, or others
 *   loop   frames while it plays and none after, the address, a hidden page, less motion
 *   tabs   the four tabs, their keys, and 200 rounds through them with the same number of listeners
 *   S9     rules for the files of the page
 * What the checks expect is written here by hand or kept in books of their own, never taken from lab.mjs.
 * MIT (c) Zahary Shinikchiev
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Stub, strict, withPage } from "./_stub-dom.mjs";
import { COLORS, RECORD, Red, difference, recorder } from "./checks.mjs";
import { FILES } from "./serve.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), "lite-tlsf-lab-"));
after(() => rmSync(TMP, { recursive: true, force: true }));
let copies = 0;
const LAB = "demo/lab.mjs", REN = "demo/renderers.mjs", DEC = "demo/decoder.mjs", KER = "demo/kernels.mjs";
const PAGE = "demo/lab-page.mjs", INDEX = "demo/index.html", PAIR = "demo/pair.mjs";

/** A copy of the served files with replacements [file, from, to]; `from` must occur exactly once.
 * Returns its folder. */
function copy(edits) {
    const dir = join(TMP, "c" + (++copies)), left = [...edits];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), "{ \"type\": \"module\" }");
    for (const url of FILES) {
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
    const get = (f) => import(new URL(f, base).href);
    return { lab: await get("lab.mjs"), renderers: await get("renderers.mjs"), decoder: await get("decoder.mjs"),
        lesson: await get("lesson.mjs"), kernels: await get("kernels.mjs"), pair: await get("pair.mjs"),
        firstFit: await get("first-fit.mjs"), halfFit: await get("half-fit.mjs"), base };
}
const here = await load(new URL("./", import.meta.url).href);

/** The planted fault must be reported by the named check, and as a Red. */
async function mustFind(name, edits, judge) {
    const d = await load(copy(edits));
    let found = null;
    try { await judge(d); } catch (e) { found = e; }
    const what = JSON.stringify(edits.map((e) => e.slice(1)));
    assert.ok(found !== null, "not found: " + what);
    assert.equal(found.name, "Red", "a foreign error is not a report: " + what + "\n" + (found.stack || found));
    assert.equal(found.check, name, "found by " + found.check + ", not by " + name + ": " + what);
    return found.message;
}
function same(check, what, got, want) {
    if (got !== want) throw new Red(check, what + " is " + String(got) + ", should be " + String(want));
}
function yes(check, what, ok) { if (!ok) throw new Red(check, what); }

/** Whole numbers 0 .. n - 1, the same for the same seed (mulberry32). */
function dice(seed) {
    let a = seed;
    return (n) => {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n);
    };
}

// --- S7: the address -----------------------------------------------------------------------------
const VERSION = "1.0.1";
const HEAD = (scene) => "#scene=" + scene + "&v=" + VERSION;
/** An address in the format of the plan, put together here and not by print(). */
function someAddress(roll) {
    const seed = "&seed=" + (1 + roll(2147483647)), which = roll(8);
    if (which === 0) {
        const slots = [16, 256, 4096, 16384][roll(4)];
        return HEAD("same") + seed + "&slots=" + slots + "&n=" + roll(10 * slots + 1);
    }
    if (which === 1) return HEAD("full") + "&trace=" + ["phase-6M", "nodeperf", "msg", "grow"][roll(4)] + "&n="
        + roll(1000000);
    if (which === 2) return HEAD("break") + "&do=" + ["none", "double", "stale", "foreign", "overrun"][roll(5)];
    const acts = [];
    for (let i = roll(3) === 0 ? 0 : roll(201); i > 0; i--) {
        const kind = roll(5), before = acts.length > 0 ? acts[acts.length - 1][0] : "";
        acts.push(kind === 0 && before !== "r" ? "r" + (1 + roll(327)) : kind === 1 ? "f" + roll(8192) : kind === 2
            ? "b" + (1 + roll(8192)) + "-" + (2 + roll(8191)) : kind === 3 && roll(20) === 0 ? "g" : "a"
            + (1 + roll(8192)));
    }
    return HEAD("heap") + seed + "&acts=" + acts.join(".");
}
const HEAP = HEAD("heap") + "&seed=5&acts=";
/** [what is wrong, the address, the scene that must begin, what the note must say] */
const BAD = [
    ["no list", "#hello", "heap", /not a list/], ["an empty name", "#=5", "heap", /not a list/],
    ["no scene", "#v=1.0.1&seed=1&acts=", "heap", /scene is missing/],
    ["an unknown scene", HEAD("cave") + "&seed=1", "heap", /no scene of this page/],
    ["no version", "#scene=heap&seed=1&acts=", "heap", /v is missing/],
    ["another version", "#scene=same&v=1.0.0&seed=1&slots=16&n=0", "same", /version 1\.0\.0 .* this is 1\.0\.1/],
    ["a version that is no version", "#scene=heap&v=<b>&seed=1&acts=", "heap", /with another version/],
    ["no seed", HEAD("heap") + "&acts=r5", "heap", /seed is missing/],
    ["no acts", HEAD("heap") + "&seed=5", "heap", /acts is missing/],
    ["a value given twice", HEAP + "r5&seed=6", "heap", /twice/],
    ["the same value twice", HEAP + "r5&seed=5", "heap", /twice/],
    ["an unknown value", HEAP + "r5&speed=2", "heap", /does not know/],
    ["seed 0", HEAD("heap") + "&seed=0&acts=", "heap", /for seed/],
    ["a seed too large", HEAD("heap") + "&seed=2147483648&acts=", "heap", /for seed/],
    ["a seed with a zero in front", HEAD("heap") + "&seed=05&acts=", "heap", /for seed/],
    ["a seed that is no number", HEAD("heap") + "&seed=1e3&acts=", "heap", /for seed/],
    ["no such action", HEAP + "x5", "heap", /for acts/], ["an empty action", HEAP + "r5..g", "heap", /for acts/],
    ["0 random steps", HEAP + "r0", "heap", /for acts/], ["r with two numbers", HEAP + "r5-2", "heap", /for acts/],
    ["two r side by side", HEAP + "r5.r6", "heap", /for acts/], ["g with a number", HEAP + "g2", "heap", /for acts/],
    ["a block of 0 units", HEAP + "a0", "heap", /for acts/], ["a without a size", HEAP + "a", "heap", /for acts/],
    ["a size beyond the range", HEAP + "a8193", "heap", /for acts/],
    ["an alignment of 1", HEAP + "b18-1", "heap", /for acts/], ["b with one number", HEAP + "b18", "heap", /for acts/],
    ["too many random steps", HEAP + "r65000.a1.r537", "heap", /for acts/],
    ["201 actions", HEAP + new Array(201).fill("a1").join("."), "heap", /for acts/],
    ["free where nothing is", HEAP + "f120", "heap", /cannot be done/],
    ["free in the middle of a block", HEAP + "a50.f10", "heap", /cannot be done/],
    ["free of a free range", HEAP + "a50.a50.f0.f0", "heap", /cannot be done/],
    ["free of a unit behind the range", HEAP + "a50.f1024", "heap", /cannot be done/],
    ["a fourth growth", HEAP + "g.g.g.g", "heap", /cannot be done/],
    ["no such number of slots", HEAD("same") + "&seed=1&slots=17&n=0", "same", /for slots/],
    ["steps beyond the length", HEAD("same") + "&seed=1&slots=16&n=161", "same", /behind the end/],
    ["no such trace", HEAD("full") + "&trace=other&n=0", "full", /for trace/],
    ["n is negative", HEAD("full") + "&trace=msg&n=-1", "full", /for n/],
    ["nothing to break", HEAD("break") + "&do=all", "break", /for do/],
];
const BEGIN = { heap: HEAD("heap") + "&seed=1&acts=", same: HEAD("same") + "&seed=1&slots=256&n=0",
    full: HEAD("full") + "&trace=phase-6M&n=0", break: HEAD("break") + "&do=none" };

function picture(d, s) {
    const { pool, counts } = s.world;
    return JSON.stringify(d.decoder.snapshot(pool, counts[1], counts[2]),
        (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));
}
function sound(s, at) {
    for (const h of s.world.handles) {
        if (h !== 0 && !s.world.pool.isLive(h)) throw new Red("S7", "the program still holds a dead handle" + at);
    }
}
/** Plays the acts of an address by hand, the random steps at most `batch` at a time. */
function replay(d, text, batch) {
    const { lab } = d, [, seed, acts] = /&seed=(\d+)&acts=(.*)$/.exec(text);
    const s = lab.open(HEAD("heap") + "&seed=" + seed + "&acts=").state, { actions } = s.scene;
    for (const act of acts === "" ? [] : acts.split(".")) {
        const [x, y] = act.slice(1).split("-").map(Number);
        if (act[0] === "a") actions.alloc(s, x, 1);
        else if (act[0] === "b") actions.alloc(s, x, y);
        else if (act[0] === "g") actions.grow(s);
        else if (act[0] === "f") { actions.pick(s, x); actions.free(s); }
        else for (let left = x; left > 0;) {
            const n = lab.tick(s, Math.min(batch, left));
            yes("S7", "tick() stops in the middle of " + act, n > 0);
            left -= n;
        }
    }
    return s;
}
/** Presses buttons at random and keeps its own list of what was done. */
function session(d, seed) {
    const { lab } = d, roll = dice(seed), s = lab.open(HEAD("heap") + "&seed=" + seed + "&acts=").state;
    const { actions } = s.scene, acts = [], met = { r: 0, a: 0, b: 0, f: 0, g: 0, theirs: 0 };
    const did = (kind, more = "") => { acts.push(kind + more); met[kind]++; };
    const ran = (n) => {
        const last = acts[acts.length - 1];
        if (last !== undefined && last[0] === "r") acts[acts.length - 1] = "r" + (Number(last.slice(1)) + n);
        else did("r", n);
    };
    for (let i = 0; i < 50; i++) {
        const what = roll(12), size = 1 + roll(roll(2) === 0 ? 30 : 300);
        if (what < 3) { const n = 1 + roll(40); same("S7", "steps of tick()", lab.tick(s, n), n); ran(n); }
        else if (what < 5) { actions.random(s); ran(1); }
        else if (what < 6) { actions.alloc(s, size, 1); did("a", size); }
        else if (what < 7) { const by = 2 + roll(30); actions.alloc(s, size, by); did("b", size + "-" + by); }
        else if (what < 11) {
            const { snap } = s.scene.view(s).strips[0], used = [];
            for (let k = 0; k < snap.off.length; k++) if (snap.live[k] === 1) used.push(k);
            if (used.length === 0) continue;
            const k = used[roll(used.length)];
            actions.pick(s, snap.off[k] + roll(snap.size[k]));
            if (s.world.handles.includes(snap.handle[k])) met.theirs++;
            actions.free(s);
            did("f", snap.off[k]);
        } else if (roll(6) === 0 && s.world.pool.length < 8192) { actions.grow(s); did("g"); }
        else { // neither a search nor a move of the mark is an action
            const before = picture(d, s);
            actions.search(s, size, 1 + roll(9));
            actions.move(s, ["first", "before", "next", "last"][roll(4)]);
            same("S7", "the picture after a search", picture(d, s), before);
        }
        sound(s, " after " + acts[acts.length - 1]);
    }
    return { s, text: HEAD("heap") + "&seed=" + seed + "&acts=" + acts.join("."), met };
}
function checkS7(d) {
    const { lab } = d, roll = dice(77), scenes = new Set();
    for (let i = 0; i < 1000; i++) {
        const text = someAddress(roll), h = lab.parse(text);
        scenes.add(h.scene);
        same("S7", "the note for " + text, h.note, "");
        same("S7", "the address after a round trip", lab.print(h), text);
        same("S7", "the address without its first sign", lab.print(lab.parse(text.slice(1))), text);
    }
    same("S7", "scenes met", scenes.size, 4);
    for (const text of ["", "#"]) {
        same("S7", "the note for no address", lab.parse(text).note, "");
        same("S7", "the page without an address", lab.print(lab.parse(text)), BEGIN.heap);
    }
    for (const [what, text, scene, note] of BAD) {
        let h = lab.parse(text);
        if (h.note === "" && /cannot be done/.test(note.source)) { // only playing it can show that
            const { state, note: said } = lab.open(text);
            h = { ...state.scene.address(state), note: said };
        }
        yes("S7", "no note: " + what, h.note !== "");
        yes("S7", "the note for " + what + " is: " + h.note, note.test(h.note));
        same("S7", "the beginning after " + what, lab.print(h), BEGIN[scene]);
    }
    const met = {};
    for (let seed = 1; seed <= 40; seed++) {
        const one = session(d, seed), want = picture(d, one.s);
        for (const k in one.met) met[k] = (met[k] || 0) + one.met[k];
        same("S7", "the address of session " + seed, lab.link(one.s), one.text);
        const again = lab.open(one.text);
        same("S7", "the note for the address of session " + seed, again.note, "");
        same("S7", "the picture of the address of session " + seed, picture(d, again.state), want);
        same("S7", "the address, played again", lab.link(again.state), one.text);
        for (const batch of [1, 7, 60]) {
            const s = replay(d, one.text, batch);
            same("S7", "session " + seed + " in steps of " + batch, picture(d, s), want);
            same("S7", "its address", lab.link(s), one.text);
        }
    }
    for (const k in met) assert.ok(met[k] > 0, "the sessions never met " + k);
    // by hand: 100 at 0, 50 at 100; 0 .. 99 is free again; 30 goes to its front; for 18 at a multiple of 16 the search
    // asks for 33 units, takes the 70 at 30, and leaves 2 in front: 30 + 2 = 32
    const { state, note } = lab.open(HEAP + "a100.a50.f0.a30.b18-16"), snap = d.decoder.snapshot(state.world.pool);
    same("S7", "the note", note, "");
    same("S7", "the blocks worked out by hand", Array.from(snap.off, (o, i) => o + "+" + snap.size[i] + (snap.live[i]
        ? "" : " free")).join(), "0+30,30+2 free,32+18,50+50 free,100+50,150+874 free");
    // the random steps are those of the stream with the seed of the address, on the pool that the page names
    for (const seed of [1, 2, 2147483647]) {
        const K = d.kernels, stream = K.createStream(seed, 64, 7);
        const w = K.createWorld(new d.decoder.RangeAllocator(1024, 40), stream, false);
        for (let i = 0; i < 300; i++) K.step(w);
        same("S7", "300 random steps of seed " + seed, picture(d, lab.open(HEAD("heap") + "&seed=" + seed
            + "&acts=r300").state), picture(d, { world: w }));
    }
    // the ends: as many random steps as an address holds, and as many actions
    const long = lab.open(BEGIN.heap).state, only = { alloc: true, free: true, random: false, play: false };
    same("S7", "steps up to the end", lab.tick(long, 70000), 65536);
    same("S7", "steps behind the end", lab.tick(long, 1), 0);
    for (const k of [0, -1, NaN]) same("S7", "steps of tick(" + k + ")", lab.tick(lab.open("").state, k), 0);
    for (const k in only) same("S7", "at the last step, " + k, long.scene.can(long)[k], only[k]);
    yes("S7", "the end is not said", /Press "Reset"/.test(long.scene.stop(long)));
    same("S7", "the address at the end", lab.link(long), BEGIN.heap + "r65536");
    same("S7", "its note", lab.open(lab.link(long)).note, "");
    const many = lab.open(HEAP + new Array(199).fill("a1").join(".")).state, before = picture(d, many);
    const say = many.scene.actions;
    say.free(many);
    const rest = picture(d, many), link = lab.link(many);
    yes("S7", "the last action was not done", rest !== before);
    for (const k of ["alloc", "free", "random", "grow"]) {
        same("S7", "at the last action, " + k, many.scene.can(many)[k], false);
        yes("S7", "the end is not said by " + k, /Press "Reset"/.test(say[k](many, 1, 1)));
    }
    same("S7", "a step without room", lab.tick(many, 5), 0);
    same("S7", "the picture without room", picture(d, many), rest);
    same("S7", "the address without room", lab.link(many), link);
    same("S7", "the note of a full address", lab.open(link).note, "");
}

// --- scene 01 ------------------------------------------------------------------------------------
const AGREES = " The search, worked out before the call, had said the same.";
/** By hand: 40 blocks need 82 rows, so a handle is 128 * owner + row, and the rows are given out from 2 up. */
function checkHeap(d) {
    const s = d.lab.open("").state, { actions: a } = s.scene;
    const view = () => s.scene.view(s), strip = () => view().strips[0];
    const says = (got, want) => same("heap", "the sentence", got, want);
    const frame = (off, size, live) => {
        const { snap, changed } = strip();
        same("heap", "the block that is framed", changed < 0 ? "none" : [snap.off[changed], snap.size[changed],
            snap.live[changed]].join(), off < 0 ? "none" : [off, size, live].join());
    };
    says(s.said, "Nothing is used yet. The range has 1,024 units.");
    same("heap", "free at the start", s.scene.can(s).free, false);
    says(a.free(s), "No block is in use, so there is nothing to free.");
    says(a.move(s, "next"), "No block is in use, so there is nothing to free.");
    says(a.alloc(s, 100, 1), "alloc(100) answered the handle 130. The block begins at place 0." + AGREES);
    frame(0, 100, 1);
    says(a.alloc(s, 50, 1), "alloc(50) answered the handle 131. The block begins at place 100." + AGREES);
    frame(100, 50, 1);
    same("heap", "the mark is on the new block", strip().cursor, 1);
    says(a.move(s, "before"), "Chosen: the block of 100 units at place 0.");
    same("heap", "the text behind the strip", strip().more, " Chosen: the block of 100 units at place 0.");
    says(a.pick(s, 149.9), "Chosen: the block of 50 units at place 100.");
    says(a.pick(s, 150), "Place 150 is free. Choose a block that is in use.");
    says(a.move(s, "last"), "Chosen: the block of 50 units at place 100.");
    says(a.move(s, "first"), "Chosen: the block of 100 units at place 0.");
    says(a.free(s), "The block of 100 units at place 0 is free again. No neighbour was free, so nothing was joined.");
    frame(0, 100, 0);
    // 33 units are looked for: the 100 at 0 are the smallest list above, and 0 is a multiple of 16
    says(a.alloc(s, 18, 16), "allocAligned(18, 16) answered the handle 132. The block begins at place 0." + AGREES);
    says(a.alloc(s, 5000, 1), "alloc(5000) answered -1, no space. Only 956 units are free." + AGREES);
    frame(-1);
    says(a.alloc(s, 900, 1), "alloc(900) answered -1, no space. 956 units are free in 2 ranges, and the largest "
        + "range has 874." + AGREES);
    // no list above the one of 874 .. : 874 + 2 - 1 = 875 is looked for, and the last try finds 874
    // at 150, a multiple of 2. It is taken whole, so its own row carries the block: row 1, which had no owner yet
    says(a.alloc(s, 874, 2), "allocAligned(874, 2) answered the handle 129. The block begins at place 150." + AGREES);
    says(a.free(s), "The block of 874 units at place 150 is free again. No neighbour was free, so nothing was joined.");
    says(a.alloc(s, 874, 4), "allocAligned(874, 4) answered -1, no space. 956 units are free in 2 ranges, and the "
        + "largest range has 874. No free range has room for it at a multiple of 4." + AGREES); // 150 is none
    const bad = "The size and the alignment have to be whole numbers from 1 to 8,192.", link = d.lab.link(s);
    for (const [size, align] of [[0, 1], [8193, 1], [NaN, 1], [1.5, 1], [5, 0], [5, NaN]]) {
        says(a.alloc(s, size, align), bad);
        says(a.search(s, size, align), bad);
    }
    same("heap", "the address after bad numbers", d.lab.link(s), link);
    says(a.grow(s), "The range has 2,048 units now. 0 blocks moved.");
    // free: 82 at 18, and 1,898 at 150. Sizes 82 and 83 share the tenth list of the line that begins at 64
    const steps = ["The search turns to the list for free ranges of 40 units.",
        "It reads the bits of the line that starts at 32. Only those from column 9 on are used.",
        "It reads the bits of the lines. Only those from the line that starts at 64 on are used.",
        "It reads the bits of the line that starts at 64. Only those from column 0 on are used.",
        "The search turns to the list for free ranges of 82 to 83 units.",
        "It looks at the free range of 82 units at place 18. That is enough. That is the whole search: 1 look at free "
            + "ranges, 3 words of bits. alloc(40) is not made yet. It will give place 18."];
    steps.forEach((want, i) => {
        says(a.search(s, 40, 1), want);
        const { lists, strips: [one] } = view(), end = i === 5;
        same("heap", "steps of the search that are drawn", lists.steps.length, i + 1);
        same("heap", "the list that is framed", lists.target, end ? 73 : -1);
        same("heap", "dots on the strip", one.seen.join(), end ? "1" : "");
        yes("heap", "the dot is not explained", one.more.startsWith(" A dot marks") === end);
    });
    frame(18, 82, 0);
    says(a.search(s, 40, 1), steps[0]);
    says(a.search(s, 41, 1), "The search turns to the list for free ranges of 41 units.");
    // rows 2, 3 and 4 were given out before, and nothing was given back
    says(a.alloc(s, 40, 1), "alloc(40) answered the handle 133. The block begins at place 18." + AGREES);
    same("heap", "a search is still drawn after the call", view().lists.steps, null);
    while (s.world.pool.liveBlocks < 40) a.alloc(s, 1, 1);
    says(a.alloc(s, 1, 1), "alloc(1) answered -2, no blocks. 40 blocks are in use, and that is the limit here, "
        + "however much is free." + AGREES);
    says(a.search(s, 1, 1), "That is the whole search: 0 looks at free ranges, 0 words of bits. alloc(1) is not "
        + "made yet. It will answer -2.");
    says(s.scene.stop(s), "0 random steps so far. The answer was -1 for 3 requests and -2 for 1 request.");
    const cells = Object.fromEntries(d.renderers.panel.cells(d.renderers.panel.model(view().panel)));
    same("heap", "the panel's -1", cells["Answers -1, no space"], "3");
    same("heap", "the panel's -2", cells["Answers -2, no blocks"], "1");
    a.search(s, 40, 1);
    a.grow(s);
    same("heap", "a search is still drawn after growing", view().lists.steps, null);
    says(a.grow(s), "The range has 8,192 units now. 0 blocks moved.");
    same("heap", "growing further", s.scene.can(s).grow, false);
    says(a.grow(s), "This scene does not grow the range beyond 8,192 units.");
    same("heap", "lines of lists", view().lists.lines, 10);

    // two free ranges of 10 units, and 20 asked for: as many as are free
    const split = d.lab.open(HEAP + "a10.a1.a10.a1003.f0.f11").state;
    says(split.scene.actions.alloc(split, 20, 1), "alloc(20) answered -1, no space. 20 units are free in 2 ranges, and "
        + "the largest range has 10." + AGREES);
    // 1,023 units are free behind the first one, and the next multiple of 8,192 after 0 is behind the range
    const far = d.lab.open(HEAP + "a1").state;
    says(far.scene.actions.alloc(far, 100, 8192), "allocAligned(100, 8192) answered -1, no space. 1,023 units are free "
        + "in 1 range, and the largest range has 1,023. No free range has room for it at a multiple of "
        + "8,192." + AGREES);
    // free are 131 at 0 and 128 at 132, both in the list of 128 to 131, the 128 first. 130 + 2 - 1 = 131 units are
    // looked for, no list is above, and the last try looks at the 128 again. The 131 at place 0 would have done
    const missed = d.lab.open(HEAP + "a131.a1.a128.a1.a763.f0.f132").state;
    says(missed.scene.actions.alloc(missed, 130, 2), "allocAligned(130, 2) answered -1, no space. 259 units are free "
        + "in 2 ranges, and the largest range has 131. allocAligned can say no although a free range is just large "
        + "enough. alloc cannot." + AGREES);
    // the 131 are as many as asked for: 131 + 2 - 1 = 132 are looked for, and again only the 128 is looked at
    says(missed.scene.actions.alloc(missed, 131, 2), "allocAligned(131, 2) answered -1, no space. 259 units are free "
        + "in 2 ranges, and the largest range has 131. allocAligned can say no although a free range is just large "
        + "enough. alloc cannot." + AGREES);

    // from 32 to 63 every size has a list of its own, all in line 1, so that of 63 is the last one there
    const edge = d.lab.open("").state;
    edge.scene.actions.search(edge, 63, 1);
    says(edge.scene.actions.search(edge, 63, 1), "It reads the bits of the line that starts at 32. Its own list is the "
        + "last one there, so none of them is used.");

    // an alignment of 1 is alloc and not allocAligned(.., 1): free are 131 at 0 and, in front of it in the same list,
    // 128 at 132. alloc goes through that list, allocAligned looks at its first range only. Rows 2 to 5 and 1 are taken
    const walk = d.lab.open(HEAP + "a131.a1.a128.a1.a763.f0.f132").state;
    says(walk.scene.actions.search(walk, 130, 1), "The search turns to the list for free ranges of 128 to 131 units.");
    says(walk.scene.actions.search(walk, 130, 1), "It looks at the free range of 128 units at place 132. That is "
        + "not enough.");
    says(walk.scene.actions.alloc(walk, 130, 1), "alloc(130) answered the handle 134. The block begins at place 0."
        + AGREES);

    // the button for one random step does what tick() does, tells it, and what path() says holds in every step
    const seen = {};
    for (let seed = 1; seed <= 10; seed++) {
        const one = d.lab.open(HEAD("heap") + "&seed=" + seed + "&acts=").state;
        const all = d.lab.open(d.lab.link(one)).state, own = ownHeap(seed);
        for (let i = 0; i < 400; i++) {
            const said = one.scene.actions.random(one);
            says(said, told(own).said);
            const kind = /answered -1/.test(said) ? "noSpace"
                : /answered -2/.test(said) ? "noBlocks" : /answered the handle/.test(said) ? "granted"
                    : /is free again/.test(said) ? "freed" : /never got/.test(said) ? "nothing" : "other";
            seen[kind] = (seen[kind] || 0) + 1;
            if (/answered/.test(said)) {
                yes("heap", "a request is not compared: " + said, one.agrees && said.endsWith(AGREES));
            }
            d.lab.tick(all, 1);
            if (i % 40 === 0) same("heap", "the picture after random steps", picture(d, one), picture(d, all));
        }
        same("heap", "the address after random steps", d.lab.link(one), d.lab.link(all));
    }
    assert.deepEqual(Object.keys(seen).sort(), ["freed", "granted", "noBlocks", "noSpace", "nothing"]);
}

// --- the pictures --------------------------------------------------------------------------------
/** Writes down lines, dots and texts with their pen; everything else goes to the recorder of checks.mjs. */
function drawing() {
    const under = recorder(), out = [];
    let dash = "", points = [], round = [], pen = {};
    return new Proxy({}, {
        get(_, k) {
            if (k === "out") return out;
            return (...a) => {
                under[k](...a);
                if (k === "setLineDash") dash = a[0].join();
                if (k === "beginPath") { points = []; round = []; }
                if (k === "moveTo") points.push("M" + a.join());
                if (k === "lineTo") points.push(a.join());
                if (k === "arc") round.push(a.join());
                if (k === "stroke" || k === "fill") {
                    out.push({ what: k, points: points.join(" "), round: round.join(" "), dash, width: pen.lineWidth,
                        color: k === "fill" ? pen.fillStyle : pen.strokeStyle });
                }
                if (k === "fillText" || k === "fillRect") out.push({ what: k, at: a.join(), color: pen.fillStyle });
            };
        },
        set(_, k, v) { under[k] = v; pen = { ...pen, [k]: v }; return true; },
    });
}
function runOf(name, curve, count, refused) { return { name, curve: Float64Array.from(curve), count, refused }; }
/** 100 pixels for each request, one for each unit: x = 8 + 100 k, y = 142 - units. */
function checkCurve(d) {
    const { curve } = d.renderers, geom = { x: 0, y: 0, w: 416, h: 142, colors: COLORS };
    const lines = (m, g2 = geom) => {
        const g = drawing();
        curve.draw(g, m, g2);
        return g.out;
    };
    const told = (o) => [o.points || o.round, o.color, o.width, o.dash].join(" | ");
    const a = runOf("lite-tlsf", [10, 30, 60, 55], 3, 50), b = runOf("HalfFit", [10, 30, 25, 0], 2, 40);
    const m = curve.model({ length: 100, requests: 4, a, b }), out = lines(m), strokes = out.filter((o) => o.what
        === "stroke").map(told);
    const pen = { a: " | used | 6 | ", gap: " | hole | 3 | ", b: " | ink | 1.5 | 6,5", mark: " | changed | 2.5 | " };
    const ring = (x, y) => [x, y, 6, 0, 7].join() + pen.mark;
    const cross = (x, y) => "M" + (x - 5) + "," + (y - 5) + " " + (x + 5) + "," + (y + 5) + " M" + (x - 5) + ","
        + (y + 5) + " " + (x + 5) + "," + (y - 5) + pen.mark;
    /** Both lines of a: the wide one, and the colour of the ground on it. */
    const double = (points) => [points + pen.a, points + pen.gap];
    const want = [...double("M8,142 108,132 208,112 308,82 408,87"), "M8,142 108,132 208,112 308,117" + pen.b,
        ...double("M8,10 40,10"), "M8,30 40,30" + pen.b, ring(408, 87), ring(24, 10), cross(308, 117), cross(24, 30)];
    same("curve", "lines and marks", strokes.join("\n"), want.join("\n"));
    same("curve", "names", out.filter((o) => o.what === "fillText").map((o) => o.at + " " + o.color).join("\n"),
        "lite-tlsf: no space at request 4,48,10 ink\nHalfFit: no space at request 3,48,30 ink");
    same("curve", "ground", told(out.find((o) => o.what === "fillRect")) + out.find((o) => o.what === "fillRect").at,
        " | hole |  | 8,42,400,100");
    same("curve", "text", curve.text(m), "The line is the number of units in use, up to the whole range at the top "
        + "edge. lite-tlsf found no space for request 4, which asked for 50 units. Then 55 of 100 units were in use, "
        + "55.0% (the ring). HalfFit found no space for request 3, which asked for 40 units. Then 25 of 100 units were "
        + "in use, 25.0% (the cross).");
    same("curve", "note", curve.note(m, 416), "");

    // both refused at the same request: both marks at one place, both names say it
    const twin = curve.model({ length: 100, requests: 4, a: { ...b, name: "lite-tlsf" }, b }), both = lines(twin);
    const marks = both.filter((o) => o.what === "stroke" && o.color === "changed").map(told);
    same("curve", "marks at one place", marks.join("\n"), [ring(308, 117), ring(24, 10), cross(308, 117),
        cross(24, 30)].join("\n"));
    // before the first request, and in the middle: no mark, and nothing drawn that was not played
    const none = curve.model({ length: 100, requests: 4, a: runOf("A", [0, 0, 0, 0], 0, 0),
        b: runOf("B", [10, 9, 9, 9], 1, 0) });
    same("curve", "lines at the beginning", lines(none).filter((o) => o.what === "stroke").map(told).join("\n"),
        [...double("M8,142"), "M8,142 108,132" + pen.b, ...double("M8,10 40,10"), "M8,30 40,30" + pen.b].join("\n"));
    yes("curve", "the text at the beginning: " + curve.text(none), curve.text(none).endsWith("A has served 0 of 4 "
        + "requests. B has served 1 of 4 requests."));
    // 1,000 requests on 100 pixels: every tenth, and the last one served, 995
    const many = runOf("A", Array.from({ length: 1000 }, (_, k) => k % 90), 995, 0), narrow = { ...geom, w: 116 };
    const dense = curve.model({ length: 100, requests: 1000, a: many, b: { ...many, name: "B" } });
    const parts = lines(dense, narrow).filter((o) => o.what === "stroke").map((o) => o.points.split(" "));
    same("curve", "points of a long line", parts[0].length, 101);
    same("curve", "its second point", parts[0][1], "9,133"); // request 10: 9 units
    same("curve", "its last point", parts[0][100], "107.5,138"); // request 995: 994 % 90 = 4 units
    for (const k of [1, 2]) same("curve", "line " + k + " on it", parts[k].join(), parts[0].join());
    same("curve", "note of a long line", curve.note(dense, 116),
        " Drawn: one point for every 10 requests, and the last one.");

    const good = { length: 100, requests: 4, a, b };
    for (const [what, said, change] of [
        ["no run", /no run/, () => null], ["no length", /no field length/, ({ length, ...x }) => x],
        ["length 0", /length is not/, (x) => ({ ...x, length: 0 })],
        ["half a request", /requests is not/, (x) => ({ ...x, requests: 4.5 })],
        ["no line", /b: no line/, (x) => ({ ...x, b: null })],
        ["a line without a name", /name is no text/, (x) => ({ ...x, a: { ...a, name: "" } })],
        ["a line without count", /no field count/, (x) => ({ ...x, a: { name: "A", curve: a.curve, refused: 0 } })],
        ["another kind of table", /not a Float64Array/, (x) => ({ ...x, a: { ...a, curve: [1, 2, 3, 4] } })],
        ["refused is true", /refused is not/, (x) => ({ ...x, a: { ...a, refused: true } })],
        ["more requests than there are", /more requests/, (x) => ({ ...x, a: { ...a, count: 5, refused: 0 } })],
        ["a refusal behind the end", /behind the last/, (x) => ({ ...x, a: { ...a, count: 4 } })],
        ["lines that part too early", /part at request 2/, (x) => ({ ...x, b: { ...b,
            curve: Float64Array.of(10, 31, 25) } })],
        ["more units than the range has", /outside the range/, (x) => ({ ...x, length: 59 })],
        ["no number", /outside the range/, (x) => ({ ...x, a: { ...a, curve: Float64Array.of(10, 30, NaN, 5) } })],
    ]) {
        let error = null;
        try { curve.model(change(good)); } catch (e) { error = e; }
        yes("curve", "the model takes " + what, error !== null);
        yes("curve", "the model says of " + what + ": " + error.message, said.test(error.message));
    }
}

/** Lists that the lesson shows: after every two buttons, along its slider, and with holes put in and taken away. */
function lessonLists(STEPS) {
    const out = [], note = (step, s) => { if (s.view.lists) out.push({ step: step.id, ...s.view.lists }); };
    const press = (a, s) => { if (a !== null && (a.needs === undefined || a.needs(s))) a.run(s); };
    for (const step of STEPS) {
        const all = [null, ...step.actions];
        for (const a of all) for (const b of all) {
            const s = step.start();
            press(a, s);
            press(b, s);
            note(step, s);
        }
        const s = step.start(), roll = dice(step.id);
        if (step.slider) {
            for (let n = step.slider.min; n <= step.slider.max; n += 37) { step.slide(s, n); note(step, s); }
        }
        if (step.toggle) {
            for (let i = 0; i < 60; i++) {
                step.toggle(s, 1 + roll(s.view.lists.lines * 32 - 1));
                note(step, s);
                press(step.actions[0], s);
                note(step, s);
            }
        }
    }
    return out;
}
/** They look as they would without any dot, at every width: no list of the lesson ever holds ten holes. */
function checkLessonLists(d) {
    const { lists } = d.renderers, { fits } = lists, all = lessonLists(d.lesson.STEPS);
    for (const { step, snap, lines, steps = null, target = -1, cursor = -1 } of all) {
        const m = lists.model(snap);
        yes("lists", "step " + step + " of the lesson has a list with ten holes", lists.held(m).every((n) => n < 10));
        for (const w of [288, 314, 343, 1036]) {
            const [as, plain] = [fits, () => true].map((f) => {
                const g = recorder();
                lists.fits = f;
                try { lists.draw(g, m, { x: 0, y: 0, w, h: 208, lines, steps, target, cursor, colors: COLORS }); }
                finally { lists.fits = fits; }
                return g.log.join("\n");
            });
            yes("lists", "step " + step + " of the lesson draws a dot for a digit at " + w + " pixels", as === plain);
        }
    }
    assert.ok(all.length >= 100, "the lesson shows only " + all.length + " lists");
}
/** 12 free ranges of 8 units, one of 20, three of 40: one number of two digits, two of one. */
function checkLists(d) {
    const { lists, strip } = d.renderers;
    const pool = d.lesson.poolWithHoles([...new Array(12).fill(8), 20, 40, 40, 40]), snap = d.decoder.snapshot(pool);
    const m = lists.model(snap), at = (w) => ({ x: 0, y: 0, w, h: 100, lines: 10, colors: COLORS });
    const draw = (w) => {
        const g = drawing();
        lists.draw(g, m, at(w));
        return g.out;
    };
    const cw = (w) => (w - 58) / 32, mid = (w, c) => 58 + c * cw(w) + cw(w) / 2;
    const numbers = (w) => draw(w).filter((o) => o.what === "fillText" && o.color === "onUsed").map((o) => o.at);
    const dots = (w) => draw(w).filter((o) => o.what === "fill" && o.color === "onUsed").map((o) => o.round);
    // 343 pixels are what a page of 375 leaves: 8.9 pixels for a cell
    same("lists", "numbers in wide cells", numbers(1100).join(" "), ["12," + mid(1100, 8) + ",5", "1," + mid(1100, 20)
        + ",5", "3," + mid(1100, 8) + ",15"].join(" "));
    same("lists", "dots in wide cells", dots(1100).join(" "), "");
    same("lists", "numbers in narrow cells", numbers(343).join(" "), "1," + mid(343, 20) + ",5 3," + mid(343, 8)
        + ",15");
    same("lists", "dots in narrow cells", dots(343).join(" "), mid(343, 8) + ",5,2,0,7");
    const left = " Not drawn: the last 16 lines, for sizes from 16,384 up, with 0 free blocks.";
    same("lists", "note beside wide cells", lists.note(m, at(1100)), left);
    same("lists", "note beside narrow cells", lists.note(m, at(343)), left
        + " A dot in a cell stands for a number that has no room there.");
    same("lists", "note with one line", lists.note(m, { ...at(1100), lines: 1 }), " Not drawn: the last 25 lines, for "
        + "sizes from 32 up, with 3 free blocks.");
    same("lists", "note with all lines", lists.note(m, { ...at(1100), lines: 26 }), "");

    // 288 pixels leave 7.2 for a cell: a single digit is written all the same
    same("lists", "numbers in the narrowest cells", numbers(288).join(" "), "1," + mid(288, 20) + ",5 3," + mid(288, 8)
        + ",15");
    same("lists", "dots in the narrowest cells", dots(288).join(" "), mid(288, 8) + ",5,2,0,7");
    checkLessonLists(d);

    // the mark on the strip, 1 pixel for a unit: the first free range (8 units at 0), the block of 1 behind it, the 20
    const s = strip.model(snap), wedge = (cursor) => {
        const g = drawing();
        strip.draw(g, s, { x: 0, y: 0, w: snap.length, h: 40, colors: COLORS, cursor });
        return g.out.filter((o) => o.what === "fill").map((o) => o.points + " " + o.color).join(" ");
    };
    const tip = (x) => "M" + (x - 9) + ",0 " + (x + 9) + ",0 " + x + ",13.5 hole M" + (x - 6) + ",0 " + (x + 6)
        + ",0 " + x + ",9 ink";
    same("lists", "no mark on the strip", wedge(undefined) + wedge(-1), "");
    same("lists", "mark at the edge", wedge(0), tip(9));
    same("lists", "mark in the middle", wedge(24), tip(12 * 9 + 10)); // behind 12 times 8 + 1
}

// --- our own books -------------------------------------------------------------------------------
/** 12345 -> "12,345"; a number with its noun; whole hundredths -> "12.34". Not the functions of the page. */
const th = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
const many = (n, one, more = one + "s") => th(n) + " " + (n === 1 ? one : more);
const cents = (h) => (h / 100).toFixed(2);
const inOrder = (blocks) => [...blocks].sort((a, b) => a[0] - b[0]);
/** The free ranges between these blocks [[place, size], ..], as [place, size]: two that touch are one. */
function gaps(length, blocks) {
    const out = [];
    let at = 0;
    for (const [place, size] of [...inOrder(blocks), [length, 0]]) {
        if (place > at) out.push([at, place - at]);
        at = place + size;
    }
    return out;
}
const most = (free) => Math.max(0, ...free.map((x) => x[1]));
const units = (blocks) => blocks.reduce((sum, x) => sum + x[1], 0);
/** The blocks that a world of kernels.mjs holds, asked one by one. */
function blocksOf(w) {
    return Array.from(w.handles).filter((h) => h !== 0).map((h) => [w.pool.offsetOf(h), w.pool.sizeOf(h)]);
}
/** The line under a strip. */
function stripText(length, blocks, width) {
    const free = gaps(length, blocks), used = units(blocks), n = blocks.length + free.length;
    return th(length) + " units: " + th(used) + " used by " + many(blocks.length, "block") + ", " + th(length - used)
        + " free in " + many(free.length, "piece") + (free.length > 0 ? ", the largest has " + th(most(free)) : "")
        + "." + (4 * n > width ? " Too many to draw one by one, " + th(n) + " blocks on " + th(width)
            + " pixels: the height of a column shows how much of it is used." : "");
}
/** The table of the allocator's numbers. pool: ours, for the size of its tables. */
function truthRows(pool, blocks, limit, noSpace, noBlocks) {
    const free = gaps(pool.length, blocks), used = units(blocks);
    const bytes = Object.values(pool).reduce((sum, v) => sum + (ArrayBuffer.isView(v) ? v.byteLength : 0), 0);
    return ["Length | " + th(pool.length) + " units", "Units used | " + th(used), "Units free | "
        + th(pool.length - used), "Blocks in use | " + th(blocks.length) + " of at most " + th(limit),
    "Free pieces | " + th(free.length), "Table entries in use | " + th(blocks.length + free.length) + " of "
        + th(2 * limit + 1), "Entries worn out | 0", "Answers -1, no space | " + th(noSpace),
    "Answers -2, no blocks | " + th(noBlocks), "Size of the table | " + th(bytes) + " bytes"].join("\n");
}
/** Scene 01 as it is described: 64 things, sizes up to 128, 1,024 units and 40 blocks. */
function ownHeap(seed) {
    const K = here.kernels;
    return K.createWorld(new here.decoder.RangeAllocator(1024, 40), K.createStream(seed, 64, 7), false);
}
/** One random step on our own world: { said, place }, the sentence that belongs to it and the place that changed. */
function told(w) {
    const K = here.kernels, { pool } = w, before = blocksOf(w);
    K.nextOp(w.stream);
    const [kind, slot, size, align] = w.stream.op, old = w.handles[slot];
    if (kind === K.FREE) {
        const [place, had] = old === 0 ? [-1, 0] : [pool.offsetOf(old), pool.sizeOf(old)];
        K.applyOp(w);
        if (old === 0) {
            return { place, said: "The program gave up something that it never got, because that request had been "
                + "refused. Nothing changed." };
        }
        const joined = gaps(pool.length, before).filter((x) => x[0] + x[1] === place || x[0] === place + had).length;
        return { place, said: "The block of " + many(had, "unit") + " at place " + th(place) + " is free again. "
            + (joined === 0 ? "No neighbour was free, so nothing was joined."
                : "It was joined with " + many(joined, "free neighbour") + ".") };
    }
    K.applyOp(w);
    const h = w.answer[0], call = align === 0 ? "alloc(" + size + ")" : "allocAligned(" + size + ", " + align + ")";
    if (h > 0) {
        const place = pool.offsetOf(h);
        return { place, said: call + " answered the handle " + h + ". The block begins at place " + th(place) + "."
            + AGREES };
    }
    const free = gaps(pool.length, before), left = pool.length - units(before), isAre = (n, one) => many(n, one
        + " is", one + "s are");
    return { place: -1, said: call + " answered " + h + (h === -2 ? ", no blocks. " + isAre(before.length, "block")
        + " in use, and that is the limit here, however much is free." : left < size ? ", no space. Only "
        + isAre(left, "unit") + " free." : ", no space. " + isAre(left, "unit") + " free in "
        + many(free.length, "range") + ", and the largest range has " + th(most(free)) + "."
        + (align === 0 || most(free) < size ? "" : free.some(([at, n]) => Math.ceil(at / align) * align + size <= at
            + n)
            ? " allocAligned can say no although a free range is just large enough. alloc cannot."
            : " No free range has room for it at a multiple of " + th(align) + ".")) + AGREES };
}
/** Scene 02 as it is described: one stream without alignments, 10 units and one block for each slot. */
function ownPair(seed, slots) {
    const K = here.kernels, D = here.decoder, stream = K.createStream(seed, slots, 7, 0, true);
    const side = (pool) => ({ w: K.createWorld(pool, stream, false), requests: 0, last: 0, most: 0, sum: 0, over: 0,
        refused: 0 });
    const ours = side(new D.RangeAllocator(10 * slots, slots));
    const theirs = side(new here.firstFit.FirstFit(10 * slots, slots));
    const own = { ours, theirs, steps: 0, walked: 0, oneSide: 0, end: 10 * slots };
    const holds = (s, slot) => s.w.handles[slot] !== 0;
    /** One step, and the sentence that belongs to it. */
    own.step = () => {
        K.nextOp(stream);
        own.steps++;
        const [kind, slot, size] = stream.op, had = [ours, theirs].filter((s) => holds(s, slot)).length;
        if (kind === K.FREE) {
            for (const s of [ours, theirs]) K.applyOp(s.w);
            return ["The program gave up something that it never got, because both sides had refused it.",
                "The program freed a block that only one side had granted. That needs no search.",
                "The program freed a block of both sides. That needs no search."][had];
        }
        const looks = [D.visits(ours.w.pool, size), theirs.w.pool.visited];
        if (D.walks(ours.w.pool, size) > 0) own.walked++;
        for (const s of [ours, theirs]) K.applyOp(s.w);
        looks[1] = theirs.w.pool.visited - looks[1];
        [ours, theirs].forEach((s, i) => {
            s.requests++;
            s.last = looks[i];
            s.most = Math.max(s.most, looks[i]);
            s.sum += looks[i];
            if (looks[i] >= 3) s.over++;
            if (!holds(s, slot)) s.refused++;
        });
        if (holds(ours, slot) !== holds(theirs, slot)) own.oneSide++;
        const part = (s) => "looked at " + many(s.last, "free range") + " and " + (holds(s, slot) ? "granted it"
            : "refused it") + ".";
        return "alloc(" + size + ") was asked of both. lite-tlsf " + part(ours) + " First fit " + part(theirs);
    };
    own.apart = () => Array.from(ours.w.handles).filter((h, slot) => (h !== 0) !== holds(theirs, slot)).length;
    own.rows = () => {
        const none = "no request yet", cell = (f) => [ours, theirs].map((s) => f(s)).join(" | ");
        const some = (f) => cell((s) => (s.requests === 0 ? none : f(s)));
        return ["Counted | lite-tlsf | First fit", "Requests | " + cell((s) => th(s.requests)),
            "Free ranges looked at, last request | " + some((s) => th(s.last)), "The most in one request | "
                + some((s) => th(s.most)),
            "Mean of all requests | " + some((s) => cents(Math.round(100 * s.sum / s.requests))),
            "Requests that looked at more than two | " + cell((s) => th(s.over)), "Requests refused | "
                + cell((s) => th(s.refused))].join("\n");
    };
    own.fair = () => (ours.requests === 0 ? ["There was no request yet, so there is nothing to compare."] : [
        ours.over === 0 ? "Here no request to lite-tlsf looked at more than two." : "Here " + th(ours.over) + " of "
            + th(ours.requests) + " requests to lite-tlsf looked at more than two.",
        own.walked === 0 ? "alloc never read on in its own list." : "alloc read on in its own list for "
            + many(own.walked, "request") + ".",
        own.oneSide === 0 ? "Until now both sides granted and refused the same requests, so they hold blocks of the "
            + "same "
            + "sizes." : many(own.oneSide, "request was", "requests were") + " granted by one side only. Since the "
            + "first of them the two may hold different blocks; now " + many(own.apart(), "block is", "blocks are")
            + " held by one side only."]);
    own.stopped = () => th(own.steps) + " of " + th(own.end) + " steps are played, with " + many(ours.requests,
        "request") + " for a block.";
    return own;
}
/** One build on the first `steps` entries of a trace, until it finds no space. */
function ownRun(name, Class, t, steps) {
    const pool = new Class(t.length, t.plannedLive), live = new Map(), curve = [], { ops } = t;
    let at = 0, ids = 0, count = 0, now = 0, refused = 0, n = 0;
    for (; n < steps && at < ops.length && refused === 0; n++) {
        const o = ops[at++];
        if (o < 0) {
            const [h, size] = live.get(-o - 1);
            pool.free(h);
            live.delete(-o - 1);
            now -= size;
            continue;
        }
        const id = o === 0 ? ops[at++] : ids, size = o === 0 ? ops[at++] : o, h = pool.alloc(size);
        if (h === -1) { refused = size; curve.push(now); continue; }
        if (o === 0) {
            const [old, was] = live.get(id);
            pool.free(old);
            now -= was;
        } else {
            ids++;
        }
        live.set(id, [h, size]);
        now += size;
        curve.push(now);
        count++;
    }
    const blocks = [...live.values()].map(([h, size]) => [pool.offsetOf(h), size]);
    return { name, pool, blocks, curve: Float64Array.from(curve), count, refused, live: now, steps: n,
        done: refused > 0 || at === ops.length };
}
/** The number of allocs and resizes of a trace: every positive entry, but not the two behind a 0. */
function requestsOf(ops) {
    let n = 0;
    for (let i = 0; i < ops.length; i++) if (ops[i] >= 0) { n++; if (ops[i] === 0) i += 2; }
    return n;
}

// --- the page, on a stub document ----------------------------------------------------------------
const LOADING = "The traces are being loaded.", FRAME = 16.7;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/**
 * Opens index.html at an address and hands `use` the page p: the hand of _stub-dom.mjs, `x` = what the page did outside
 * the document, and the ways to look and to press below. files: the texts that fetch() finds, null = the real ones.
 */
async function onPage(d, name, width, hash, use, files = null) {
    const x = { writes: [], asked: [], listeners: 0, focus: null, doc: {}, media: {}, hidden: false, calm: false,
        refuse: false, shade: "", files };
    class Element extends Stub {
        addEventListener(k, f) { x.listeners++; super.addEventListener(k, f); }
        focus() { super.focus(); x.focus = this.attrs.id; }
    }
    const to = (all) => (k, f) => { x.listeners++; all[k] = f; };
    const more = ({ at, onWindow }) => {
        at.hash = hash;
        return {
            document: { get hidden() { return x.hidden; }, addEventListener: to(x.doc) },
            window: { addEventListener: to(onWindow) },
            globals: {
                location: strict({ get hash() { return at.hash; }, set hash(v) { at.hash = "#" + v;
                    onWindow.hashchange(); } }, "location"),
                // the names of the colours for their values, as _stub-dom.mjs does it, and the other scheme by x.shade
                getComputedStyle: () => strict({ getPropertyValue: (k) => " " + k.slice(2).replace(/-(.)/g, (all, c) =>
                    c.toUpperCase()) + x.shade }, "getComputedStyle"),
                history: strict({ replaceState(state, title, url) {
                    if (x.refuse) throw new Error("too many");
                    x.writes.push(url);
                    at.hash = url;
                } }, "history"),
                matchMedia: (q) => strict({ get matches() { return /reduced-motion/.test(q) && x.calm; },
                    addEventListener: (k, f) => to(x.media)(/reduced-motion/.test(q) ? "calm" : "dark", f) }, "media"),
                fetch: async (url) => {
                    const file = url.slice(url.lastIndexOf("/") + 1);
                    x.asked.push(file);
                    const text = x.files === null ? readFileSync(new URL(url), "utf8") : x.files[file];
                    return text === undefined ? { ok: false, status: 404 } : { ok: true, text: async () => text };
                },
            },
        };
    };
    await withPage(d.base, async (hand) => {
        const { $, fire, frame, frames, at } = hand, where = " at " + width + " pixels";
        const p = { ...hand, x, width,
            is: (what, got, want) => same(name, what + where, got, want),
            text: (id) => $(id).textContent, texts: (id) => $(id).children.map((c) => c.textContent),
            rows: (id) => $(id).querySelectorAll("tr").map((r) => r.children.map((c) => c.textContent).join(" | "))
                .join("\n"),
            says(what, want) { p.is("the sentence after " + what, p.text("said"), want); },
            /** After a press one frame is enough: a page that does not play asks for no more. */
            rest(what) { frame(FRAME); p.is("frames that wait after " + what, frames.length, 0); },
            click(id) { fire($(id), "click"); p.rest("a press on #" + id); },
            key(id, key, more) {
                const { stopped } = fire($(id), "keydown", { key, ...more });
                p.rest("the key " + key);
                return stopped;
            },
            on(...ids) { for (const id of ids) p.is("#" + id + " switched off", $(id).attrs["aria-disabled"],
                "false"); },
            /** A button that can do nothing says so, changes nothing, and gives its reason. */
            dead(id, want) {
                const all = () => [at.hash, p.rows("truth-rows"), x.writes.length].join("\n");
                p.is("#" + id + " switched off", $(id).attrs["aria-disabled"], "true");
                const before = all();
                p.click(id);
                p.is("the page after a press on #" + id + ", which can do nothing", all(), before);
                p.says("a press on #" + id + ", which can do nothing", want);
            },
            async loaded() {
                for (let i = 0; p.text("said") === LOADING; i++) {
                    if (i === 2000) throw new Red(name, "the page never stops loading" + where);
                    await wait(2);
                }
                p.rest("the end of loading");
            },
            async visit(to2) { at.hash = to2; hand.onWindow.hashchange(); await p.loaded(); },
            async radio(id, value) {
                for (const $in of $(id).querySelectorAll("input")) $in.checked = $in.value === value;
                fire($(id), "change");
                await p.loaded();
            },
            chosen: (id) => $(id).querySelectorAll("input").filter((i) => i.checked).map((i) => i.value).join(),
            /** Is the picture on a canvas the one that the renderer makes of our own numbers? */
            drawn(id, renderer, model, geom) {
                const { log } = $(id).ink, g = recorder();
                here.renderers[renderer].draw(g, model, { x: 0, y: 0, w: width, h: 60, colors: COLORS, ...geom });
                const got = log.slice(log.findLastIndex((l) => l.startsWith("clearRect")) + 1);
                const i = g.log.findIndex((l, k) => l !== got[k]);
                p.is("line " + i + " of the picture #" + id, i < 0 ? got.length : got[i], i < 0 ? g.log.length
                    : g.log[i]);
            },
            pictures: (id) => $(id).ink.log.filter((l) => l.startsWith("clearRect")).length,
            /** Frames until the page asks for no more. */
            run(max) {
                let n = 0;
                for (; frames.length > 0; n++) {
                    if (n === max) throw new Red(name, "the page still plays after " + max + " frames" + where);
                    frame(FRAME);
                }
                return n;
            },
        };
        await p.loaded();
        await use(p);
    }, { html: "index.html", script: "lab-page.mjs", rest: false, Element, more,
        size: () => ({ width, height: 60 }) });
}
const PLAYING = "Playing. Press \"Pause\" to stop.", END = " This is the end of the run. Press \"Reset\" to begin "
    + "again.";
const TODAY = "Which free range is taken, the places and the handle numbers are what version 1.0.1 does today, not a "
    + "promise.";

/** Everything that scene 01 shows of one state. pool: ours, in that state; changed, mark: places, -1 = none. */
function lookHeap(p, what, pool, blocks, { noSpace = 0, noBlocks = 0, changed = -1, mark = -1, search = null } = {}) {
    const D = here.decoder, R = here.renderers, snap = D.snapshot(pool, noSpace, noBlocks), used = inOrder(blocks);
    const free = gaps(pool.length, blocks), all = inOrder([...blocks, ...free]);
    const one = used.find((x) => x[0] >= mark) || used[used.length - 1], cursor = one === undefined ? -1
        : all.indexOf(one);
    const at = changed < 0 ? -1 : all.findIndex((x) => x[0] <= changed && changed < x[0] + x[1]);
    p.is("the strip's line " + what, p.text("heap-strip-fact"), stripText(pool.length, blocks, p.width)
        + (one === undefined ? "" : " Chosen: the block of " + many(one[1], "unit") + " at place " + th(one[0]) + "."));
    p.drawn("heap-strip", "strip", R.strip.model(snap), { changed: at, seen: [], cursor });
    const lists = new Map();
    for (const [, size] of free) lists.set(D.listOf(size), (lists.get(D.listOf(size)) || 0) + 1);
    const wide = (p.width - 58) / 32, small = [...lists.values()].some((n) => 8 * th(n).length > wide);
    p.is("the lists' line " + what, p.text("heap-lists-fact"), many(free.length, "free block") + " in "
        + many(lists.size, "list") + ". Every other list is empty. Not drawn: the last 16 lines, for sizes from "
            + "16,384 up, with 0 free blocks." + (small ? " A dot in a cell stands for a number that has no room "
            + "there." : "")
        + (search === null ? "" : " Thin frame: a list that was looked at. Bars: bits that were read. Thick frame: "
            + "the list that has the range."));
    p.drawn("heap-lists", "lists", R.lists.model(snap), { lines: 10, steps: search, target: -1, cursor: -1 });
    // seven rows around the one that counts
    const mid = at >= 0 ? at : Math.max(cursor, 0), from = Math.max(0, Math.min(mid - 3, all.length - 7));
    const cells = R.table.cells(R.table.model(snap), from, Math.min(all.length, from + 7));
    p.is("the allocator's table " + what, p.rows("heap-rows"), [R.table.head, ...cells].map((r) => r.join(" | "))
        .join("\n"));
    p.is("the rows marked " + what, p.$("heap-rows").querySelector("tbody").children.map((r) => r.className).join(),
        cells.map((c, i) => (at < 0 ? "" : from + i === at ? "changed" : Math.abs(from + i - at) === 1 ? "next" : ""))
            .join());
    p.is("the table's line " + what, p.text("heap-rows-fact"), "One entry for each block, used or free, in the "
        + "order of the range." + (all.length > 7 ? " Shown: 7 of " + th(all.length) + "." : ""));
    p.is("the numbers " + what, p.rows("truth-rows"), truthRows(pool, blocks, 40, noSpace, noBlocks));
}
/** Scene 01 on the page: every button and every key. The places are worked out by hand. */
function checkHeapPage(d, width = 1100) {
    const at0 = HEAD("heap") + "&seed=1&acts=", D = here.decoder;
    return onPage(d, "page heap", width, "", async (p) => {
        const { $, x, at, fire, is, click, says, dead } = p, address = (what, want) => is("the address after " + what,
            at.hash, want);
        is("the note of a page without an address", p.text("note"), "");
        is("addresses written by opening", x.writes.length, 0);
        await p.visit(at0);
        is("#mark hidden in scene 01", $("mark").hidden, false);
        is("the mark", p.text("mark"), TODAY);
        is("the foot", p.text("foot"), "This page runs version 1.0.1 of lite-tlsf in your browser. Every strip, list "
            + "and table of blocks is drawn from the allocator that it belongs to, as it is now. The line in \"How "
            + "full\" comes from the requests that were played.");
        is("the line about the address", p.text("address"), "The address of this page holds what was done in this "
            + "scene, so the same address gives the same blocks. The marks in the pictures and a search that is shown "
            + "are not in it.");
        yes("page heap", "the page does not say how to choose a block",
            p.text("lead").includes("To choose a block, click "
            + "it in the strip or use the arrow keys there."));
        is("the label of the seed", $("heap-seed").of.textContent.trim(),
            "Seed of the random steps, for the next Reset");
        const pool = new D.RangeAllocator(1024, 40), look = (what, blocks, o) => lookHeap(p, what, pool, blocks, o);
        says("the start", "Nothing is used yet. The range has 1,024 units.");
        look("at the start", []);
        dead("free", "No block is in use, so there is nothing to free.");
        p.on("search", "alloc", "random", "heap-play", "grow");
        click("search");
        says("the first press on #search", "The search turns to the list for free ranges of 100 to 101 units.");
        look("in the search", [], { search: [{ kind: "list", list: D.listOf(100) }] });
        address("a search", at0);
        click("alloc");
        const a = pool.alloc(100);
        says("alloc", "alloc(100) answered the handle 130. The block begins at place 0." + AGREES);
        address("alloc", at0 + "a100");
        look("after alloc", [[0, 100]], { changed: 0, mark: 0 });
        p.on("free");
        $("size").value = 50;
        $("align").value = 16;
        click("alloc"); // behind the 100 the first multiple of 16 is 112
        const b = pool.allocAligned(50, 16);
        says("allocAligned", "allocAligned(50, 16) answered the handle 131. The block begins at place 112." + AGREES);
        address("allocAligned", at0 + "a100.b50-16");
        look("after allocAligned", [[0, 100], [112, 50]], { changed: 112, mark: 112 });
        $("size").value = "";
        for (const id of ["alloc", "search"]) {
            click(id);
            says(id + " without a size", "The size and the alignment have to be whole numbers from 1 to 8,192.");
        }
        address("a press without a size", at0 + "a100.b50-16");
        const first = "Chosen: the block of 100 units at place 0.", last = "Chosen: the block of 50 units at place "
            + "112.";
        for (const [key, want] of [["Home", first], ["ArrowRight", last], ["ArrowLeft", first], ["End", last]]) {
            is("the key " + key + " stopped", p.key("heap-strip", key), true);
            says("the key " + key, want);
            look("after the key " + key, [[0, 100], [112, 50]], { changed: 112, mark: want === first ? 0 : 112 });
        }
        is("the key Tab stopped", p.key("heap-strip", "Tab"), false);
        is("Ctrl and Enter stopped", p.key("heap-strip", "Enter", { ctrlKey: true }), false);
        for (const [unit, want] of [[137, last], [50, first], [106, "Place 106 is free. Choose a block that is in "
            + "use."]]) {
            fire($("heap-strip"), "pointerdown", { offsetX: (unit + 0.5) / 1024 * width });
            fire($("heap-strip"), "click");
            p.rest("a click on the strip");
            says("a click on unit " + unit, want);
        }
        look("after a click on a free place", [[0, 100], [112, 50]], { changed: 112, mark: 0 });
        is("the key Enter stopped", p.key("heap-strip", "Enter"), true);
        pool.free(a);
        says("the key Enter", "The block of 100 units at place 0 is free again. It was joined with 1 free neighbour.");
        address("the key Enter", at0 + "a100.b50-16.f0");
        look("after the key Enter", [[112, 50]], { changed: 0, mark: 0 });
        click("free");
        pool.free(b);
        says("free", "The block of 50 units at place 112 is free again. It was joined with 2 free neighbours.");
        address("free", at0 + "a100.b50-16.f0.f112");
        look("after free", [], { changed: 112, mark: 112 });
        click("grow");
        pool.grow(2048);
        says("grow", "The range has 2,048 units now. 0 blocks moved.");
        address("grow", at0 + "a100.b50-16.f0.f112.g");
        look("after grow", []);
        // an address that the browser does not take
        x.refuse = true;
        click("grow");
        is("the note", p.text("note"), "The browser did not take the new address, so the address shows an older "
            + "picture: too many.");
        x.refuse = false;
        $("heap-seed").value = "x";
        click("heap-reset");
        says("a bad seed", "The seed has to be a whole number from 1 to 2,147,483,647.");
        $("heap-seed").value = "7";
        click("heap-reset");
        address("Reset", HEAD("heap") + "&seed=7&acts=");
        is("the note after Reset", p.text("note"), "");
        const w = ownHeap(7);
        for (let i = 1; i <= 60; i++) {
            click("random");
            const { said, place } = told(w);
            says("random step " + i, said);
            lookHeap(p, "after random step " + i, w.pool, blocksOf(w), { noSpace: w.counts[1], noBlocks: w.counts[2],
                changed: place });
        }
        address("60 random steps", HEAD("heap") + "&seed=7&acts=r60");
        // the ends: 200 actions, of which 40 got a block, and the longest range
        const full = "The address of this scene is full, with 200 actions and 0 random steps. Press \"Reset\" to begin "
            + "again.";
        await p.visit(at0 + new Array(200).fill("a1").join("."));
        says("an address", "This is the picture that the address describes.");
        for (const id of ["alloc", "free", "random", "grow"]) { $("size").value = 1; dead(id, full); }
        dead("heap-play", "0 random steps so far. The answer was -1 for 0 requests and -2 for 160 requests. " + full);
        await p.visit(at0 + "g.g.g");
        dead("grow", "This scene does not grow the range beyond 8,192 units.");
        await p.visit("#hello");
        is("the note for a bad address", p.text("note"), "The address was not used, because it is not a list of names "
            + "and values. This is the beginning of the scene.");
        says("a bad address", "Nothing is used yet. The range has 1,024 units.");
        await p.visit(HEAD("heap") + "&seed=0&acts=");
        is("the note for a bad seed", p.text("note"), "The address was not used, because this scene has no such value "
            + "for seed. This is the beginning of the scene.");
        await p.visit(HEAD("heap") + "&seed=1");
        is("the note for a missing value", p.text("note"), "The address was not used, because the value acts is "
            + "missing. This is the beginning of the scene.");
        await p.visit("#scene=heap&v=1.0.0&seed=1&acts=");
        is("the note for another version", p.text("note"), "The address was made with version 1.0.0 of the library, "
            + "and this is 1.0.1, where the same actions can give another picture. So this is the beginning of the "
            + "scene.");
        // another colour scheme: one frame, and every colour is a new one
        x.shade = "Dark";
        x.media.dark();
        p.rest("other colours");
        const { log } = $("heap-strip").ink, now = log.slice(log.findLastIndex((l) => l.startsWith("clearRect")));
        const used = now.filter((l) => /^(fill|stroke)Style=/.test(l));
        yes("page heap", "a colour of the other scheme is still there", used.length > 0 && used.every((l) =>
            l.endsWith("Dark")));
    });
}

/** Scene 02 on the page, against ownPair(). */
function checkSamePage(d, width = 1100) {
    const D = here.decoder, R = here.renderers;
    const address = (seed, slots, n) => HEAD("same") + "&seed=" + seed + "&slots=" + slots + "&n=" + n;
    return onPage(d, "page same", width, address(3, 16, 0), async (p) => {
        const { $, at, is, click, says, dead } = p;
        const look = (own, what) => {
            const { ours, theirs } = own, mine = blocksOf(ours.w), other = blocksOf(theirs.w);
            is("the table " + what, p.rows("same-counts"), own.rows());
            const fair = p.texts("same-fair");
            is("the first sentence of the comparison", fair[0], "First fit is easy to beat on this count: it goes "
                + "through its free ranges until one is large enough. lite-tlsf has a long case too: when its first "
                + "look misses, alloc can read every free range of one list.");
            is("the comparison " + what, fair.slice(1, -1).join("\n"), own.fair().join("\n"));
            is("the first strip " + what, p.text("same-a-name") + ": " + p.text("same-a-fact"), "lite-tlsf: "
                + stripText(own.end, mine, width));
            is("the second strip " + what, p.text("same-b-name") + ": " + p.text("same-b-fact"), "First fit: "
                + stripText(own.end, other, width));
            const plain = { changed: -1, seen: [], cursor: -1 };
            p.drawn("same-a", "strip", R.strip.model(D.snapshot(ours.w.pool)), plain);
            p.drawn("same-b", "strip", R.strip.model(here.firstFit.firstFitSnapshot(theirs.w.pool)), plain);
            is("the numbers " + what, p.rows("truth-rows"), truthRows(ours.w.pool, mine, own.end / 10, ours.w.counts[1],
                ours.w.counts[2]));
        };
        is("#mark hidden in scene 02", $("mark").hidden, false);
        is("the mark", p.text("mark"), TODAY);
        is("the label of the seed", $("same-seed").of.textContent.trim(), "Seed of the requests, for the next Reset");
        says("the start", "Nothing is played yet. The range has 160 units, and there are 16 slots.");
        const own = ownPair(3, 16);
        look(own, "at the start");
        p.on("same-step", "same-play");
        while (own.steps < 160) {
            const want = own.step();
            click("same-step");
            says("step " + own.steps, want);
            look(own, "after step " + own.steps);
        }
        is("the address at the end", at.hash, address(3, 16, 160));
        dead("same-step", END.slice(1));
        dead("same-play", own.stopped() + END);
        is("the button at the end", p.text("same-play"), "Play");
        for (const slots of [4096, 16384, 256]) {
            await p.radio("slots", String(slots));
            is("the address after " + slots + " slots", at.hash, address(3, slots, 0));
            says(slots + " slots", "Nothing is played yet. The range has " + th(10 * slots) + " units, and there are "
                + th(slots) + " slots.");
        }
        $("same-seed").value = "9";
        click("same-reset");
        is("the address after Reset", at.hash, address(9, 256, 0));
        $("same-seed").value = "0";
        await p.radio("slots", "16");
        says("a bad seed", "The seed has to be a whole number from 1 to 2,147,483,647.");
        is("the slots shown after a bad seed", p.chosen("slots"), "256");
        $("same-seed").value = "9";
        p.fire($("same-play"), "click");
        says("Play", PLAYING);
        p.run(1000);
        const long = ownPair(9, 256);
        while (long.steps < 2560) long.step();
        says("playing to the end", long.stopped() + END);
        look(long, "after playing to the end");
        // with this seed alloc reads on in its own list, which is rare
        await p.visit(address(1, 4096, 40000));
        const rare = ownPair(1, 4096);
        while (rare.steps < 40000) rare.step();
        says("an address", rare.stopped());
        yes("page same", "alloc never read on, so its sentence was not met", rare.walked > 0 && rare.oneSide > 0);
        look(rare, "from an address");
        is("the slots shown", p.chosen("slots"), "4096");
    }).then(() => {
        // "more than two" for lite-tlsf comes up in no run that is known, so the counts are put there by hand
        const { state } = d.lab.open(address(3, 16, 100)), P = here.pair, c = state.pair.tlsfCounts;
        c[P.REQUESTS] = 1234;
        for (const [n, want] of [[1, "Here 1 of 1,234 requests"], [1200, "Here 1,200 of 1,234 requests"]]) {
            c[P.OVER_TWO] = n;
            same("page same", "the sentence", state.scene.view(state).fair[1], want
                + " to lite-tlsf looked at more than two.");
        }
        for (const slots of [256, 4096, 16384]) {
            const { pace } = d.lab.open(address(1, slots, 0)).state, frames = 10 * slots / pace;
            yes("page same", "a run of " + slots + " slots takes " + frames + " frames", frames >= 250
                && frames <= 1000);
        }
        // every kind of step, on more seeds
        const met = new Set();
        for (let seed = 1; seed <= 20; seed++) {
            const own = ownPair(seed, 16), s = d.lab.open(address(seed, 16, 0)).state;
            while (own.steps < 160) {
                const want = own.step();
                same("page same", "step " + own.steps + " of seed " + seed, s.scene.actions.step(s), want);
                met.add(want.replace(/\d+|ranges?|(granted|refused)(?= it\.)/g, (w) => (/\d|range/.test(w) ? "" : w)));
            }
        }
        for (const some of [/granted it\. .*granted it/, /granted it\. .*refused it/, /refused it\. .*granted it/,
            /refused it\. .*refused it/, /both sides\. /, /only one side/, /never got/]) {
            assert.ok([...met].some((s) => some.test(s)), "never met: " + some);
        }
    });
}

const FILLS = JSON.parse(readFileSync(new URL("fills.json", import.meta.url), "utf8")).traces;
const HalfFit = await here.halfFit.loadHalfFit(readFileSync(new URL("../Tlsf.js", import.meta.url), "utf8"));
/** What scene 03 has to show after n steps of a trace. */
function ownFull(t, n) {
    const D = here.decoder, runs = [ownRun("lite-tlsf", D.RangeAllocator, t, n), ownRun("HalfFit", HalfFit, t, n)];
    const [ours, theirs] = runs, requests = requestsOf(t.ops), over = ours.done && theirs.done;
    return { ours, theirs, requests, over, steps: Math.max(ours.steps, theirs.steps),
        said: runs.map((r) => r.name + (r.refused > 0 ? " found no space at request " + th(r.count + 1) + "."
            : r.done ? " has granted every request of the trace." : " has granted every request so far.")).join(" ")
            + (over ? END : ""),
        curve: "The line is the number of units in use, up to the whole range at the top edge. " + runs.map((r, i) =>
            r.name + (r.refused === 0 ? " has served " + th(r.count) + " of " + th(requests) + " requests."
                : " found no space for request " + th(r.count + 1) + ", which asked for " + many(r.refused, "unit")
                    + ". Then " + th(r.live) + " of " + th(t.length) + " units were in use, "
                    + (Math.round(1000 * r.live / t.length) / 10).toFixed(1) + "% (the " + ["ring", "cross"][i] + ")."))
            .join(" "),
        why: runs.filter((r) => r.refused > 0).map((r) => {
            const free = gaps(t.length, r.blocks), low = 2 ** Math.floor(Math.log2(r.refused));
            const [lo, hi] = r === ours ? D.sizesOf(D.listOf(r.refused)) : [low, 2 * low - 1];
            return r.name + " had no space for " + many(r.refused, "unit") + ". " + many(t.length - r.live, "unit is",
                "units are") + " free in " + many(free.length, "range") + ", but the largest has " + th(most(free))
                + ". The list for " + (lo === hi ? many(lo, "unit") : th(lo) + " to " + th(hi) + " units")
                + " holds nothing that is large enough, and every list above it is empty.";
        }).join("\n") || "Neither build has refused a request yet." };
}
/** The table over all seeds: the shares from the recorded sums, the last column from the seeds themselves. */
function seedRows(all, record) {
    return ["Trace | lite-tlsf | HalfFit | Difference in points of the range, +- three standard errors",
        ...all.map((t) => {
        const { mean, error } = difference(t), share = (sum) => cents(Math.round(1e4 * sum / (40 * t.length))) + "%";
        const [a, b] = record ? [RECORD[t.name].engine.units, RECORD[t.name].half.units]
            : [t.engine, t.half].map((list) => list.reduce((x, y) => x + y, 0));
        return [t.name, share(a), share(b), (mean > 0 ? "+" : "") + cents(Math.round(100 * mean)) + " +- "
            + cents(Math.round(300 * error))].join(" | ");
    })].join("\n");
}
/** What each trace shows, said by hand: LEDGER C37 for `grow`. */
const SHOWS = { "phase-6M": "less", nodeperf: "less", msg: "less", grow: "alike" };
function verdictOf(t, shows) {
    const { mean, error } = difference(t), numbers = "(difference " + (mean > 0 ? "+" : "") + cents(Math.round(100
        * mean)) + " points, three standard errors " + cents(Math.round(300 * error)) + ").";
    return "On this trace HalfFit " + (shows === "alike" ? "is not clearly worse " + numbers
        + " So it shows nothing about"
        : "fills clearly " + shows + " of the range " + numbers + " So")
            + " the second level of lists, the 32 per power of two" + { alike: ".", less: ", helps here.",
                more: ", does harm here." }[shows];
}
function lookFull(p, what, t, own, shows, table) {
    const { is, width } = p, D = here.decoder, R = here.renderers, { ours, theirs } = own;
    const n = Math.max(1, Math.ceil(own.requests / (width - 16)));
    is("the curve's line " + what, p.text("curve-fact"), own.curve + (n === 1 ? "" : " Drawn: one point for every "
        + th(n) + " requests, and the last one."));
    p.drawn("curve", "curve", R.curve.model({ length: t.length, requests: own.requests, a: ours, b: theirs }), {});
    [[ours, "full-a", D.snapshot(ours.pool)], [theirs, "full-b", D.chain(theirs.pool)]].forEach(([run, id, snap]) => {
        is("the strip #" + id + " " + what, p.text(id + "-name") + ": " + p.text(id + "-fact"), run.name + ": "
            + stripText(t.length, run.blocks, width));
        p.drawn(id, "strip", R.strip.model(snap), { changed: -1, seen: [], cursor: -1 });
    });
    is("the reasons " + what, p.texts("why").join("\n"), own.why);
    is("the numbers " + what, p.rows("truth-rows"), truthRows(ours.pool, ours.blocks, t.plannedLive, ours.refused > 0
        ? 1 : 0, 0));
    is("the table of the seeds " + what, p.rows("seeds"), table);
    is("the row that is marked " + what, p.$("seeds").querySelector("tbody").children.map((r) => r.className).join(),
        FILLS.map((x) => (x.name === t.name ? "changed" : "")).join());
    is("the verdict " + what, p.text("verdict"), verdictOf(t, shows));
    is("the first note " + what, p.texts("full-notes")[0], "Frozen trace " + t.name + ": " + t.label + ". Played here: "
        + "the first of 40 seeds. No trace is a recording of a program.");
    is("the note about HalfFit", p.texts("full-notes")[3], "HalfFit is Tlsf.js with three edits: one list per power of "
        + "two. Like lite-tlsf, it reads its own list to the end before it says no.");
    yes("page full", "the line under the table does not speak of 40 seeds", p.text("seeds-fact").includes(", over 40 "
        + "seeds. The difference is HalfFit minus lite-tlsf."));
    is("the trace that is chosen " + what, p.chosen("trace"), t.name);
}
/** Scene 03 on the page, against ownRun(), the record of all seeds, and the numbers of fills.json. */
function checkFullPage(d, width = 1100) {
    const address = (t, n) => HEAD("full") + "&trace=" + t.name + "&n=" + n;
    return onPage(d, "page full", width, address(FILLS[0], 0), async (p) => {
        const { at, is, click, says, dead } = p, table = seedRows(FILLS, true);
        is("#mark hidden in scene 03", p.$("mark").hidden, false);
        is("the names of the traces", p.$("trace").querySelectorAll("span").map((s) => s.textContent).join("\n"),
            FILLS.map((t) => t.name + ": " + RECORD[t.name].label).join("\n"));
        yes("page full", "the page does not say what a trace is", p.text("lead").includes("A trace is a fixed list "
            + "of requests and frees."));
        for (const t of FILLS) {
            const look = (what, own) => lookFull(p, what + " of " + t.name, t, own, SHOWS[t.name], table);
            if (t !== FILLS[0]) await p.radio("trace", t.name);
            const none = ownFull(t, 0), end = ownFull(t, Infinity), half = ownFull(t, 1000);
            is("the address at the start", at.hash, address(t, 0));
            says("the start of " + t.name, "Nothing is played yet. The range has " + th(t.length) + " units, and "
                + th(none.requests) + " requests are here to be played.");
            look("at the start", none);
            p.on("full-end", "full-play");
            await p.visit(address(t, 1000));
            says("1,000 steps of " + t.name, half.said);
            look("after 1,000 steps", half);
            if (end.theirs.steps < end.ours.steps) {
                const one = ownFull(t, end.theirs.steps + 5);
                await p.visit(address(t, one.steps));
                says("the end of HalfFit alone", one.said);
                look("at the end of HalfFit alone", one);
            }
            click("full-end");
            // our own replay against the record of the benchmark
            const { engine, half: foil } = RECORD[t.name];
            is("the first refusals of our own replay", [end.ours, end.theirs].map((r) => [r.count + 1, r.live]).join(),
                [engine.first[0], foil.first[0]].join());
            says("the end of " + t.name, end.said);
            const frames = end.steps / d.lab.open(address(t, 0)).state.pace;
            yes("page full", "a run of " + t.name + " takes " + frames + " frames", frames >= 250 && frames <= 1000);
            is("the address at the end", at.hash, address(t, end.steps));
            look("at the end", end);
        }
        dead("full-end", ownFull(FILLS[3], Infinity).said);
        dead("full-play", ownFull(FILLS[3], Infinity).said);
        click("full-reset");
        is("the address after Reset", at.hash, address(FILLS[3], 0));
        p.fire(p.$("full-play"), "click");
        p.run(1000);
        says("playing to the end", ownFull(FILLS[3], Infinity).said);
        await p.visit(address(FILLS[3], 999999));
        is("the note for a number that is too large", p.text("note"),
            "The address was not used, because it goes on behind "
            + "the end of this scene. This is the beginning of the scene.");
    });
}
/** Scene 03 when its files are missing, wrong, or others than ours. Needs a copy of its own: what is loaded, stays. */
function checkLoad(d, width = 1100) {
    const start = "Nothing is played yet. The range has 2,560 units, and there are 256 slots.";
    const none = (why) => "The traces of this scene could not be loaded: " + why + ". The other scenes work. Press "
        + "\"Reset\" to try again.";
    return onPage(d, "load", width, HEAD("full") + "&trace=msg&n=0", async (p) => {
        const { $, x, at, is, click, says, fire } = p, tlsf = readFileSync(new URL("../Tlsf.js", import.meta.url),
            "utf8");
        const off = () => ["full-end", "full-play"].map((id) => $(id).attrs["aria-disabled"])
            .concat($("full-more").hidden,
            $("truth").hidden, $("mark").hidden).join();
        says("files that are missing", none("./fills.json: 404"));
        is("what is off without files", off(), "true,true,true,true,true");
        for (const id of ["full-play", "full-end"]) {
            fire($(id), "click");
            is("frames that wait after a press on #" + id, p.frames.length, 0);
            says("a press on #" + id, none("./fills.json: 404"));
        }
        click("tab-same");
        says("another scene", start);
        p.on("same-step", "same-play");
        click("same-step");
        is("the address in another scene", at.hash, HEAD("same") + "&seed=1&slots=256&n=1");
        // an answer that comes after the reader has gone on
        click("tab-full");
        says("the tab", LOADING);
        click("tab-break");
        await wait(20);
        says("a late answer", "Nothing is tried yet. Press one of the buttons.");
        x.files = { "Tlsf.js": tlsf, "fills.json": JSON.stringify({ traces: FILLS.slice(1) }) };
        click("tab-full");
        is("the address of a scene that was left before it was loaded", at.hash, HEAD("full") + "&trace=msg&n=0");
        await p.loaded();
        says("a file without a trace", none("fills.json: phase-6M: no such trace"));
        // the results of the two builds changed over, a trace that nobody refuses, and one of a single unit
        const other = FILLS.map((t) => (t.name === "msg" ? { ...t, engine: t.half, half: t.engine }
            : t.name === "grow" ? { ...t, ops: [5, 1, -1, 0, 1, 9] } : t.name === "nodeperf"
                ? { ...t, length: 2, plannedLive: 3, engine: t.engine.map(() => 1), half: t.half.map((v, i) => i % 2),
                    ops: [1, 1, -1, 1, 1] } : t));
        x.files["fills.json"] = JSON.stringify({ traces: other });
        // the files come when the reader is in another scene: they stay there, and find the names later
        click("full-reset");
        click("tab-break");
        for (let i = 0; !d.lab.sceneOf("full").ready(); i++) {
            if (i === 2000) throw new Red("load", "the files never come");
            await wait(2);
        }
        await wait(20);
        says("files that come late", "Nothing is tried yet. Press one of the buttons.");
        is("the scene after files that come late", $("break").hidden, false);
        is("the address after files that come late", at.hash, HEAD("break") + "&do=none");
        click("tab-full");
        await p.loaded();
        is("the names of the traces", p.$("trace").querySelectorAll("span").map((s) => s.textContent).join("\n"),
            FILLS.map((t) => t.name + ": " + RECORD[t.name].label).join("\n"));
        const table = seedRows(other, false), byName = (name) => other.find((t) => t.name === name);
        is("the trace of the address", p.chosen("trace"), "msg");
        lookFull(p, "of other results", byName("msg"), ownFull(byName("msg"), 0), "more", table);
        for (const [name, shows] of [["grow", "alike"], ["nodeperf", "less"]]) {
            await p.radio("trace", name);
            click("full-end");
            const t = byName(name), own = ownFull(t, Infinity);
            assert.ok(name === "grow" ? own.ours.refused === 0 : own.ours.refused === 1 && own.ours.count === 3);
            says("the end of another " + name, own.said);
            lookFull(p, "of another " + name, t, own, shows, table);
        }
        is("files read", x.asked.join(), new Array(4).fill("fills.json,Tlsf.js").join());
    }, {});
}
/** Scene 04 on the page. Handles, places and bytes are those of PLAN-A, worked out by hand. */
function checkBreakPage(d, width = 1100) {
    const { RangeAllocator } = here.decoder;
    /** The words of our own library for the handle 18, after it was freed. */
    const refusal = (again) => {
        const pool = new RangeAllocator(100, 4);
        pool.free(pool.alloc(10));
        if (again) pool.alloc(10);
        try { pool.free(18); } catch (e) { return "! threw " + e.name + ": " + e.message; }
        return "nothing";
    };
    const none = "no error", at = " => ";
    const CASES = {
        double: { said: "Refused: 5 calls were made, and 1 of them threw an error.", length: 100, blocks: [[10, 20]],
            calls: ["a = pool.alloc(10)" + at + 18, "b = pool.alloc(20)" + at + 19, "pool.free(a)" + at + none,
                "pool.free(a)" + at + refusal(false), "pool.isLive(b)" + at + true],
            outcome: "Refused. The second free threw a RangeError and changed nothing." },
        stale: { said: "Refused: 6 calls were made, and 1 of them threw an error.", length: 100,
            blocks: [[0, 10], [10, 20]],
            calls: ["old = pool.alloc(10)" + at + 18, "pool.alloc(20)" + at + 19, "pool.free(old)" + at + none,
                "now = pool.alloc(10)" + at + 34, "pool.free(old)" + at + refusal(true), "pool.isLive(now)" + at
                    + true],
            outcome: "Refused. The place belongs to a new block now. The old handle threw a RangeError, and the new "
                + "block was not touched." },
        foreign: { said: "Damage: 11 calls were made, and 1 of them threw an error.", length: 100, blocks: [],
            calls: ["mine = first.alloc(10)" + at + 18, "theirs = second.alloc(30)" + at + 18, "second.free(mine)" + at
                + none, "second.isLive(theirs)" + at + false, "first.isLive(mine)" + at + true, "mine = third.alloc(10)"
                + at + 18, "theirs = fourth.alloc(30)" + at + 18, "fourth.free(theirs)" + at + none,
            "theirs = fourth.alloc(30)" + at + 34, "fourth.free(mine)" + at + refusal(true), "fourth.isLive(theirs)"
                + at + true],
            outcome: "Damage. The handle of one instance was live in the other too, so free ended somebody else's "
                + "block without an error. In the second case the number was not live there, and free refused it. Do "
                + "not count on that." },
        overrun: { said: "Damage: 5 calls were made, and 0 of them threw an error.", length: 64, blocks: [[0, 16]],
            calls: ["a = pool.alloc(16)" + at + 18, "b = pool.alloc(16)" + at + 19,
                "bytes.fill(9, pool.offsetOf(a), pool.offsetOf(a) + 20)" + at + none, "pool.isLive(b)" + at + true,
                "pool.free(b)" + at + none],
            // 20 bytes from place 0 on, b begins at 16
            outcome: "Damage. The write went past the end of a and changed 4 bytes of b. The library cannot see "
                + "writes: its tables are unchanged, b is still live, and free(b) was accepted." },
    };
    const twos = (n) => " 2".repeat(n);
    return onPage(d, "page break", width, HEAD("break") + "&do=none", async (p) => {
        const { $, is, says, click } = p, hidden = () => ["break-more", "truth", "mark", "bytes"].map((id) =>
            $(id).hidden).join();
        says("the start", "Nothing is tried yet. Press one of the buttons.");
        is("what is hidden at the start", ["break-more", "truth", "mark"].map((id) => $(id).hidden).join(),
            "true,true,true");
        for (const [name, want] of [...Object.entries(CASES), ...Object.entries(CASES)]) {
            p.on(name);
            click(name);
            says("#" + name, want.said);
            is("the address after #" + name, p.at.hash, HEAD("break") + "&do=" + name);
            is("the calls of #" + name, $("calls").children.map((li) => li.children[0].textContent + at
                + (li.children[1].className === "threw" ? "! " : "") + li.children[1].textContent).join("\n"),
            want.calls.join("\n"));
            is("the outcome of #" + name, p.text("outcome"), want.outcome);
            is("what is hidden after #" + name, hidden(), [false, false, name !== "foreign" && name !== "stale",
                name !== "overrun"].join());
            if (name === "overrun") {
                is("the bytes", p.text("bytes"), "The bytes of b before the write:" + twos(16) + ". After it: 9 9 9 9"
                    + twos(12) + ".");
            }
            is("the numbers of #" + name, p.rows("truth-rows"), truthRows(new RangeAllocator(want.length, 4),
                want.blocks,
                4, 0, 0));
            is("what the numbers belong to", p.text("truth-fact"), name === "foreign"
                ? "The allocator named second, after it lost its block." : "The allocator after the last call.");
        }
    });
}

/** Frames: one while something plays, none when nothing does; the address after a stop and at no other time. */
function checkLoop(d, width = 1100) {
    const at0 = HEAD("heap") + "&seed=7&acts=";
    return onPage(d, "loop", width, at0, async (p) => {
        const { $, x, at, frame, frames, is, click, says } = p;
        const live = () => $("said").attrs["aria-live"], press = (id) => p.fire($(id), "click");
        /** The state after n random steps is the one that is shown. */
        const shows = (what, n) => {
            const w = ownHeap(7);
            for (let i = 0; i < n; i++) here.kernels.step(w);
            is("the numbers " + what, p.rows("truth-rows"), truthRows(w.pool, blocksOf(w), 40, w.counts[1],
                w.counts[2]));
            return "The answer was -1 for " + many(w.counts[1], "request") + " and -2 for " + many(w.counts[2],
                "request")
                + ".";
        };
        const stopped = (what, n) => {
            const answers = shows(what, n);
            says(what, many(n, "random step") + " so far. " + answers);
            is("frames that wait " + what, frames.length, 0);
            is("the address " + what, at.hash, at0 + "r" + n);
            is("the button " + what, p.text("heap-play"), "Play");
            is("#said is read out " + what, live(), "polite");
        };
        is("the button at the start", p.text("heap-play"), "Play");
        let drawn = p.pictures("heap-strip"), writes = x.writes.length;
        press("heap-play");
        is("the button while it plays", p.text("heap-play"), "Pause");
        says("Play", PLAYING);
        is("#said is read out while it plays", live(), "off");
        for (let i = 1; i <= 600; i++) {
            frame(FRAME);
            is("frames that wait while it plays", frames.length, 1);
            if (i % 150 === 0) shows("while it plays, after frame " + i, i);
        }
        is("pictures in 600 frames", p.pictures("heap-strip") - drawn, 100);
        is("addresses written while it plays", x.writes.length - writes, 0);
        click("heap-play");
        is("addresses written by Pause", x.writes.length - writes, 1);
        stopped("after Pause", 600);
        // twice as many frames in the same time are the same number of steps
        click("heap-reset");
        press("heap-play");
        for (let i = 0; i < 1200; i++) frame(8.3);
        click("heap-play");
        stopped("after 1,200 short frames", 600);
        // a hidden page stops, and does not go on by itself
        writes = x.writes.length;
        press("heap-play");
        for (let i = 0; i < 12; i++) frame(FRAME);
        x.hidden = true;
        x.doc.visibilitychange();
        p.rest("hiding the page");
        stopped("after hiding the page", 612);
        is("addresses written by hiding the page", x.writes.length - writes, 1);
        x.hidden = false;
        x.doc.visibilitychange();
        is("frames that wait when the page is back", frames.length, 0);
        // less motion: it stops, and a press of the button is one batch
        press("heap-play");
        frame(FRAME);
        x.calm = true;
        x.media.calm();
        p.rest("asking for less motion");
        is("the address after asking for less motion", at.hash, at0 + "r613");
        is("the button for less motion", p.text("heap-play"), "Play up to 60 steps");
        drawn = p.pictures("heap-strip");
        writes = x.writes.length;
        click("heap-play");
        is("the address after one batch", at.hash, at0 + "r673");
        is("pictures of one batch", p.pictures("heap-strip") - drawn, 1);
        is("addresses written by one batch", x.writes.length - writes, 1);
        says("one batch", "673 random steps so far. " + shows("after one batch", 673));
        await p.visit(HEAD("same") + "&seed=1&slots=256&n=0");
        is("the button for less motion in scene 02", p.text("same-play"), "Play up to 300 steps");
        click("same-play");
        is("the address after one batch in scene 02", at.hash, HEAD("same") + "&seed=1&slots=256&n=300");
        await p.visit(at0 + "r673");
        x.calm = false;
        x.media.calm();
        p.rest("allowing motion again");
        is("the button when motion is allowed again", p.text("heap-play"), "Play");
        // any other press, and another tab, stop it too
        press("heap-play");
        frame(FRAME);
        $("size").value = 3;
        click("alloc");
        is("the address after a press while it plays", at.hash, at0 + "r674.a3");
        press("heap-play");
        frame(FRAME);
        click("tab-break");
        click("tab-heap");
        is("the address after another tab while it plays", at.hash, at0 + "r674.a3.r1");
        // an error in a frame
        const heap = d.lab.sceneOf("heap"), { tick } = heap;
        heap.tick = () => { throw new Error("planted"); };
        try {
            press("heap-play");
            frame(FRAME);
        } finally {
            heap.tick = tick;
        }
        is("frames that wait after an error", frames.length, 0);
        is("the note about an error", p.text("note"), "Something went wrong in this page: planted. Load the page "
            + "again.");
        is("the button after an error", p.text("heap-play"), "Play");
        click("heap-reset");
        is("the note after Reset", p.text("note"), "");
        // an error while a picture is drawn
        const { strip } = d.renderers, { draw } = strip;
        strip.draw = () => { throw new Error("no pen"); };
        try { click("random"); } finally { strip.draw = draw; }
        is("the note about an error in a picture", p.text("note"), "Something went wrong in this page: no pen. Load "
            + "the page again.");
        click("heap-reset");
        // to the end of the address: it stops by itself
        await p.visit(at0 + "r65530");
        press("heap-play");
        is("frames up to the end", p.run(100), 7);
        is("the address at the end", at.hash, at0 + "r65536");
        is("Play at the end switched off", $("heap-play").attrs["aria-disabled"], "true");
    });
}

/** The tabs: names, focus, what is shown, and 200 rounds through all of them. */
function checkTabs(d, width = 1100) {
    const IDS = ["heap", "same", "full", "break"];
    return onPage(d, "tabs", width, "", async (p) => {
        const { $, x, at, is, click } = p, tab = (id) => $("tab-" + id);
        const shown = (what, id) => {
            is("the scene " + what, IDS.filter((k) => !$(k).hidden).join(), id);
            is("the tables " + what, IDS.filter((k) => !$(k + "-more").hidden).join(), id === "break" ? "" : id);
            is("the tabs " + what, IDS.map((k) => [k, tab(k).attrs["aria-selected"], tab(k).tabIndex].join(" ")).join(),
                IDS.map((k) => k + (k === id ? " true 0" : " false -1")).join());
            is("#said is read out " + what, $("said").attrs["aria-live"], "polite");
            is("the name of the panel " + what, $("panel").attrs["aria-labelledby"], "tab-" + id);
            for (const c of $(id).querySelectorAll("canvas")) {
                yes("tabs", "no line under #" + c.attrs.id, p.text(c.attrs.id + "-fact").length > 20);
            }
        };
        is("the names", IDS.map((k) => tab(k).textContent).join(), "Heap,Same work,How full,Break it");
        is("roles", [$("tabs"), ...IDS.map(tab), $("panel")].map((e) => e.attrs.role).join(),
            "tablist,tab,tab,tab,tab,tabpanel");
        shown("at the start", "heap");
        for (const [from, key, to] of [["heap", "ArrowLeft", "break"], ["break", "ArrowRight", "heap"], ["heap",
            "ArrowRight", "same"], ["same", "End", "break"], ["break", "ArrowLeft", "full"], ["full", "Home",
                "heap"]]) {
            is("the key " + key + " stopped", p.key("tab-" + from, key), true);
            is("the focus after " + key + " on " + from, x.focus, "tab-" + to);
            shown("after the key " + key, "heap");
        }
        x.focus = null;
        is("Alt and an arrow stopped", p.key("tab-heap", "ArrowLeft", { altKey: true }), false);
        is("the space key stopped", p.key("tab-heap", " "), false);
        is("the focus after other keys", x.focus, null);
        click("alloc");
        for (const id of ["same", "full", "break", "heap"]) {
            click("tab-" + id);
            await p.loaded();
            shown("after a press on " + id, id);
            is("the address after a press on " + id, at.hash, id === "heap" ? HEAD("heap") + "&seed=1&acts=a100"
                : BEGIN[id]);
        }
        const listeners = x.listeners;
        yes("tabs", "the test counts no listeners", listeners > 20);
        for (let i = 0; i < 200; i++) for (const id of ["same", "full", "break", "heap"]) click("tab-" + id);
        is("listeners after 200 rounds", x.listeners, listeners);
        shown("after 200 rounds", "heap");
        is("the address after 200 rounds", at.hash, HEAD("heap") + "&seed=1&acts=a100");
    });
}

// --- what the page says in cases that do not come up by themselves -------------------------------
const BREAK = "demo/break-it.mjs";
/** One fact of each mistake turned round, as a library would do it that behaves in another way. */
const BENT = [[BREAK, "unchanged: same(before, snap), otherLive", "unchanged: false, otherLive"],
    [BREAK, "unchanged: same(before, snap),\n        ownerLive", "unchanged: false,\n        ownerLive"],
    [BREAK, "theirsLive, mineLive,\n", "theirsLive: true, mineLive,\n"],
    [BREAK, "changed, unchanged, bLive", "changed, unchanged: false, bLive"]];
/** d: a copy with BENT. The page must not tell the sentence of a mistake whose facts are others. */
async function checkStrange(d) {
    for (const [name, calls, errors] of [["double", 5, 1], ["stale", 6, 1], ["foreign", 11, 1], ["overrun", 5, 0]]) {
        await onPage(d, "strange", 1100, HEAD("break") + "&do=" + name, (p) => {
            p.says("the address of " + name, "Not what this page expects: " + calls + " calls were made, and " + errors
                + " of them threw an error.");
            p.is("the outcome of " + name, p.text("outcome"), "This page has a sentence for what usually comes back "
                + "here, and this time it is not true. Trust the list of calls.");
        });
    }
}
/** The edge of "clear" is three standard errors. By hand: 40 differences of -132 and 68 in turn, of 1,000 units. The
 * mean is -3.2 points, each is 10 points away from it, so one standard error is 10 / sqrt(39) = 1.6013. */
function checkClear(d) {
    const turn = (a, b) => Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? a : b)), level = turn(500, 500);
    const told = (engine, half) => {
        const x = d.lab.overSeeds({ seeds: 40, length: 1000, engine, half });
        return [x.difference, x.three, x.verdict].join();
    };
    for (const [what, engine, half, want] of [["two errors below", level, turn(368, 568), "-320,480,alike"],
        ["two errors above", level, turn(632, 432), "320,480,alike"],
        ["far below", level, turn(300, 500), "-1000,480,worse"], ["far above", level, turn(700, 500),
            "1000,480,better"],
        ["no difference", level, level, "0,0,alike"]]) same("clear", what, told(engine, half), want);
}
/** Every reason of scene 03 to refuse its file. */
async function checkFiles(d) {
    const full = d.lab.sceneOf("full"), source = readFileSync(new URL("../Tlsf.js", import.meta.url), "utf8");
    const cut = (t, n) => ({ ...t, seeds: n, engine: t.engine.slice(0, n), half: t.half.slice(0, n) });
    for (const [why, change] of [["no such trace", () => null], ["no label", (t) => ({ ...t, label: "" })],
        ["no length", (t) => ({ ...t, length: 0 })], ["no requests", (t) => ({ ...t, ops: [] })],
        ["no seeds", (t) => cut(t, 1)], ["not as many seeds as the others", (t) => cut(t, 39)],
        ["not one result for every seed", (t) => ({ ...t, half: t.half.slice(1) })],
        ...[-1, FILLS[1].length + 1, 1.5, "5"].map((v) => ["a result outside the range", (t) => ({ ...t,
            engine: [v, ...t.engine.slice(1)] })])]) {
        const traces = FILLS.map((t, i) => (i === 1 ? change(t) : t)).filter((t) => t !== null);
        let said = "nothing";
        try { await full.load(async (f) => (f.endsWith(".json") ? JSON.stringify({ traces }) : source)); }
        catch (e) { said = e.message; }
        same("files", "what is said of a file with " + why, said, "fills.json: nodeperf: " + why);
    }
    same("files", "the scene is ready after wrong files", full.ready(), false);
}

// --- the files of the page -----------------------------------------------------------------------
function checkRules(d) {
    const read = (f) => readFileSync(new URL(f, d.base), "utf8"), yes9 = (what, ok) => yes("S9", what, ok);
    const html = read("index.html"), page = read("lab-page.mjs");
    for (const f of ["index.html", "lab-page.mjs", "lab.mjs"]) {
        const text = read(f), word = /\b(fast(er|est)?|slow(er|est|ly)?|recorded|real[ -]traffic)\b|\bO\(/i.exec(text);
        yes9(f + " is not ASCII", !/[^\x00-\x7F]/.test(text));
        text.split("\n").forEach((l, i) => yes9(f + ":" + (i + 1) + " is longer than 120 columns", l.length <= 120));
        yes9(f + " uses a word that the page does not use: " + (word && word[0]), word === null);
    }
    // the colours are those of the lesson, to the byte; hex comes first, and nothing else has a colour of its own
    const roots = (text) => text.match(/(@[^\n]*)?:root \{[^}]*\}/g), ours = roots(html),
        theirs = roots(read("lesson.html"));
    same("S9", "blocks of colours", ours.length, 4);
    ours.forEach((b, i) => same("S9", "block of colours " + (i + 1), b, theirs[i]));
    for (const i of [0, 2]) {
        const names = (b) => (b.match(/--[\w-]+(?=:)/g) || []).join();
        yes9("hex does not come before oklch", /#[0-9a-f]{6}/.test(ours[i]) && !/oklch/.test(ours[i])
            && /oklch\(0\.\d/.test(ours[i + 1]) && names(ours[i]) === names(ours[i + 1]));
    }
    // the curve: the double line on the ground, and the dashes on the gap in it, by the contrast formula of WCAG
    const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0.05);
    for (const i of [0, 2]) {
        const of = (name) => light(new RegExp("--" + name + ": (#[0-9a-f]{6});").exec(ours[i])[1]), hole = of("hole");
        for (const name of ["used", "ink"]) {
            const x = of(name) / hole, times = Math.max(x, 1 / x);
            yes9("the contrast of --" + name + " and --hole is " + times.toFixed(2), times >= 3);
        }
    }
    const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    const rest = ours.reduce((text, b) => text.replace(b, ""), css);
    yes9("a colour outside the blocks", !/#[0-9a-f]{3,8}\b(?=[^{}]*;)|rgb|hsl|oklch\((?!0 0 0\))/i.test(rest));
    const hover = css.indexOf("@media (hover: hover)"), end = css.indexOf("\n        }\n", hover);
    yes9(":hover where nothing hovers", hover > 0 && end > hover && !/:hover/.test(css.slice(0, hover)
        + css.slice(end)));
    yes9("an inline style", !/\sstyle\s*=|\.style\b/.test(html + page));
    yes9("something from outside", !/(src|href)="(https?:)?\/\//.test(html) && !/@import|url\(/.test(html));
    // reads that make the browser work out the layout: one, in the event that has worked it out already
    yes9("the page reads the layout", !new RegExp("offset(Y|Width|Height|Top|Left)|client(Width|Height|X|Y)|"
        + "scroll(Width|Height|IntoView)|getBoundingClientRect").test(page));
    same("S9", "reads of offsetX", page.split("offsetX").length - 1, 1);
    yes9("offsetX outside pointerdown", /\("pointerdown", \(e\) => \{[^\n]*offsetX[^\n]*\}\);\n/.test(page));
    yes9("the page makes texts of numbers", !/toLocaleString|toFixed|Intl\./.test(page));
    for (const [, id] of page.matchAll(/\$\("([\w-]+)"\)/g)) yes9("no element " + id, html.includes("id=\"" + id
        + "\""));
    yes9("the header speaks of one allocator", html.replace(/\s+/g, " ").includes("The pictures are drawn from the "
        + "allocators themselves while you click."));
    // what a reader who does not see the page is told: names, regions that are read out, places for the Tab key
    const tag = (id) => (new RegExp("<[a-z]+[^>]*\\bid=\"" + id + "\"[^>]*>").exec(html) || [""])[0].replace(/\s+/g,
        " ");
    const says = (id, ...all) => { for (const a of all) yes9("#" + id + " has no " + a, tag(id).includes(" " + a)); };
    says("note", "role=\"status\"");
    says("said", "aria-live=\"polite\"");
    says("heap-strip", "tabindex=\"0\"", "role=\"application\"", "aria-describedby=\"heap-strip-fact\"",
        "aria-label=\"The "
        + "range. Arrow keys, Home and End choose a block that is in use, Enter frees it.\"");
    says("heap-lists", "role=\"img\"", "aria-labelledby=\"heap-lists-fact\"");
    for (const id of ["same-a", "same-b", "curve", "full-a", "full-b"]) {
        says(id, "role=\"img\"", "aria-labelledby=\"" + id + "-name " + id + "-fact\"");
    }
    same("S9", "canvases", html.split("<canvas").length - 1, 7);
    says("heap-rows", "tabindex=\"0\"", "role=\"region\"", "aria-labelledby=\"heap-rows-name\"");
    says("seeds-box", "tabindex=\"0\"", "role=\"region\"", "aria-labelledby=\"seeds-name\"");
    // a sentence that names a button or a tab names one that is there
    const { SCENES, WORDS, NOTES } = d.lab, names = new Set([WORDS.play, WORDS.pause, ...SCENES.map((s) => s.name)]);
    for (const [, name] of html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)) names.add(name);
    for (const t of [WORDS, NOTES, ...SCENES.map((s) => s.lines)].flatMap((o) => Object.values(o))) {
        for (const [, name] of t.matchAll(/"([^"]+)"/g)) yes9("no button \"" + name + "\"", names.has(name));
    }
}

// --- clean ---------------------------------------------------------------------------------------
test("S7: an address leads back to its state, and a bad one to the beginning, with a note", () => {
    assert.ok(BAD.length >= 12);
    checkS7(here);
});
test("scene 01: every sentence and every mark, against cases worked out by hand", () => { checkHeap(here); });
test("the curve: two lines, two marks, two names", () => { checkCurve(here); });
test("the lists show a dot where a number has no room, and the strip shows what is chosen", () => {
    checkLists(here);
});
test("control: an unchanged copy passes them all", async () => {
    const d = await load(copy([]));
    checkS7(d);
    checkHeap(d);
    checkCurve(d);
    checkLists(d);
});
test("every scene has the same shape, and no sentence holds a digit or speaks of time", () => {
    const { SCENES, WORDS, NOTES, words } = here.lab;
    assert.deepEqual(SCENES.map((x) => [x.id, x.name]), [["heap", "Heap"], ["same", "Same work"], ["full", "How full"],
        ["break", "Break it"]]);
    const texts = [...Object.values(WORDS), ...Object.values(NOTES)];
    for (const x of SCENES) {
        assert.equal(typeof x.check, "function", x.id);
        for (const f of x.fields) assert.equal(f.write(f.read(f.write(f.first))), f.write(f.first), x.id + " " + f.key);
        if (x.start === undefined) continue; // a scene with a name and an address only
        for (const k of ["address", "can", "tick", "stop", "view"]) {
            assert.equal(typeof x[k], "function", x.id + " " + k);
        }
        texts.push(...Object.values(x.lines));
    }
    for (const t of texts) {
        assert.ok(!/[0-9]/.test(t), "a number that is no fact: " + t);
        assert.ok(!/\b(fast|slow|recorded|real traffic)|O\(/i.test(t), "a word that the page does not use: " + t);
    }
    assert.equal(words("today"), TODAY);
    for (const x of SCENES) { // steps for a frame are worked out once, not in every frame
        assert.equal(x.pace, undefined, x.id);
        if (x.load === undefined) assert.ok(Number.isInteger(here.lab.open(BEGIN[x.id]).state.pace), x.id);
    }
});

// --- clean, on the page --------------------------------------------------------------------------
const PAGES = { "page heap": checkHeapPage, "page same": checkSamePage, "page full": checkFullPage, load: checkLoad,
    "page break": checkBreakPage, loop: checkLoop, tabs: checkTabs };
for (const width of [1100, 343]) {
    test("the page at " + width + " pixels: every scene, button and key, the frames and the address", async () => {
        await checkLoad(await load(copy([])), width); // a copy of its own, because it loads other files
        const d = await load(copy([]));
        for (const k in PAGES) if (k !== "load") await PAGES[k](d, width);
    });
}
test("page rules: the files of the lab page", () => { checkRules(here); });
test("the edge of \"clear\", and every file that scene 03 refuses", async () => {
    checkClear(here);
    await checkFiles(await load(copy([])));
});
test("what the page says when a mistake ends in another "
    + "way", async () => { await checkStrange(await load(copy(BENT))); });
test("what the page says when the library does not do what the page expects", async () => {
    const wrong = await load(copy([[DEC, "s.off[index] + gap);", "s.off[index] + gap + 1);"]]));
    const { state } = wrong.lab.open("");
    assert.equal(state.scene.actions.alloc(state, 100, 1), "alloc(100) answered the handle 130. The block begins at "
        + "place 0. The search, worked out before the call, had said the answer 130 and the place 1. So this page is "
        + "wrong here.");
});
/**
 * Every place for a number or a name in every sentence of the page: a 7 in front of it must be noticed. So no sentence
 * with a number is left that nothing compares.
 */
test("every number in every sentence is compared with the state", async (t) => {
    const d = await load(copy([])), { SCENES: [heap, two, full, last], WORDS, NOTES } = d.lab;
    const fresh = async () => { const other = await load(copy([])); return [other, checkLoad]; };
    const left = new Set(["differs"]); // the test above
    const missed = [];
    let places = 0;
    const group = async (lines, ...checks) => {
        for (const [key, text] of Object.entries(lines)) {
            if (left.has(key)) continue;
            for (const m of text.matchAll(/\{/g)) {
                let found = null;
                const change = (all) => { all[key] = text.slice(0, m.index) + "7" + text.slice(m.index); };
                for (const check of checks) {
                    if (found !== null) break;
                    // checkLoad needs its own copy, and there the sentence sits in other objects
                    const [on, judge] = check === checkLoad ? await fresh() : [d, check];
                    const all = lines === WORDS ? on.lab.WORDS : lines === NOTES ? on.lab.NOTES
                        : on.lab.SCENES[SCENES_OF.indexOf(lines)].lines;
                    change(all);
                    try { await judge(on); } catch (e) { found = e; } finally { all[key] = text; }
                }
                places++;
                if (found === null) missed.push("nothing compares " + key + " at " + m.index + ": " + text);
                else if (found.name !== "Red") missed.push(key + ": " + (found.stack || found));
            }
        }
    };
    const SCENES_OF = [heap, two, full, last].map((s) => s.lines);
    await group(heap.lines, checkHeap, checkHeapPage);
    await group(two.lines, checkSamePage);
    await group(full.lines, checkFullPage, checkLoad);
    await group(last.lines, checkBreakPage);
    await group(WORDS, checkHeapPage, checkLoop, checkLoad);
    await group(NOTES, checkHeapPage);
    t.diagnostic(places - missed.length + " of " + places + " places found");
    assert.equal(missed.length, 0, missed.join("\n"));
});

// --- planted faults ------------------------------------------------------------------------------
const FAULTS = [
    ["S7", "the address drops a free by hand", LAB, "            record(s, ENDED, snap.off[i], 0);\n", ""],
    ["S7", "the address drops the alignment", LAB, "size, align === 1 ? 0 : align);\n            s.said", "size, 0);\n"
        + "            s.said"],
    ["S7", "the address drops a growth", LAB, "            record(s, GREW, 0, 0);\n", ""],
    ["S7", "the steps of tick() are not in the address", LAB, "    s.first[at[COUNT] - 1] += n;\n", ""],
    ["S7", "the button for one step is not in the address", LAB, "            s.first[s.at[COUNT] - 1]++;\n", ""],
    ["S7", "a bad address without a note", LAB, "return first(scene, fill(NOTES.unused,",
        "return first(scene, \"\" && fill("
        + "NOTES.unused,"],
    ["S7", "an address that cannot be played has no note", LAB, "note: begin.note };", "note: \"\" };"],
    ["S7", "an address of another version is used", LAB, "if (was !== VERSION) {", "if (was === \"\") {"],
    ["S7", "a value given twice is not seen", LAB, "if (got.has(part.slice(0, i))) twice = true;", ""],
    ["S7", "an unknown value is not seen", LAB, "if (got.size !== scene.fields.length + 2)", "if (got.size < 2)"],
    ["S7", "a missing value becomes the first one", LAB,
        "if (value === undefined) return unused(scene, \"missing\", f.key);",
        "if (value === undefined) { h[f.key] = f.first; continue; }"],
    ["S7", "a zero in front of a number", LAB, "/^(?:0|[1-9][0-9]{0,9})$/", "/^[0-9]{1,10}$/"],
    ["S7", "steps beyond the length of scene 02", LAB, "h.n > STEPS_PER_SLOT * h.slots", "h.n < 0"],
    ["S7", "too many random steps in an address", LAB, "x < 1 || steps > STEPS", "x < 1"],
    ["S7", "two r side by side", LAB, "out[out.length - 1][0] === \"r\"", "out[out.length - 1][0] === \"\""],
    ["S7", "a dead free is passed over", LAB, "if (!done) throw", "if (!done && kind !== \"f\") throw"],
    ["S7", "a free inside a block is taken", LAB, "snap.live[i] === 1 && snap.off[i] === x;", "snap.live[i] === 1;"],
    ["S7", "the program keeps the handle of a block that was freed by hand", LAB,
        "if (slot >= 0) handles[slot] = 0;", ""],
    ["S7", "the seed is not used", LAB, "createStream(h.seed, SLOTS", "createStream(1, SLOTS"],
    ["S7", "a search makes the call", LAB, "way: path(snap, size, align === 1 ? 0 : align), shown: 0 };",
        "way: path(snap, size, align === 1 ? 0 : align), shown: s.world.pool.alloc(1) * 0 };"],
    ["S7", "tick() goes on when the address is full", LAB, "(!joins && last + 1 >= ACTS)",
        "(!joins && last + 1 > ACTS)"],
    ["S7", "tick() has no end", LAB, "let n = STEPS - w.counts[0];", "let n = 2 * STEPS - w.counts[0];"],
    ["S7", "tick() does one step too few", LAB, "for (let i = 0; i < n; i++) step(w);",
        "for (let i = 1; i < n; i++) step(w);"],
    ["S7", "the full address is not said", LAB, "s.said += \" \" + capped(s);", ""],
    ["S7", "the stream listens to the answers", KER, "    } else if (h === -1) {\n", "    } else if (h === -1) {\n"
        + "        w.stream.rng[0] += globalThis.liteTlsfLabAnswers = (globalThis.liteTlsfLabAnswers || 0) + 1;\n"],
    ["heap", "path() is wrong and the page sees it", DEC, "s.off[index] + gap);", "s.off[index] + gap + 1);"],
    ["heap", "path() is wrong and the page does not say it", LAB, "s.agrees = way.answer === h && way.off === place;",
        "s.agrees = true;", [DEC, "return end(NO_BLOCKS, -1, -1);", "return end(NO_SPACE, -1, -1);"]],
    ["heap", "alloc with an alignment of 1 calls allocAligned", LAB, "align === 1 ? pool.alloc(size) :",
        "align === 0 ? 0 :"],
    ["heap", "answers -1 of calls by hand are not counted", LAB, "if (h === NO_SPACE) counts[1]++;",
        "if (h === 0) return;"],
    ["heap", "the two counts change places", LAB, "noSpaces: c[1], noBlock: NO_BLOCKS,\n            noBlocks: c[2]",
        "noSpaces: c[2], noBlock: NO_BLOCKS,\n            noBlocks: c[1]"],
    ["heap", "free ranges that were joined", LAB, "before + 1 - s.world.pool.freeBlocks",
        "s.world.pool.freeBlocks - before"],
    ["heap", "a move of the mark that goes the other way", LAB, "before: -1, next: 1,", "before: 1, next: -1,"],
    ["heap", "a click hits the block before", LAB, "snap.off[i + 1] <= unit", "snap.off[i + 1] < unit"],
    ["heap", "the new block is not marked", LAB, "if (h > 0) s.at[MARK] = pool.offsetOf(h);", ""],
    ["heap", "the frame stays where it was", LAB, "    s.at[CHANGED] = place;\n    let said", "    let said"],
    ["heap", "a step of the search is drawn too early", LAB, "slice(0, q.shown);", "slice(0, q.shown + 1);"],
    ["heap", "the end of the search comes too early", LAB, "if (q.shown >= way.steps.length) {", "if (q.shown >= 5) {"],
    ["heap", "enough and not enough", LAB, "tell(x.fits ? \"fits\" : \"small\"", "tell(x.fits ? \"small\" : \"fits\""],
    ["heap", "the search is drawn after the call", LAB, "    s.second[i] = y;\n    s.search = null;",
        "    s.second[i] = y;"],
    ["heap", "growing does not go to its end", LAB, "if (pool.length >= LONGEST)", "if (pool.length >= LONGEST / 2)"],
    ["heap", "the button for one step does two", LAB, "            nextOp(w.stream);\n",
        "            nextOp(w.stream);\n"
        + "            if (op[KIND] === FREE && w.counts[0] === 90) nextOp(w.stream);\n"],
    ["curve", "the marks are swapped", REN, "if (m.a.refused > 0) {\n            curve.ring(g, at.x(m.a.count + 1), "
        + "at.y(m.a.curve[m.a.count])", "if (m.a.refused > 0) {\n            curve.ring(g, at.x(m.b.count + 1), "
        + "at.y(m.b.curve[m.b.count])"],
    ["curve", "both marks look alike", REN, "curve.cross(g, at.x(", "curve.ring(g, at.x("],
    ["curve", "one mark is missing", REN, "if (m.b.refused > 0) {", "if (m.b.refused > 0 && m.a.refused === 0) {"],
    ["curve", "the dash is missing", REN, "const DASH = [6, 5],", "const DASH = [],"],
    ["curve", "the double line lies on top", REN, "        curve.line(g, m.a, at, double);\n        curve.line(g, "
        + "m.b, at, dashed);\n", "        curve.line(g, m.b, at, dashed);\n        curve.line(g, m.a, at, double);\n"],
    ["curve", "the double line has no gap for the dashes", REN, ", [colors.hole, 3, SOLID]]", "]"],
    ["curve", "the gap hides the line", REN, "[colors.hole, 3, SOLID]", "[colors.hole, 6, SOLID]"],
    ["curve", "the samples beside the names are swapped", REN, "y + 10, colors, double)", "y + 10, colors, dashed)",
        [REN, "y + 30, colors, dashed)", "y + 30, colors, double)"]],
    ["curve", "the names are swapped", REN, "curve.name(g, m.a, left, y + 10", "curve.name(g, m.b, left, y + 10"],
    ["curve", "the name says the last request that was served", REN, "\": no space at request \" + num(s.count + 1)",
        "\": no space at request \" + num(s.count)"],
    ["curve", "the text gives the units after the last request", REN, "const live = s.curve[s.count], part",
        "const live = s.curve[s.count - 1], part"],
    ["curve", "the ring for the cross in the text", REN, "one(m.a, \"the ring\")", "one(m.a, \"the cross\")"],
    ["curve", "the last request is left out of a long line", REN, "if (s.count > 0) g.lineTo(",
        "if (s.count < 0) g.lineTo("],
    ["curve", "a long line is one request late", REN, "at.y(s.curve[k - 1])", "at.y(s.curve[k])"],
    ["curve", "the note is never said", REN, "return n === 1 ? \"\" : \" Drawn", "return n > 0 ? \"\" : \" Drawn"],
    ["curve", "lines that part too early are drawn", REN, "if (a.curve[k] !== b.curve[k]) {", "if (k < 0) {"],
    ["lists", "a number is drawn over its cell", REN, "num(n).length * 8 <= cw", "num(n).length * 8 <= cw * 9"],
    ["lists", "a dot where the number has room", REN, "num(n).length * 8 <= cw", "num(n).length * 8 <= cw / 3"],
    ["lists", "an empty cell where a number has no room", REN, "g.arc(a + cw / 2, top + ch / 2, 2, 0, 7);", ""],
    ["lists", "the dot is not explained", REN, "!lists.fits(held[k], cw)) dots = true;", "held[k] < 0) dots = true;"],
    ["lists", "blocks below the picture are not named", REN, "if (k >= end) below += held[k];",
        "if (k >= end) below += 0;"],
    ["lists", "the mark on the strip is on another block", REN, "(m.off[k] + 0.5 * m.size[k]) * scale",
        "m.off[k] * scale"],
    ["lists", "the mark leaves the strip", REN, "* scale, x + 9), x + w - 9);", "* scale, x - 99), x + w - 9);"],
    ["page heap", "a bad address without a note on the page", PAGE, "text($note, got.note);", "text($note, \"\");"],
    ["page heap", "the key Enter does nothing on the strip", PAGE,
        "    else if (e.key === \"Enter\") press((s) => scene.actions.free(s));\n", ""],
    ["page heap", "the arrows go the other way", PAGE, "ArrowLeft: \"before\", ArrowRight: \"next\"",
        "ArrowLeft: \"next\", ArrowRight: \"before\""],
    ["page heap", "a click hits another place", PAGE, "pointerX / w * s", "(pointerX + 40) / w * s"],
    ["page heap", "#mark is missing in scene 01", LAB, "mark: true,\n        };\n    },\n};\n\n// --- numbers as texts",
        "mark: false,\n        };\n    },\n};\n\n// --- numbers as texts"],
    ["page heap", "a button that is switched off acts", LAB, "return full(s);\n            growWorld(",
        "s.said = capped(s);\n            growWorld("],
    ["page heap", "a button that can do nothing gives no reason", LAB,
        "function full(s) { return s.said = capped(s); }",
        "function full(s) { return s.said = \"\"; }"],
    ["page heap", "Play gives no reason", PAGE, "{ press((s) => scene.stop(s)); return; } // it says why", "return;"],
    ["page heap", "a button is not marked as switched off", PAGE,
        "    button.$b.setAttribute(\"aria-disabled\", String(off));\n", ""],
    ["page heap", "the alignment is not used", PAGE, "Number($size.value), Number($align.value)",
        "Number($size.value), 1"],
    ["page heap", "the numbers of the allocator stay as they were", PAGE, "    if (view.panel) {\n",
        "    if (view.panel && $truthRows.children.length === 0) {\n"],
    ["page heap", "the mark is not drawn on the strip", PAGE, "seen: one.seen, cursor: one.cursor }",
        "seen: one.seen }"],
    ["page heap", "the frame is not drawn on the strip", PAGE, "{ changed: one.changed, seen", "{ changed: -1, seen"],
    ["page heap", "the search is not drawn", PAGE, "{ lines, steps, target, cursor: -1 }",
        "{ lines, steps: null, target, cursor: -1 }"],
    ["page heap", "the rows beside the changed one are not marked", PAGE, "Math.abs(i - changed) === 1",
        "Math.abs(i - changed) === 9"],
    ["page heap", "a wrong number of rows shown", PAGE, "shown: to - from, all", "shown: to, all"],
    ["page heap", "an address that the browser does not take is not told", PAGE,
        "text($note, words(\"kept\", { why: reasonOf(e) }));", ""],
    ["page heap", "Reset does not use the seed", PAGE, "        h.seed = seed;\n", ""],
    ["page heap", "a click on a free place moves the mark", LAB, "            if (snap.live[i] === 0) return",
        "            if (snap.live[i] === 0) s.at[MARK] = snap.off[i];\n            if (snap.live[i] === 0) return"],
    ["page heap", "other colours are not read", PAGE, "{ readColors(); redraw(); }", "{ redraw(); }"],
    ["heap", "as many free units as were asked for", LAB, "now.free < size ? \"full\"", "now.free <= size ? \"full\""],
    ["heap", "a range of exactly the size counts as too small", LAB, "% align + size <= sizes[i]",
        "% align + size < sizes[i]"],
    ["heap", "\"just large enough\" where no place would do", LAB, "fits ? \"aligned\" : \"noPlace\"", "\"aligned\""],
    ["heap", "\"no free range has room\" where one has", LAB, "fits ? \"aligned\" : \"noPlace\"", "\"noPlace\""],
    ["heap", "the gap in front of a multiple is forgotten", LAB, "(align - o % align) % align + size <=", "size <="],
    ["heap", "a line of lists is named by its number", LAB, "line: smallest(x.line)", "line: x.line"],
    ["heap", "the first line that is used is named by its number", LAB, "line: smallest(x.from)", "line: x.from"],
    ["heap", "a search that is shown survives Grow", LAB, "            record(s, GREW, 0, 0);\n",
        "            const shown = "
        + "s.search;\n            record(s, GREW, 0, 0);\n            s.search = shown;\n"],
    ["lists", "a dot for a single digit", REN, "return n < 10 || num(n)", "return num(n)"],
    ["page same", "two different streams", PAIR, "    const stream = createStream(seed, slots, SIZE_BITS, 0, true);\n",
        "    const stream = createStream(seed, slots, SIZE_BITS, 0, true);\n"
        + "    const other = createStream(seed + 1, slots, SIZE_BITS, 0, true);\n",
        [PAIR, "new FirstFit(length, slots), stream,", "new FirstFit(length, slots), other,"],
        [PAIR, "    nextOp(stream);\n", "    nextOp(stream);\n    nextOp(first.stream);\n"]],
    ["page same", "\"more than two\" is counted from two", PAIR, "if (looks > 2)", "if (looks >= 2)"],
    ["page same", "the columns are changed over", LAB, "[lines[k], ours[i], theirs[i]]",
        "[lines[k], theirs[i], ours[i]]"],
    ["page same", "a mean over the wrong number", LAB, "100 * c[SUM] / c[REQUESTS]",
        "100 * c[SUM] / (c[REQUESTS] - c[REFUSED])"],
    ["page same", "blocks held by one side only", LAB, "b: bothCounts[HELD_APART]", "b: bothCounts[ONE_SIDE]"],
    ["page same", "reading on is not told", LAB, "c[WALKED] === 0 ?", "c[WALKED] >= 0 ?"],
    ["page same", "the strips are changed over", PAGE, "same: [\"same-a\", \"same-b\"]",
        "same: [\"same-b\", \"same-a\"]"],
    ["page same", "the slots are not used", PAGE,
        "        if (scene.id === \"same\") h.slots = Number(chosen($slots, h.slots));\n", ""],
    ["page same", "granted and refused", LAB, "world.answer[0] > 0 ? \"yes\" : \"no\"",
        "world.answer[0] > 0 ? \"no\" : \"yes\""],
    ["page same", "the step behind the end gives no reason", LAB, "return s.said = saying(same, \"ended\");",
        "return s.said = \"\";"],
    ["page same", "#mark is missing in scene 02", LAB, "about: lines.about, mark: true,\n        };\n    "
        + "},\n};\n\n// --- scene 03", "about: lines.about, mark: false,\n        };\n    },\n};\n\n// --- scene 03"],
    ["page full", "the last column shows the numbers of another trace", LAB,
        "{ d: signed(x.difference), e: hundredths(x.three) }", "{ d: signed(facts.difference), e: "
            + "hundredths(facts.three) }"],
    ["page full", "the sentence of `grow` on every trace", LAB, "verdict: saying(howFull, facts.verdict,",
        "verdict: saying(howFull, \"alike\","],
    ["page full", "the builds are changed over in the table", LAB, "percent(x.engine), percent(x.half)",
        "percent(x.half), percent(x.engine)"],
    ["page full", "the table shows one standard error, not three", LAB, "three = 3 * Math.sqrt(", "three = Math.sqrt("],
    ["page full", "the request that was served last", LAB, "{ name, n: run.count + 1 }", "{ name, n: run.count }"],
    ["page full", "the traces are named only for a reader who is away", PAGE, "        labelTraces(); // the",
        "        if (mine !== entries) labelTraces(); // the"],
    ["page full", "over in three frames", LAB, "s.ours.curve.length / 300", "s.ours.curve.length / 3"],
    ["page full", "another row is marked", LAB, "chosen: TRACES.indexOf(trace.name)", "chosen: 0"],
    ["page full", "the label of the trace is left out", LAB, "label: trace.label, seeds", "label: trace.name, seeds"],
    ["page full", "all free units as the largest range", LAB, "free, ranges, largest,\n",
        "free, ranges, largest: free,\n"],
    ["page full", "both strips show lite-tlsf", LAB, "chain(theirs.pool)", "chain(ours.pool)"],
    ["page full", "\"Play to the end\" does not get there", LAB, "howFull.tick(s, Infinity)", "howFull.tick(s, 500)"],
    ["page full", "#mark is missing in scene 03", LAB, "about: lines.about, mark: true,\n        };\n    "
        + "},\n};\n\n// --- scene 04", "about: lines.about, mark: false,\n        };\n    },\n};\n\n// --- scene 04"],
    ["load", "files that are missing are not told", PAGE,
        "        if (mine === entries) tell(words(\"failed\", { why: reasonOf(e) }));\n", ""],
    ["load", "a scene that was left before it was loaded begins anew", PAGE, "    links.set(next.id, to); // for",
        "    // for"],
    ["load", "a late answer speaks into another scene", PAGE, "if (mine === entries) tell(words(\"failed\"",
        "tell(words(\"failed\""],
    ["load", "the buttons stay on without files", PAGE, "able(b, can[b.name]);", "able(b, can[b.name] !== false);"],
    ["load", "no names for a reader who has gone on", PAGE, "        labelTraces(); // the names are for later too, "
        + "wherever the reader is now\n        if (mine === entries) enter(to, write);",
            "        if (mine === entries) { "
        + "labelTraces(); enter(to, write); }"],
    ["load", "files that come late open their scene", PAGE, "if (mine === entries) enter(to, write);",
        "enter(to, write);"],
    ["load", "the reason is not told", PAGE, "words(\"failed\", { why: reasonOf(e) })",
        "words(\"failed\", { why: \"\" })"],
    ["load", "clearly more is not told", LAB, "mean >= three ? \"better\" : \"alike\"",
        "mean >= three ? \"alike\" : \"alike\""],
    ["load", "the end of a trace without a refusal", LAB, "run.done ? \"through\" : \"goesOn\"", "\"goesOn\""],
    ["page break", "Damage where it was refused", LAB, "play: stale, ends: \"refused\"",
        "play: stale, ends: \"damage\""],
    ["page break", "Refused where there is damage", LAB, "play: overrun, ends: \"damage\"",
        "play: overrun, ends: \"refused\""],
    ["page break", "the sentences are changed over", LAB, "saying(breakIt, did, facts)",
        "saying(breakIt, did === \"double\" ? \"stale\" : did, facts)"],
    ["page break", "#mark is missing at `foreign`", LAB, "mark: did === \"foreign\" || did", "mark: did"],
    ["page break", "#mark is missing at `stale`", LAB, "|| did === \"stale\", // the", ", // the"],
    ["page break", "calls that threw", LAB, "filter((c) => c.threw).length", "filter((c) => !c.threw).length"],
    ["page break", "a wrong number of bytes", "demo/break-it.mjs", "let changed = 0;", "let changed = 1;"],
    ["page break", "the bytes before and after are changed over", LAB, "before: facts.bytesBefore.join(\" \"),\n"
        + "                after: facts.bytesAfter.join(\" \")", "before: facts.bytesAfter.join(\" \"),\n"
        + "                after: facts.bytesBefore.join(\" \")"],
    ["page break", "a call that threw is not marked", PAGE, "        if (threw) $got.className = \"threw\";\n", ""],
    ["loop", "the loop never stops", PAGE, "    playing = false;\n    tell(scene.stop(state));\n",
        "    tell(scene.stop(state));\n"],
    ["loop", "the address is written while it plays", PAGE, "    refresh();\n    wantDraw = true;\n}\nfunction wake()",
        "    refresh();\n    keep();\n    wantDraw = true;\n}\nfunction wake()"],
    ["loop", "Pause does not write the address", PAGE, "    tell(scene.stop(state));\n    keep();\n",
        "    tell(scene.stop(state));\n"],
    ["loop", "a hidden page goes on", PAGE, "if (document.hidden && playing) { pause(); wake(); }", ""],
    ["loop", "a page that is back goes on by itself", PAGE, "if (document.hidden && playing) { pause(); wake(); }",
        "if (document.hidden && playing) { pause(); wake(); } else if (!document.hidden) start();"],
    ["loop", "twice the steps with twice the frames", PAGE, "if (!(now - clock[0] < FRAME_MS)) {", "{"],
    ["loop", "every frame is drawn", PAGE, "const DRAW_EVERY = 6;", "const DRAW_EVERY = 1;"],
    ["loop", "less motion is not heard", PAGE, "if (playing) { pause(); wake(); } else refresh(); });",
        "refresh(); });"],
    ["loop", "Play plays although less motion was asked for", PAGE, "    if (calm.matches) { press(",
        "    if (false) { press("],
    ["loop", "one press is not the batch that the button names", PAGE, "tick(s, batch(s));", "tick(s, 1);"],
    ["loop", "everything is read out while it plays", PAGE, "polite ? \"polite\" : \"off\"", "\"polite\""],
    ["loop", "a press does not stop it", PAGE, "    if (playing) pause();\n    text($note, \"\");\n    try {",
        "    text($note, \"\");\n    try {"],
    ["loop", "an error in a frame is not told", PAGE, "try { play(); } catch (e) { broken(e); }",
        "try { play(); } catch (e) { playing = false; }"],
    ["loop", "an error in a picture is not told", PAGE, "try { drawAll(); } catch (e) { broken(e); }",
        "try { drawAll(); } catch (e) { wantDraw = false; }"],
    ["tabs", "a scene that opens is not read out", PAGE, "        tell(state.said);\n        if (write) keep();",
        "        tell(state.said, false);\n        if (write) keep();"],
    ["tabs", "every tab is a stop of the Tab key", PAGE, "        $tab.tabIndex = on ? 0 : -1;\n",
        "        $tab.tabIndex = 0;\n"],
    ["tabs", "the chosen tab is not marked", PAGE, "        $tab.setAttribute(\"aria-selected\", String(on));\n", ""],
    ["tabs", "the panel keeps the name of the first tab", PAGE, "\"tab-\" + scene.id);\n", "\"tab-heap\");\n"],
    ["tabs", "the arrows stop at the first tab", PAGE, "(i + n - 1) % n", "Math.max(i - 1, 0)"],
    ["tabs", "the arrows open a tab", PAGE, "    $tabs[to].focus();\n",
        "    $tabs[to].focus();\n    location.hash = print(first(SCENES[to])).slice(1);\n"],
    ["tabs", "a tab forgets where it was", PAGE, "(links.get(SCENES[i].id) || print(first(SCENES[i])))",
        "print(first(SCENES[i]))"],
    ["tabs", "the last scene stays", PAGE, "        $box.hidden = !on;\n", "        if (on) $box.hidden = false;\n"],
    ["tabs", "one more listener with every scene", PAGE, "    text($lead, scene.lines.lead);\n",
        "    text($lead, scene.lines.lead);\n    $panel.addEventListener(\"click\", () => {});\n"],
    ["strange", "a second free that changed something", LAB, "f.secondError === \"RangeError\" && f.unchanged",
        "f.secondError === \"RangeError\"", ...BENT],
    ["strange", "an old handle that changed something", LAB, "f.staleError === \"RangeError\" && f.unchanged",
        "f.staleError === \"RangeError\"", ...BENT],
    ["strange", "somebody else's block still live", LAB, " && f.theirsLive === false", "", ...BENT],
    ["strange", "a write that changed the tables", LAB, "f.changed > 0 && f.unchanged", "f.changed > 0", ...BENT],
    ["clear", "one standard error is enough for \"worse\"", LAB, "-mean >= three ?", "-mean >= three / 3 ?"],
    ["clear", "one standard error is enough for \"better\"", LAB, " mean >= three ?", " mean >= three / 3 ?"],
    ["files", "traces with other numbers of seeds", LAB, "        for (const x of out.values()) if (x.seeds !== "
        + "t.seeds) bad(\"not as many seeds as the others\"); // one sentence\n", ""],
    ["files", "a result outside the range", LAB, "if (!t[k].every((v) => Number.isInteger(v) && v >= 0 && v <= "
        + "t.length)) bad(\"a result outside the range\");", ""],
    ["S9", "the strip cannot be reached with the Tab key", INDEX, "role=\"application\" tabindex=\"0\"",
        "role=\"application\""],
    ["S9", "the strip names a key that does nothing", INDEX, "use, Enter frees it.", "use, Space frees it."],
    ["S9", "the second strip carries the name of the first", INDEX, "aria-labelledby=\"same-b-name same-b-fact\"",
        "aria-labelledby=\"same-a-name same-b-fact\""],
    ["S9", "the header speaks of one allocator", INDEX, "the allocators themselves", "the allocator itself"],
    ["S9", "a note that is not read out", INDEX, "<p id=\"note\" role=\"status\">", "<p id=\"note\">"],
    ["S9", "a sign that is not ASCII", LAB, "in the order of the range.\"", "in the order of the range \u2192\""],
    ["S9", "a line of 121 columns", PAGE, "\nlet scene = SCENES[0]", "\n//" + "-".repeat(119)
        + "\nlet scene = SCENES[0]"],
    ["S9", "a word about speed", LAB, "Ask for blocks, free them,", "Ask fast, free them,"],
    ["S9", "a trace that was recorded", LAB, "play the same frozen trace,", "play a recorded trace,"],
    ["S9", "a colour that is not the lesson's", INDEX, "--bg: #eef2f4;", "--bg: #eef2f5;"],
    ["S9", "a colour outside the blocks", INDEX, "background: var(--used); border-color",
        "background: #1f5f8b; border-color"],
    ["S9", "a colour outside the blocks, as oklch", INDEX, "* { box-sizing: border-box; }",
        "* { box-sizing: border-box; color: oklch(0.2 0.1 30); }"],
    ["S9", "a colour without its oklch, here and in the lesson", INDEX, "--seen: oklch(0.487", "--dot: oklch(0.487",
        ["demo/lesson.html", "--seen: oklch(0.487", "--dot: oklch(0.487"]],
    ["S9", "a line that is hard to see, here and in the lesson", INDEX, "--used: #1f5f8b;", "--used: #9fbfd8;",
        ["demo/lesson.html", "--used: #1f5f8b;", "--used: #9fbfd8;"]],
    ["S9", ":hover for everybody", INDEX, "        #said { margin: 0;", "        a:hover { color: var(--ink); }\n"
        + "        #said { margin: 0;"],
    ["S9", "an inline style", INDEX, "<p class=\"lead\" id=\"lead\">",
        "<p class=\"lead\" id=\"lead\" style=\"margin: 0\">"],
    ["S9", "a style from the script", PAGE, "readColors();\nfor (const s", "$panel.style.margin = 0;\nreadColors();\n"
        + "for (const s"],
    ["S9", "a script from outside", INDEX, "src=\"./lab-page.mjs\"", "src=\"https://example.org/lab-page.mjs\""],
    ["S9", "a read of the layout", PAGE, "    const { w } = surfaces.get(\"heap-strip\");\n",
        "    const w = $heapStrip.clientWidth;\n"],
    ["S9", "offsetX in another event", PAGE, "\"pointerdown\", (e)", "\"click\", (e)"],
    ["S9", "a sentence names a button that is not there", LAB, "This is the end of the run. Press \\\"Reset\\\" to "
        + "begin again.\",\n        asked", "This is the end of the run. Press \\\"Restart\\\" to begin again.\",\n "
        + "       asked"],
];
const JUDGE = { S7: checkS7, heap: checkHeap, curve: checkCurve, lists: checkLists, ...PAGES, S9: checkRules,
    strange: checkStrange, clear: checkClear, files: checkFiles };
test("a crash is no report", async () => {
    const line = "    const raw = text.startsWith(";
    await assert.rejects(mustFind("S7", [[LAB, line, "    null.x;\n" + line]], checkS7), /a foreign error is not/);
});
test("every planted fault is reported by the check named for it", async (t) => {
    const left = [], count = {};
    for (const [name, what, file, from, to, ...more] of FAULTS) {
        try {
            const said = await mustFind(name, [[file, from, to], ...more], JUDGE[name]);
            t.diagnostic(name + ": " + what + " -> " + said.slice(0, 300));
            count[name] = (count[name] || 0) + 1;
        } catch (e) {
            left.push(name + ": " + what + "\n" + e.message.slice(0, 1500));
        }
    }
    t.diagnostic(FAULTS.length - left.length + " of " + FAULTS.length + " found: " + JSON.stringify(count));
    assert.equal(left.length, 0, left.join("\n\n"));
});
