/**
 * lesson.mjs -- the ten steps of the lesson: what each one does with the real allocator, and its words. No page in
 * here.
 *
 * A step: { id, short, question, lead, guess: { ask, options, right(facts) }, start(), actions: [{ id, label, run(s)
 * }], lines, remember }. start() returns the state s = { facts, view }; run(s) calls the allocator, puts what it
 * answered into s.facts and the pictures into s.view, and returns the name of the line to show. say(step, s, name)
 * fills that line.
 *
 * NO TEXT HERE HOLDS A DIGIT. A number is a slot, {name} or {name|singular|plural}, filled from the facts; a missing
 * one throws. So a sentence cannot go on saying something that the allocator no longer does. Which hole is taken, where
 * a block goes and which handle comes is not promised by the library: a sentence may report it, never lean on it.
 *
 * A "hole" is a free range, an "entry" a row of the allocator's table; both words are the README's.
 *
 * view: strips [{ label, snap, changed, seen }], buffers (sizes), lists { snap, lines, steps, target, cursor },
 *       table { snap, around }, counters { head, rows }. Absent = not shown.
 * MIT (c) Zahary Shinikchiev
 */
import { RangeAllocator, NO_BLOCKS, NO_SPACE, listOf, path, sizesOf, snapshot } from "./decoder.mjs";
import { FirstFit, firstFitPath, firstFitSnapshot } from "./first-fit.mjs";
import { PER_VERTEX, meshSizes, upload } from "./meshes.mjs";
import { num } from "./renderers.mjs";
import { COLUMNS } from "./snapshot.mjs";

/** Fills the slots of a text. Throws on a slot without a fact. */
export function fill(text, facts) {
    return text.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (all, name, one, many) => {
        const v = facts[name];
        if (v === undefined || v === null) throw new Error("[demo] no fact for " + all);
        const shown = typeof v === "number" ? num(v) : String(v);
        return one === undefined ? shown : shown + " " + (v === 1 ? one : many);
    });
}

export function say(step, s, name) {
    if (!Object.hasOwn(step.lines, name)) throw new Error("[demo] step " + step.id + " has no line " + name);
    return fill(step.lines[name], s.facts);
}

const YES_NO = ["Yes", "No"];

/** The number of the block that holds a handle, or -1. */
function indexOf(snap, handle) { return snap.handle.indexOf(handle); }
function largestHole(snap) {
    let most = 0;
    for (let i = 0; i < snap.size.length; i++) if (snap.live[i] === 0 && snap.size[i] > most) most = snap.size[i];
    return most;
}
/** One strip with its table. */
function show(snap, changed, label = "The range") {
    return { strips: [{ label, snap, changed }], table: { snap, around: Math.max(changed, 0) } };
}

/** A pool whose free blocks have exactly these sizes, freed in this order, with one used unit behind each. No other
 * hole. */
export function poolWithHoles(sizes, Kind = RangeAllocator) {
    let length = 0;
    for (const n of sizes) length += n + 1;
    const pool = new Kind(Math.max(length, 1), 2 * sizes.length + 2), holes = [];
    for (const n of sizes) {
        holes.push(pool.alloc(n));
        pool.alloc(1);
    }
    if (sizes.length === 0) pool.alloc(1);
    for (const h of holes) pool.free(h);
    return pool;
}

// --- step 1 --------------------------------------------------------------------------------------
/** Counts the calls that a graphics interface would get. */
class CountingGl {
    constructor() { this.made = 0; this.binds = 0; this.draws = 0; this.bound = null; }
    createBuffer() { return { id: ++this.made }; }
    bindBuffer(buffer) { this.binds++; this.bound = buffer; }
    drawArrays() { this.draws++; }
}
/** The same draw loop for both ways: bind only when the next mesh lies in another buffer. */
function drawFrame(gl, items) {
    gl.bound = null;
    gl.binds = 0;
    gl.draws = 0;
    for (const it of items) {
        if (gl.bound !== it.buffer) gl.bindBuffer(it.buffer);
        gl.drawArrays(it.first, it.count);
    }
}
function loadMeshes(s, count) {
    const sizes = meshSizes(s.facts.seed, count);
    const each = new CountingGl(), one = new CountingGl();
    const apart = [], together = [];
    for (const n of sizes) apart.push({ buffer: each.createBuffer(), first: 0, count: n });
    let length = 0;
    for (const n of sizes) length += n;
    const pool = new RangeAllocator(length, count), buffer = one.createBuffer();
    for (const n of sizes) together.push({ buffer, first: pool.offsetOf(pool.alloc(n)), count: n });
    drawFrame(each, apart);
    drawFrame(one, together);
    Object.assign(s.facts, {
        meshes: count, buffersEach: each.made, bindsEach: each.binds, drawsEach: each.draws,
        buffersOne: one.made, bindsOne: one.binds, drawsOne: one.draws,
    });
    const snap = snapshot(pool);
    s.view = {
        buffers: sizes, strips: [{ label: "One buffer, cut into ranges", snap, changed: -1 }],
        counters: {
            head: ["", "A buffer each", "One buffer"],
            rows: [["Buffers made", num(each.made), num(one.made)],
                ["Bindings per frame", num(each.binds), num(one.binds)],
                ["Draw calls per frame", num(each.draws), num(one.draws)]],
        },
    };
    return "loaded";
}
const step1 = {
    id: 1, short: "One buffer", question: "Why not one buffer per mesh?",
    lead: "A graphics card draws meshes from buffers. Before a draw can read from a buffer, the program has to bind "
        + "it. There are two ways to store many meshes: a buffer for each, or one large buffer that they share.",
    guess: { ask: "With {many} meshes in one buffer, how many bindings does a frame need?",
        options: ["one", "one for each mesh"],
        right: (f) => (f.bindsOne === 1 ? 0 : 1) },
    start() { return { facts: { seed: 7, few: 5, many: 200 }, view: {} }; },
    actions: [
        { id: "few", label: "Load {few} meshes", run: (s) => loadMeshes(s, s.facts.few) },
        { id: "many", label: "Load {many} meshes", run: (s) => loadMeshes(s, s.facts.many) },
    ],
    lines: {
        loaded: "A buffer each: {buffersEach|buffer|buffers}, {bindsEach|binding|bindings} per frame. One buffer: "
            + "{buffersOne|buffer|buffers}, {bindsOne|binding|bindings}. The number of draw calls is the same, "
            + "{drawsOne}. These are counts of calls; they say nothing about time.",
    },
    remember: "One buffer cut into ranges is one thing to bind.",
};

// --- step 2 --------------------------------------------------------------------------------------
const step2 = {
    id: 2, short: "The table", question: "Where do we write down who owns what?",
    lead: "Something has to remember which part of the range belongs to which mesh. The range itself is a poor "
        + "notebook: it is on the graphics card, and the program would have to wait to read its own notes back.",
    guess: { ask: "Where does the allocator keep its notes?",
        options: ["Inside the range, next to the data", "In a table beside the range"],
        right: (f) => (f.touched === undefined ? -1 : f.touched === 0 ? 1 : 0) },
    start() {
        const pool = new RangeAllocator(600, 8), snap = snapshot(pool);
        const data = new Int16Array(pool.length * PER_VERTEX);
        upload(data, 0, pool.length, 99); // whatever was there before
        return { pool, data, facts: { length: pool.length, count: 3, given: RangeAllocator.length },
            view: show(snap, -1) };
    },
    actions: [
        { id: "note", label: "Write a note into the range", run: () => "locked" },
        { id: "load", label: "Load {count} meshes", run(s) {
            const pool = new RangeAllocator(s.facts.length, 8), old = s.data.slice(), places = [];
            let last = 0;
            for (const n of [120, 60, 240]) {
                last = pool.alloc(n);
                places.push(pool.offsetOf(last));
            }
            let touched = 0;
            for (let i = 0; i < old.length; i++) if (old[i] !== s.data[i]) touched++;
            const snap = snapshot(pool);
            s.pool = pool;
            Object.assign(s.facts, { first: places[0], second: places[1], third: places[2], touched });
            s.view = show(snap, indexOf(snap, last));
            return "loaded";
        } },
    ],
    lines: {
        locked: "Locked. The allocator was built from {given} numbers: a length of {length} units and a limit for "
            + "the blocks. Nobody gave it the memory, so it could not write there if it wanted to.",
        loaded: "Each request got a handle, and the handle leads to a place: {first}, {second} and {third}. Which "
            + "place it is, the allocator decides, so your program asks for it. It uploads the mesh there and draws "
            + "from there, with the place as the first vertex. The allocator itself changed {touched} values in the "
            + "range. All its notes are in the table.",
    },
    remember: "You get a number, not memory: the allocator never touches the range.",
};

// --- steps 3 and 4 -------------------------------------------------------------------------------
function twoHoles() {
    const pool = new RangeAllocator(160, 8);
    const a = pool.alloc(50), middle = pool.alloc(60), b = pool.alloc(50);
    pool.free(a);
    pool.free(b);
    const snap = snapshot(pool);
    return {
        pool, middle,
        facts: { length: pool.length, free: pool.freeUnits, holes: pool.freeBlocks, hole: largestHole(snap), ask: 60,
            wall: pool.sizeOf(middle) },
        view: show(snap, -1),
    };
}
function ask(s, size) {
    const before = snapshot(s.pool), way = path(before, size), h = s.pool.alloc(size), snap = snapshot(s.pool);
    s.facts.answer = h;
    s.facts.asked = size;
    s.facts.place = h > 0 ? s.pool.offsetOf(h) : NO_SPACE;
    s.facts.visited = way.visited;
    s.facts.free = s.pool.freeUnits;
    s.facts.largest = largestHole(snap);
    s.view = show(snap, h > 0 ? indexOf(snap, h) : -1);
    return h > 0 ? "fits" : s.facts.free < size ? "full" : "refused";
}
const FULL = "No. alloc({asked}) answered {answer}, which means no space. Only {free|unit is|units are} free now, "
    + "fewer than asked for.";
const step3 = {
    id: 3, short: "Free, in pieces", question: "Enough units are free. Is that enough?",
    lead: "This range has {length} units, and {free} of them are free. But they are not in one piece: there are "
        + "{holes|hole|holes} of {hole} units each, with a used block between them. A hole is a free range.",
    guess: { ask: "You ask for one block of {ask} units. Does it fit?", options: YES_NO,
        right: (f) => (f.big === undefined ? -1 : f.big > 0 ? 0 : 1) },
    start: twoHoles,
    actions: [
        { id: "big", label: "Ask for {ask} units", run(s) {
            const said = ask(s, s.facts.ask);
            s.facts.big = s.facts.answer;
            return said;
        } },
        { id: "small", label: "Ask for {hole} units", run: (s) => ask(s, s.facts.hole) },
    ],
    lines: {
        refused: "No. alloc({asked}) answered {answer}, which means no space. {free} units are free in all, but the "
            + "largest hole has {largest}, and a block has to lie in one piece, because a draw call reads one piece.",
        full: FULL,
        fits: "Yes. alloc({asked}) got place {place}: the block fits into one hole. Now {free|unit is|units are} free.",
    },
    remember: "Enough free units are not enough: a block needs them in one piece.",
};
const step4 = {
    id: 4, short: "Joining holes", question: "Who joins two holes?",
    lead: "The same picture: {holes|hole|holes} of {hole} units, and a used block of {wall} units between them.",
    guess: { ask: "The block between them is freed. How many holes are there then?", options: ["one", "two", "three"],
        right: (f) => (f.holesAfter === undefined ? -1 : f.holesAfter - 1) },
    start: twoHoles,
    actions: [
        { id: "free", label: "Free the block between them", needs: (s) => s.pool.isLive(s.middle), run(s) {
            const before = snapshot(s.pool), i = indexOf(before, s.middle);
            s.facts.row = before.row[i];
            s.facts.rowBefore = before.before[i];
            s.facts.rowAfter = before.after[i];
            s.facts.holesBefore = s.pool.freeBlocks;
            s.pool.free(s.middle);
            const snap = snapshot(s.pool);
            s.facts.holesAfter = s.pool.freeBlocks;
            s.facts.largest = largestHole(snap);
            s.view = show(snap, snap.size.indexOf(s.facts.largest));
            return "joined";
        } },
        { id: "ask", label: "Ask for {ask} units", run: (s) => ask(s, s.facts.ask) },
    ],
    lines: {
        joined: "In the table, entry {row} named its neighbours: entry {rowBefore} before it and entry {rowAfter} "
            + "after it. Both were free, so {holesBefore|hole|holes} and the block became {holesAfter|hole|holes} of "
            + "{largest} units. Nothing had to be searched for.",
        refused: "No. alloc({asked}) answered {answer}. The largest hole has {largest} units. Free the block between "
            + "the holes first.",
        full: FULL,
        fits: "Yes. alloc({asked}) got place {place}. Before the holes were joined this did not fit.",
    },
    remember: "Every entry knows its neighbours, so joining needs no search.",
};

// --- step 5 --------------------------------------------------------------------------------------
/** `small` holes that are too small, then one that fits: the worst case for a search that goes from hole to hole. */
function race(s, small) {
    const sizes = [s.facts.fits, ...new Array(small).fill(s.facts.tooSmall)];
    const ff = poolWithHoles(sizes, FirstFit), pool = poolWithHoles(sizes);
    s.ffSnap = firstFitSnapshot(ff);
    s.way = firstFitPath(s.ffSnap, s.facts.ask);
    s.poolSnap = snapshot(pool);
    s.poolWay = path(s.poolSnap, s.facts.ask);
    const seen = ff.visited;
    ff.alloc(s.facts.ask);
    pool.alloc(s.facts.ask);
    Object.assign(s.facts, { small, ffVisited: ff.visited - seen, poolVisited: s.poolWay.visited, looked: 0 });
}
function raceView(s, looked) {
    const done = looked === s.way.seen.length;
    s.facts.looked = looked;
    s.view = {
        strips: [
            { label: "First fit: look at one hole after the other", snap: s.ffSnap, seen: s.way.seen.slice(0, looked),
                changed: done ? s.way.index : -1 },
            { label: "The allocator", snap: s.poolSnap, seen: done ? [s.poolWay.index] : [],
                changed: done ? s.poolWay.index : -1 },
        ],
        table: { snap: s.poolSnap, around: s.poolWay.index },
        counters: { head: ["", "First fit", "The allocator"],
            rows: [["Holes looked at", num(looked), done ? num(s.facts.poolVisited) : "-"]] },
    };
    return done;
}
const step5 = {
    id: 5, short: "Which hole", question: "Which hole do we take?",
    lead: "The simple way is called first fit: go from hole to hole and take the first that is large enough. The "
        + "request is {ask} units. The holes have {tooSmall} units, except one with {fits}. This picture is built to "
        + "be bad for first fit.",
    guess: { ask: "With {many} small holes in the way, how many does first fit look at?",
        options: ["a handful", "about half", "all of them"],
        right: (f) => (f.small !== f.many ? -1 : f.ffVisited > f.many ? 2 : f.ffVisited > 9 ? 1 : 0) },
    start() {
        const s = { facts: { ask: 10, tooSmall: 8, fits: 12, few: 5, many: 500 }, view: {} };
        race(s, s.facts.few);
        raceView(s, 0);
        return s;
    },
    actions: [
        { id: "next", label: "Look at the next hole", needs: (s) => s.facts.small === s.facts.few
            && s.facts.looked < s.way.seen.length, run(s) {
            const i = s.way.seen[s.facts.looked];
            s.facts.size = s.ffSnap.size[i];
            return raceView(s, s.facts.looked + 1) ? "found" : "small";
        } },
        { id: "many", label: "The same with {many} small holes", run(s) {
            race(s, s.facts.many);
            raceView(s, s.way.seen.length);
            return "found";
        } },
    ],
    lines: {
        small: "Hole number {looked} has {size} units: too small. Look on.",
        found: "First fit looked at {ffVisited|hole|holes}. The allocator looked at {poolVisited}. The next steps "
            + "show how it knows where to look.",
    },
    remember: "A search from hole to hole gets longer as the range ages.",
};

/** Steps 6 and 7 show the lists up to this size. */
const LARGEST = 4095, LESSON_LINES = Math.floor(listOf(LARGEST) / COLUMNS) + 1;

// --- step 6 --------------------------------------------------------------------------------------
/** The list that the allocator itself puts a free block of this size into: a range of that length, one free block. */
export function listByLibrary(size) {
    const s = snapshot(new RangeAllocator(size, 1));
    return { list: s.heads.findIndex((r) => r !== 0), snap: s };
}
/** The largest size up to which every size has a list of its own. */
export function ownListUpTo() {
    let n = 1;
    while (sizesOf(listOf(n + 1))[1] === n + 1) n++;
    return n;
}
function locate(s, size) {
    const { list, snap } = listByLibrary(size), [low, high] = sizesOf(list);
    const line = Math.floor(list / COLUMNS), column = list % COLUMNS;
    Object.assign(s.facts, { size, list, line, column, low, high, columns: COLUMNS,
        lineFrom: line === 0 ? 0 : sizesOf(line * COLUMNS)[0] });
    s.view = { ...show(snap, 0, "One free block of this size"), lists: { snap, lines: s.facts.lines, target: list } };
}
const step6 = {
    id: 6, short: "Size is address", question: "Can we find a hole without a search?",
    lead: "The allocator keeps many lists of holes, sorted by size. Each line below the first starts at a power of "
        + "two, and its {columns} columns divide the way to the next power into equal parts. Move the slider to change "
        + "the size of the hole.",
    guess: { ask: "Do holes of {a} and {b} units go into the same list?", options: YES_NO,
        right: (f) => (f.sameList ? 0 : 1) },
    slider: { label: "Size of the hole", min: 1, max: LARGEST },
    start() {
        const s = { facts: { a: 1000, b: 1005, lines: LESSON_LINES, single: ownListUpTo() }, view: {} };
        locate(s, 300);
        return s;
    },
    slide(s, size) {
        locate(s, size);
        return s.facts.low === s.facts.high ? "alone" : "shared";
    },
    actions: [
        { id: "pair", label: "Compare {a} and {b}", run(s) {
            const first = listByLibrary(s.facts.a).list;
            locate(s, s.facts.b);
            s.facts.sameList = first === s.facts.list;
            return s.facts.sameList ? "same" : "apart";
        } },
    ],
    lines: {
        shared: "A hole of {size|unit|units}: the line that starts at {lineFrom}, column {column}. This list takes "
            + "the sizes {low} to {high}. Finding it is a small calculation with the size; no hole is looked at.",
        alone: "A hole of {size|unit|units}: the line that starts at {lineFrom}, column {column}. This list takes "
            + "only this size. Up to {single} units every size has a list of its own.",
        same: "Yes: {a} and {b} both go into the list for {low} to {high}.",
        // only another way to divide the sizes gets here
        apart: "No: {b} goes into the list for {low} to {high}, and {a} does not.",
    },
    remember: "The size itself is the address of the list.",
};

// --- step 7 --------------------------------------------------------------------------------------
function bits(s) {
    const sizes = [...s.holes.values()].sort((a, b) => a - b);
    s.pool = poolWithHoles(sizes);
    const snap = snapshot(s.pool);
    s.snap = snap;
    s.facts.holes = sizes.length;
    s.view = { ...show(snap, -1), lists: { snap, lines: s.facts.lines, cursor: s.cursor } };
}
const step7 = {
    id: 7, short: "Skip the empty", question: "How do we skip empty lists?",
    lead: "Most lists are empty. The allocator keeps one bit for each list and one bit for each line: filled means "
        + "that a hole is there. Click a cell to put a hole there or to take it away. With the keyboard: arrow keys, "
        + "then Enter.",
    guess: { ask: "The request is {want} units. Which hole does this version take?", options: [40, 300, 1000],
        right: (f) => (f.answer > 0 ? step7.guess.options.indexOf(f.taken) : -1) },
    start() {
        const holes = new Map(step7.guess.options.map((n) => [listOf(n), n])); // list -> the size of the hole in it
        const s = { holes, cursor: listOf(300), facts: { want: 100, lines: LESSON_LINES }, view: {} };
        bits(s);
        return s;
    },
    /** Put a hole into a list, or take it out. */
    toggle(s, list) {
        if (list < 1 || list >= s.facts.lines * COLUMNS) return null;
        s.cursor = list;
        const had = s.holes.get(list);
        s.facts.size = had === undefined ? sizesOf(list)[0] : had;
        if (!s.holes.delete(list)) s.holes.set(list, s.facts.size);
        bits(s);
        return had === undefined ? "added" : "removed";
    },
    move(s, list) {
        if (list < 0 || list >= s.facts.lines * COLUMNS) return;
        s.cursor = list;
        s.view.lists.cursor = list;
    },
    actions: [
        { id: "find", label: "Find a hole for {want} units", run(s) {
            bits(s);
            const way = path(s.snap, s.facts.want), h = s.pool.alloc(s.facts.want), own = listOf(s.facts.want);
            s.facts.words = way.words;
            s.facts.answer = h;
            const strip = { label: "The range", snap: s.snap, changed: way.index };
            const lists = { snap: s.snap, lines: s.facts.lines, steps: way.steps, cursor: -1 };
            s.view = { strips: [strip], table: { snap: s.snap, around: Math.max(way.index, 0) }, lists };
            if (h < 0) return "none";
            lists.target = listOf(s.snap.size[way.index]);
            s.facts.taken = s.snap.size[way.index];
            s.facts.passed = Math.max(lists.target - own - 1, 0);
            return lists.target === own ? "own" : "found";
        } },
    ],
    lines: {
        added: "A hole of {size} units is there now, and its bit is set.",
        removed: "The hole of {size} units is gone, and its bit is cleared, because the list is empty.",
        found: "The hole of {taken} units. Its own list has nothing for {want} units, so the allocator read "
            + "{words|word|words} of bits and took the first set bit after it. It passed {passed|empty list|empty "
            + "lists} without looking at one. Another version may choose another hole. The promise is only that the "
            + "block fits.",
        own: "The hole of {taken} units. It was the first in the list for {want} units, so no bits were needed.",
        none: "The answer is {answer}: no hole is large enough. {words|word|words} of bits were enough to see that.",
    },
    remember: "Two levels of bits replace the search.",
};

// --- step 8 --------------------------------------------------------------------------------------
const step8 = {
    id: 8, short: "A sure no", question: "If alloc says no, is there really no room?",
    lead: "A list can hold holes of slightly different sizes. This one has {front} holes of {small} units, and "
        + "behind them one of {big}: it is the first hole in the range, but the last in the list. There is no other "
        + "hole. Usually the allocator looks only at the first hole of a list, and here the first one is too small.",
    guess: { ask: "You ask for {ask} units, and only the last hole of the list is large enough. Does alloc find it?",
        options: YES_NO,
        right: (f) => (f.firstAnswer > 0 ? 0 : 1) },
    start() {
        const facts = { big: 131, small: 128, front: 4, ask: 130 };
        const pool = poolWithHoles([facts.big, ...new Array(facts.front).fill(facts.small)]), snap = snapshot(pool);
        return { pool, facts, view: { ...show(snap, -1), lists: { snap, lines: 5, target: listOf(facts.ask) } } };
    },
    actions: [
        { id: "ask", label: "Ask for {ask} units", run(s) {
            const before = snapshot(s.pool), way = path(before, s.facts.ask);
            const said = ask(s, s.facts.ask), seen = way.steps.filter((x) => x.kind === "block").map((x) => x.index);
            if (s.facts.firstAnswer === undefined) s.facts.firstAnswer = s.facts.answer;
            s.view = { ...show(before, way.index), lists: { snap: before, lines: 5, target: listOf(s.facts.ask),
                steps: way.steps } };
            s.view.strips[0].seen = seen;
            return said;
        } },
    ],
    lines: {
        fits: "Yes. The new block is at place {place}. The first hole was too small, and no list for larger holes had "
            + "one. So before it says no, alloc goes through this one list. It looked at {visited|hole|holes} in all, "
            + "and the last one was large enough. The pictures show the moment of the search. That hole is used now, "
            + "so ask once more.",
        refused: "Now alloc says no: you asked for {asked} units again, and the answer is {answer}, no space. "
            + "The hole of {big} is in use now. This no is certain: alloc looked at {visited|hole|holes}, every one "
            + "that could have been large enough, and the largest has {largest} units. (allocAligned, for places that "
            + "must be a multiple of some number, promises less: it can say no although a hole is just large enough.)",
    },
    remember: "When alloc says that there is no space, no hole is large enough.",
};

// --- step 9 --------------------------------------------------------------------------------------
function refusal(call) {
    try {
        call();
    } catch (e) {
        if (e instanceof RangeError) return e.message;
        throw e;
    }
    return null;
}
function threeBlocks(s) {
    s.pool = new RangeAllocator(120, 8);
    s.pool.alloc(40);
    s.old = s.pool.alloc(40);
    s.pool.alloc(40);
}
const step9 = {
    id: 9, short: "Old handles", question: "What if I use an old handle?",
    lead: "A program keeps handles in many places, and sooner or later it uses one that is no longer valid. The "
        + "worst case: the block was freed, and somebody else now lives in the same place.",
    guess: { ask: "What does free do with the old handle then?", options: ["It frees the new block", "It refuses"],
        right: (f) => (f.newOwnerLives === undefined ? -1 : f.newOwnerLives ? 1 : 0) },
    start() {
        const s = { facts: { limit: 32767 }, view: {} };
        threeBlocks(s);
        const snap = snapshot(s.pool);
        s.view = show(snap, indexOf(snap, s.old));
        return s;
    },
    actions: [
        { id: "twice", label: "Free a block twice", run(s) {
            threeBlocks(s);
            s.pool.free(s.old);
            const was = s.pool.liveBlocks;
            s.facts.message = refusal(() => s.pool.free(s.old));
            s.facts.handle = s.old;
            s.facts.changed = was - s.pool.liveBlocks;
            const snap = snapshot(s.pool);
            s.view = show(snap, 1);
            return s.facts.message === null || s.facts.changed !== 0 ? "accepted" : "twice";
        } },
        { id: "stale", label: "Free with an old handle", run(s) {
            threeBlocks(s);
            const place = s.pool.offsetOf(s.old), was = snapshot(s.pool), row = was.row[indexOf(was, s.old)];
            s.pool.free(s.old);
            const fresh = s.pool.alloc(40);
            s.facts.samePlace = s.pool.offsetOf(fresh) === place;
            s.facts.message = refusal(() => s.pool.free(s.old));
            s.facts.newOwnerLives = s.pool.isLive(fresh);
            Object.assign(s.facts, { handle: s.old, fresh, place });
            const snap = snapshot(s.pool);
            s.view = show(snap, indexOf(snap, fresh));
            if (!s.facts.samePlace || snap.row[indexOf(snap, fresh)] !== row) {
                throw new Error("[demo] the new block is not where the old one was");
            }
            return s.facts.message === null || !s.facts.newOwnerLives ? "accepted" : "stale";
        } },
        { id: "wear", label: "Wear out one entry", run(s) {
            const n = s.facts.limit, pool = new RangeAllocator(n, n), places = Math.floor(n / 2);
            let h = 0, owners = 1;
            for (let i = 0; i < n; i++) { const x = pool.alloc(1); if (i === places) h = x; }
            const first = h, place = pool.offsetOf(h);
            for (;;) {
                const old = h;
                pool.free(old);
                h = pool.alloc(1);
                if (h < 0) break;
                if (++owners > n) throw new Error("[demo] the entry does not wear out");
            }
            const snap = snapshot(pool, 0, 1);
            Object.assign(s.facts, { owners, answer: h, limitAfter: pool.maxBlocks, free: pool.freeUnits,
                firstRefused: !pool.isLive(first) });
            s.pool = pool;
            s.view = show(snap, snap.off.indexOf(place));
            return s.facts.firstRefused ? "worn" : "accepted";
        } },
    ],
    lines: {
        twice: "The second free was refused: \"{message}\". Nothing was changed.",
        stale: "Here the new block got the same place, {place}, and the same entry of the table, but another handle: "
            + "{fresh} instead of {handle}. The old one was refused: \"{message}\". The new block is untouched. An old "
            + "handle is always refused, wherever the new block goes.",
        // only a broken allocator gets here
        accepted: "The old handle was accepted. That must not happen.",
        worn: "Here the range is full with {limit} blocks of one unit, and one of them was replaced again and again, "
            + "always in the same entry. After {owners} owners the numbers of this entry are used up. It is worn out "
            + "and never holds a block again, so no old handle can ever become valid again. The next alloc answered "
            + "{answer}: the limit is now {limitAfter} blocks, although {free|unit is|units are} free.",
    },
    remember: "Every owner of an entry gets a new handle, and when the numbers run out, the entry is worn out.",
};

// --- step 10 -------------------------------------------------------------------------------------
function fillUp(s, size) {
    s.pool = new RangeAllocator(s.facts.length, s.facts.limit);
    s.kept = [];
    let h;
    while ((h = s.pool.alloc(size)) > 0) s.kept.push(h);
    const snap = snapshot(s.pool);
    Object.assign(s.facts, { size, answer: h, live: s.pool.liveBlocks, free: s.pool.freeUnits });
    s.view = show(snap, -1);
    return h === NO_SPACE ? "range" : "table";
}
const step10 = {
    id: 10, short: "Two budgets", question: "Two ways to be full?",
    lead: "This range has {length} units, and its table was made for at most {limit} blocks.",
    guess: { ask: "Can alloc refuse one unit while most of the range is free?", options: YES_NO,
        right: (f) => (f.tinyAnswer === undefined ? -1 : f.tinyAnswer < 0 && f.tinyFree * 2 > f.length ? 0 : 1) },
    start() {
        const pool = new RangeAllocator(64, 8);
        return { pool, kept: [], facts: { length: 64, limit: pool.maxBlocks, large: 16, tiny: 1, grown: 96 },
            view: show(snapshot(pool), -1) };
    },
    actions: [
        { id: "range", label: "Fill it with large blocks", run: (s) => fillUp(s, s.facts.large) },
        { id: "table", label: "Fill it with tiny blocks", run(s) {
            const r = fillUp(s, s.facts.tiny);
            s.facts.tinyAnswer = s.facts.answer;
            s.facts.tinyFree = s.facts.free;
            return r;
        } },
        { id: "grow", label: "Grow the range to {grown} units",
            needs: (s) => s.kept.length > 0 && s.pool.length < s.facts.grown, run(s) {
            const places = s.kept.map((h) => s.pool.offsetOf(h));
            s.pool.grow(s.facts.grown);
            let moved = 0;
            s.kept.forEach((h, i) => { if (s.pool.offsetOf(h) !== places[i]) moved++; });
            const h = s.pool.alloc(s.facts.size), snap = snapshot(s.pool);
            Object.assign(s.facts, { moved, kept: s.kept.length, answer: h, live: s.pool.liveBlocks,
                place: h > 0 ? s.pool.offsetOf(h) : NO_SPACE });
            s.view = show(snap, h > 0 ? indexOf(snap, h) : -1);
            return h > 0 ? "grown" : "still";
        } },
    ],
    lines: {
        range: "The answer {answer} means no space. {live} blocks of {size} units fill the range, and the table "
            + "still has room.",
        table: "The answer {answer} means too many blocks. {live} blocks are live, the most this table allows, and "
            + "{free} of {length} units are still free.",
        grown: "All {kept} old handles still work, and {moved} blocks moved. The new space is at the end, and there "
            + "was no other: the next block got place {place}.",
        still: "All {kept} old handles still work, and {moved} blocks moved. But the answer is still {answer}: a "
            + "longer range does not allow more blocks.",
    },
    remember: "The range and the table are two budgets.",
};

export const STEPS = Object.freeze([step1, step2, step3, step4, step5, step6, step7, step8, step9, step10]);
export { NO_BLOCKS, NO_SPACE };
