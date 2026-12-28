/**
 * lab.mjs -- the scenes of the lab page: what each one does with the real allocator, its words, and the address (the
 * hash) that brings it back. Pure: no document, no window.
 *
 * A SCENE has one shape, whatever it shows:
 *   id, name     its name in the address, and the words on its tab
 *   fields       [{ key, first, read(text), write(value) }], the values of the address behind `scene` and `v`, in this
 *                order. first = where a new page begins. read() returns undefined for a text that write() cannot write
 *   check(h)     "" or the name of the NOTES entry that says why these values do not go together
 *   lines        its sentences, with slots, filled by fill() of lesson.mjs
 *   start(h)     -> state, with everything in h played. Throws BadAddress if h asks for something impossible
 *   address(s)   -> h, so that start(address(s)) is this state again
 *   can(s)       -> { name: true or false } for every action and for `play`
 *   actions      { name(s, ...) }: one press of a button. Sets s.said and returns it. Cold
 *   tick(s, k)   -> steps done, at most k; 0 = there is no more to play. HOT: allocates nothing
 *   stop(s)      sets and returns s.said, the one sentence after a play
 *   view(s)      -> pictures and tables from the live instance, cold:
 *                  strips [{ label, snap, changed, seen, cursor, more }], lists { snap, lines, steps, target, more },
 *                  table { snap, around }, curve (see renderers.mjs), panel (a snapshot of lite-tlsf).
 *                  more = a text that belongs behind the one of the renderer; "" = nothing
 *                  about: what the panel belongs to; mark: true if the scene shows something that is not promised
 *                  counts, seeds { head, rows }: tables of texts, the first cell names the row; seeds.chosen = a
 *                  row, seeds.about = what a cell is
 *                  fair, why, notes: lists of sentences; verdict, outcome, bytes: one sentence
 *                  calls [{ call, result, threw }]. What is absent is not shown.
 *   load(read)   only in `full`: a promise. read(name) -> a promise of the text of that file. start() throws before it
 *   ready()      only in `full`: is that done?
 * A STATE has { scene, said, pace } and what its scene needs. pace = steps for one frame of the page, worked out once
 * in start(), so that a run is neither over at once nor endless. An h is what parse() returns:
 *   { scene: id, note: "" or a sentence for the reader, and one value for every field of the scene }
 *
 * The ADDRESS: #scene=<id>&v=<version of the library> and then the fields of the scene, every one of them, always:
 *   heap    seed=<n>  acts=<a>.<b>...   r60 = 60 random steps, a18 = alloc(18), b18-12 = allocAligned(18, 12),
 *                                       f120 = free the block that begins at unit 120, g = grow to twice the length
 *   same    seed=<n>  slots=<n>  n=<steps played>
 *   full    trace=<name>  n=<steps played>          a step is one entry of the trace, on both builds
 *   break   do=none | double | stale | foreign | overrun
 * One state has one address. A bad address gives the scene's beginning AND a note, never a silent repair. If it names
 * no scene of ours, the first scene is taken.
 *
 * NO SENTENCE HOLDS A DIGIT: numbers are facts. See lesson.mjs.
 * MIT (c) Zahary Shinikchiev
 */
import { doubleFree, foreign, overrun, stale } from "./break-it.mjs";
import { NO_BLOCKS, NO_SPACE, RangeAllocator, VERSION, chain, listOf, path, sizesOf, snapshot } from "./decoder.mjs";
import { createFill, stepFill, why } from "./fill.mjs";
import { firstFitSnapshot } from "./first-fit.mjs";
import { loadHalfFit } from "./half-fit.mjs";
import { ALIGN, FREE, KIND, SIZE, SLOT, applyOp, createStream, createWorld, growWorld, nextOp, step }
    from "./kernels.mjs";
import { fill } from "./lesson.mjs";
import { HELD_APART, LAST, MOST, ONE_SIDE, OVER_TWO, REFUSED, REQUESTS, SLOTS as OFFERED, STEPS as PLAYED, SUM, WALKED,
    createPair, stepPair } from "./pair.mjs";
import { num } from "./renderers.mjs";
import { COLUMNS } from "./snapshot.mjs";

// --- words of the page ---------------------------------------------------------------------------
export const WORDS = {
    today: "Which free range is taken, the places and the handle numbers are what version {version} does today, not a "
        + "promise.",
    address: "The address of this page holds what was done in this scene, so the same address gives the same blocks. "
        + "The marks in the pictures and a search that is shown are not in it.",
    play: "Play",
    pause: "Pause",
    batch: "Play up to {steps|step|steps}", // for a reader who asked for less motion
    playing: "Playing. Press \"Pause\" to stop.",
    seed: "The seed has to be a whole number from {low} to {high}.",
    loading: "The traces are being loaded.",
    failed: "The traces of this scene could not be loaded: {why}. The other scenes work. Press \"Reset\" to try "
        + "again.",
    broken: "Something went wrong in this page: {why}. Load the page again.",
    kept: "The browser did not take the new address, so the address shows an older picture: {why}.",
    rows: "One entry for each block, used or free, in the order of the range.",
    shown: "Shown: {shown} of {all}.",
    foot: "This page runs version {version} of lite-tlsf in your browser. Every strip, list and table of blocks is "
        + "drawn from the allocator that it belongs to, as it is now. The line in \"How full\" comes from the requests "
        + "that were played.",
};
/** Why an address was not used. dead = a value that only playing it can refuse. */
export const NOTES = {
    form: "it is not a list of names and values",
    scene: "it names no scene of this page",
    missing: "the value {key} is missing",
    twice: "it gives a value twice",
    unknown: "it has a value that this scene does not know",
    value: "this scene has no such value for {key}",
    tooFar: "it goes on behind the end of this scene",
    dead: "one of its actions cannot be done at that point",
    unused: "The address was not used, because {why}. This is the beginning of the scene.",
    version: "The address was made with {was} of the library, and this is {version}, where the same actions can give "
        + "another picture. So this is the beginning of the scene.",
};
/** A sentence of WORDS. */
export function words(name, facts = {}) { return fill(WORDS[name], { version: VERSION, ...facts }); }
function saying(scene, name, facts = {}) { return fill(scene.lines[name], facts); }

/** start() throws it, and only open() catches it. */
export class BadAddress extends Error {
    constructor(why) { super("[demo] " + why); this.name = "BadAddress"; this.why = why; }
}

// --- fields of an address ------------------------------------------------------------------------
export const MAX_SEED = 2147483647;
function whole(text, low, high) {
    if (!/^(?:0|[1-9][0-9]{0,9})$/.test(text)) return undefined;
    const n = Number(text);
    return n >= low && n <= high ? n : undefined;
}
function numberField(key, first, low, high) {
    return { key, first, read: (text) => whole(text, low, high), write: String };
}
/** One of a few values, numbers or names. */
function choiceField(key, first, all) {
    return { key, first, all, read: (text) => all.find((v) => String(v) === text), write: String };
}
const seedField = numberField("seed", 1, 1, MAX_SEED);

// --- scene 01: heap ------------------------------------------------------------------------------
/** Actions and random steps that one address can hold. */
export const ACTS = 200, STEPS = 65536;
/** The range at the start and at most, in units; the lines of lists that a range of LONGEST units can fill. */
export const RANGE = 1024, LONGEST = 8192;
export const HEAP_LINES = Math.floor(listOf(LONGEST) / COLUMNS) + 1;
const SLOTS = 64, SIZE_BITS = 7, MOST_BLOCKS = 40; // so that both answers, -1 and -2, come up
const RANDOM = 0, PLAIN = 1, ALIGNED = 2, ENDED = 3, GREW = 4, LETTERS = "rabfg";
/** Fields of s.at. */
const COUNT = 0, CHANGED = 1, MARK = 2;

/** "r60.b18-12.g" -> [["r", 60, 0], ["b", 18, 12], ["g", 0, 0]], or undefined. Only what write() makes is read. */
function readActs(text) {
    if (text === "") return [];
    const out = [], parts = text.split(".");
    let steps = 0;
    if (parts.length > ACTS) return undefined;
    for (const part of parts) {
        const m = /^([rabfg])(?:(0|[1-9][0-9]{0,8})(?:-([1-9][0-9]{0,8}))?)?$/.exec(part);
        if (m === null) return undefined;
        const [, kind, first, second] = m, x = Number(first ?? 0), y = Number(second ?? 0);
        if ((first === undefined) !== (kind === "g") || (second === undefined) !== (kind !== "b")) return undefined;
        if (kind === "r") {
            steps += x;
            if (x < 1 || steps > STEPS) return undefined;
            if (out.length > 0 && out[out.length - 1][0] === "r") return undefined; // r1.r2 is written r3
        }
        if ((kind === "a" || kind === "b") && !(x >= 1 && x <= LONGEST)) return undefined;
        if (kind === "b" && !(y >= 2 && y <= LONGEST)) return undefined; // an alignment of 1 is a plain alloc
        if (kind === "f" && x >= LONGEST) return undefined;
        out.push([kind, x, y]);
    }
    return out;
}
function writeActs(acts) {
    return acts.map(([kind, x, y]) => (kind === "g" ? "g" : kind === "b" ? "b" + x + "-" + y : kind + x)).join(".");
}

/** Room for one more action? */
function room(s) { return s.at[COUNT] < ACTS; }
function record(s, kind, x, y) {
    const i = s.at[COUNT]++;
    s.kinds[i] = kind;
    s.first[i] = x;
    s.second[i] = y;
    s.search = null;
}
/** Up to k random steps, noted as one action. Allocates nothing. */
function heapTick(s, k) {
    const at = s.at, w = s.world, last = at[COUNT] - 1, joins = last >= 0 && s.kinds[last] === RANDOM;
    let n = STEPS - w.counts[0]; // counts[0] counts the random steps, and nothing else
    if (!(k >= n)) n = k;
    if (!(n > 0) || (!joins && last + 1 >= ACTS)) return 0;
    if (!joins) record(s, RANDOM, 0, 0);
    for (let i = 0; i < n; i++) step(w);
    s.first[at[COUNT] - 1] += n;
    s.search = null;
    at[CHANGED] = -1;
    return n;
}
function look(s) { return snapshot(s.world.pool, s.world.counts[1], s.world.counts[2]); }
/** Index of the block or free range that holds a unit, or -1. */
function holding(snap, unit) {
    if (!(unit >= 0 && unit < snap.length)) return -1;
    let i = 0;
    while (i + 1 < snap.off.length && snap.off[i + 1] <= unit) i++;
    return i;
}
/** Index of the block that is chosen: the used one at the mark, else the next one, else the last one, else -1. */
function chosen(s, snap) {
    let last = -1;
    for (let i = 0; i < snap.off.length; i++) {
        if (snap.live[i] === 0) continue;
        last = i;
        if (snap.off[i] >= s.at[MARK]) break;
    }
    return last;
}
function tell(name, facts) { return fill(heap.lines[name], facts); }
function called(size, align) {
    return align === 1 ? "alloc(" + size + ")" : "allocAligned(" + size + ", " + align + ")";
}
function wanted(s, size, align) {
    const right = (v) => Number.isInteger(v) && v >= 1 && v <= LONGEST;
    if (right(size) && right(align)) return true;
    s.said = tell("input", { low: 1, high: LONGEST });
    return false;
}
/** What is free now, for the sentences. */
function numbers(s) {
    const snap = look(s);
    let largest = 0;
    for (let i = 0; i < snap.size.length; i++) if (snap.live[i] === 0) largest = Math.max(largest, snap.size[i]);
    return { snap, free: snap.freeUnits, ranges: snap.freeBlocks, live: snap.liveBlocks, largest };
}
/** What a request answered, and whether path() had said so before the call. align as on the page: 1 = alloc. */
function answered(s, way, size, align, h) {
    const pool = s.world.pool, place = h > 0 ? pool.offsetOf(h) : -1, now = numbers(s), call = called(size, align);
    const facts = { call, align, answer: h, handle: String(h), place, free: now.free, ranges: now.ranges,
        live: now.live, largest: now.largest };
    s.at[CHANGED] = place;
    let said = tell(h > 0 ? "granted" : h === NO_BLOCKS ? "noBlocks" : now.free < size ? "full" : "noSpace", facts);
    if (h === NO_SPACE && align !== 1 && now.largest >= size) {
        const { off, live, size: sizes } = now.snap;
        const fits = off.some((o, i) => live[i] === 0 && (align - o % align) % align + size <= sizes[i]);
        said += " " + tell(fits ? "aligned" : "noPlace", facts);
    }
    s.agrees = way.answer === h && way.off === place;
    return said + " " + tell(s.agrees ? "agrees" : "differs", { answer: way.answer, place: way.off });
}
/** The end of a block. `before`: the free ranges before the call. */
function freed(s, size, place, before) {
    const joined = before + 1 - s.world.pool.freeBlocks;
    s.at[CHANGED] = place;
    return tell("freed", { size, place }) + " " + tell(joined === 0 ? "alone" : "joined", { joined });
}
function capped(s) { return tell("capped", { acts: s.at[COUNT], steps: s.world.counts[0] }); }
/** An action that has no room in the address. */
function full(s) { return s.said = capped(s); }
/** The words for the mark, or "" if no block is in use. */
function markText(s, snap) {
    const i = chosen(s, snap);
    return i < 0 ? "" : tell("marked", { size: snap.size[i], place: snap.off[i] });
}
/** The smallest size of a line of lists: the number beside it in the picture. */
function smallest(line) { return line === 0 ? 0 : COLUMNS << (line - 1); }
const MOVES = { first: -Infinity, before: -1, next: 1, last: Infinity };

const heap = {
    id: "heap", name: "Heap",
    fields: [seedField, { key: "acts", first: Object.freeze([]), read: readActs, write: writeActs }],
    check: () => "",
    lines: {
        question: "Where does the next block go?",
        lead: "This is one range of units, handed out by lite-tlsf. Ask for blocks, free them, and see what it does. "
            + "To choose a block, click it in the strip or use the arrow keys there. "
            + "\"Show the search\" explains the next call before it is made: every press shows one step more.",
        start: "Nothing is used yet. The range has {length} units.",
        again: "This is the picture that the address describes.",
        input: "The size and the alignment have to be whole numbers from {low} to {high}.",
        granted: "{call} answered the handle {handle}. The block begins at place {place}.",
        noSpace: "{call} answered {answer}, no space. {free|unit is|units are} free in {ranges|range|ranges}, and the "
            + "largest range has {largest}.",
        full: "{call} answered {answer}, no space. Only {free|unit is|units are} free.",
        aligned: "allocAligned can say no although a free range is just large enough. alloc cannot.",
        noPlace: "No free range has room for it at a multiple of {align}.",
        noBlocks: "{call} answered {answer}, no blocks. {live|block is|blocks are} in use, and that is the limit here, "
            + "however much is free.",
        agrees: "The search, worked out before the call, had said the same.",
        differs: "The search, worked out before the call, had said the answer {answer} and the place {place}. So this "
            + "page is wrong here.",
        freed: "The block of {size|unit|units} at place {place} is free again.",
        joined: "It was joined with {joined|free neighbour|free neighbours}.",
        alone: "No neighbour was free, so nothing was joined.",
        nothing: "The program gave up something that it never got, because that request had been refused. Nothing "
            + "changed.",
        noneChosen: "No block is in use, so there is nothing to free.",
        notUsed: "Place {place} is free. Choose a block that is in use.",
        marked: "Chosen: the block of {size|unit|units} at place {place}.",
        grew: "The range has {length} units now. {moved|block|blocks} moved.",
        longest: "This scene does not grow the range beyond {length} units.",
        stopped: "{steps|random step|random steps} so far. The answer was {noSpace} for {noSpaces|request|requests} "
            + "and {noBlock} for {noBlocks|request|requests}.",
        capped: "The address of this scene is full, with {acts|action|actions} and {steps|random step|random steps}. "
            + "Press \"Reset\" to begin again.",
        list: "The search turns to the list for free ranges of {low} to {high} units.",
        listOne: "The search turns to the list for free ranges of {low|unit|units}.",
        fits: "It looks at the free range of {size|unit|units} at place {place}. That is enough.",
        small: "It looks at the free range of {size|unit|units} at place {place}. That is not enough.",
        columns: "It reads the bits of the line that starts at {line}. Only those from column {column} on are used.",
        noColumns: "It reads the bits of the line that starts at {line}. Its own list is the last one there, so none "
            + "of them is used.",
        rows: "It reads the bits of the lines. Only those from the line that starts at {line} on are used.",
        willTake: "That is the whole search: {visited|look|looks} at free ranges, {words|word|words} of bits. {call} "
            + "is not made yet. It will give place {place}.",
        willNot: "That is the whole search: {visited|look|looks} at free ranges, {words|word|words} of bits. {call} "
            + "is not made yet. It will answer {answer}.",
        dots: " A dot marks a free range that was looked at.",
        frames: " Thin frame: a list that was looked at. Bars: bits that were read. Thick frame: the list that has the "
            + "range.",
    },

    start(h) {
        const pool = new RangeAllocator(RANGE, MOST_BLOCKS);
        const s = {
            scene: heap, said: "", pace: 1, seed: h.seed,
            world: createWorld(pool, createStream(h.seed, SLOTS, SIZE_BITS), false),
            kinds: new Uint8Array(ACTS), first: new Int32Array(ACTS), second: new Int32Array(ACTS), // the actions
            at: new Int32Array(3), // how many actions; the place that changed last; the place of the mark. -1 = none
            search: null, // { size, align, snap, way, shown }: a search that is being shown
            agrees: true, // did the last request do what path() had said?
        };
        s.at[CHANGED] = s.at[MARK] = -1;
        for (const [kind, x, y] of h.acts) {
            let done = false;
            if (kind === "r") done = heapTick(s, x) === x;
            else if (kind === "a") { heap.actions.alloc(s, x, 1); done = true; }
            else if (kind === "b") { heap.actions.alloc(s, x, y); done = true; }
            else if (kind === "g") { done = heap.can(s).grow; heap.actions.grow(s); }
            else if (kind === "f") {
                const snap = look(s), i = holding(snap, x);
                done = i >= 0 && snap.live[i] === 1 && snap.off[i] === x;
                if (done) { s.at[MARK] = x; heap.actions.free(s); }
            }
            if (!done) throw new BadAddress("dead");
        }
        s.said = h.acts.length === 0 ? tell("start", { length: pool.length }) : tell("again", {});
        return s;
    },
    address(s) {
        const acts = [];
        for (let i = 0; i < s.at[COUNT]; i++) acts.push([LETTERS[s.kinds[i]], s.first[i], s.second[i]]);
        return { scene: heap.id, note: "", seed: s.seed, acts };
    },
    can(s) {
        const n = s.at[COUNT], more = room(s), { pool, counts } = s.world;
        const steps = counts[0] < STEPS && (more || s.kinds[n - 1] === RANDOM);
        return { search: true, alloc: more, free: more && pool.liveBlocks > 0, random: steps, play: steps,
            grow: more && pool.length < LONGEST };
    },

    actions: {
        /** One step of the search for a request that is not made: draws path() and calls nothing. */
        search(s, size, align) {
            if (!wanted(s, size, align)) return s.said;
            let q = s.search;
            if (q === null || q.size !== size || q.align !== align || q.shown >= q.way.steps.length) {
                const snap = look(s);
                q = s.search = { size, align, snap, way: path(snap, size, align === 1 ? 0 : align), shown: 0 };
            }
            const { way, snap } = q, x = way.steps[q.shown];
            s.at[CHANGED] = -1;
            s.said = "";
            if (x !== undefined) {
                q.shown++;
                if (x.kind === "list") {
                    const [low, high] = sizesOf(x.list);
                    s.said = tell(low === high ? "listOne" : "list", { low, high });
                } else if (x.kind === "block") {
                    s.said = tell(x.fits ? "fits" : "small", { size: snap.size[x.index], place: snap.off[x.index] });
                } else if (x.kind === "columns") {
                    s.said = tell(x.from < COLUMNS ? "columns" : "noColumns", { line: smallest(x.line),
                        column: x.from });
                } else {
                    s.said = tell("rows", { line: smallest(x.from) });
                }
            }
            if (q.shown >= way.steps.length) {
                const facts = { visited: way.visited, words: way.words, call: called(size, align), place: way.off,
                    answer: way.answer };
                s.said += (s.said === "" ? "" : " ") + tell(way.answer > 0 ? "willTake" : "willNot", facts);
            }
            return s.said;
        },
        /** align 1 = alloc, everything else = allocAligned. */
        alloc(s, size, align) {
            if (!wanted(s, size, align)) return s.said;
            if (!room(s)) return full(s);
            const { pool, counts } = s.world, way = path(look(s), size, align === 1 ? 0 : align);
            const h = align === 1 ? pool.alloc(size) : pool.allocAligned(size, align);
            if (h === NO_SPACE) counts[1]++;
            else if (h === NO_BLOCKS) counts[2]++;
            record(s, align === 1 ? PLAIN : ALIGNED, size, align === 1 ? 0 : align);
            s.said = answered(s, way, size, align, h);
            if (h > 0) s.at[MARK] = pool.offsetOf(h);
            return s.said;
        },
        /** Ends the block that is chosen. */
        free(s) {
            const snap = look(s), i = chosen(s, snap), { pool, handles } = s.world;
            if (i < 0) return s.said = tell("noneChosen", {});
            if (!room(s)) return full(s);
            const h = snap.handle[i], slot = handles.indexOf(h);
            pool.free(h);
            if (slot >= 0) handles[slot] = 0; // it was the program's: the program must not free it again
            record(s, ENDED, snap.off[i], 0);
            s.at[MARK] = snap.off[i];
            return s.said = freed(s, snap.size[i], snap.off[i], snap.freeBlocks);
        },
        /** The same as tick(s, 1), told in words. */
        random(s) {
            if (!heap.can(s).random) return full(s);
            const w = s.world, op = w.stream.op, n = s.at[COUNT];
            if (n === 0 || s.kinds[n - 1] !== RANDOM) record(s, RANDOM, 0, 0);
            s.first[s.at[COUNT] - 1]++;
            s.search = null;
            nextOp(w.stream);
            if (op[KIND] === FREE) {
                const h = w.handles[op[SLOT]], before = w.pool.freeBlocks;
                const size = h === 0 ? 0 : w.pool.sizeOf(h), place = h === 0 ? -1 : w.pool.offsetOf(h);
                applyOp(w);
                if (h !== 0) return s.said = freed(s, size, place, before);
                s.at[CHANGED] = -1;
                return s.said = tell("nothing", {});
            }
            // the stream never asks for an alignment of 1, so 1 can stand for alloc, as on the page
            const size = op[SIZE], align = op[ALIGN], way = path(look(s), size, align);
            applyOp(w);
            return s.said = answered(s, way, size, align === 0 ? 1 : align, w.answer[0]);
        },
        /** Twice the length. */
        grow(s) {
            const { pool } = s.world, old = look(s);
            if (pool.length >= LONGEST) return s.said = tell("longest", { length: LONGEST });
            if (!room(s)) return full(s);
            growWorld(s.world, 2 * pool.length);
            record(s, GREW, 0, 0);
            let moved = 0;
            for (let i = 0; i < old.off.length; i++) {
                if (old.live[i] === 1 && pool.offsetOf(old.handle[i]) !== old.off[i]) moved++;
            }
            s.at[CHANGED] = -1;
            return s.said = tell("grew", { length: pool.length, moved });
        },
        /** Moves the mark: how = "first", "before", "next" or "last" used block. */
        move(s, how) {
            const by = MOVES[how];
            if (by === undefined) throw new Error("[demo] no such move: " + String(how));
            const snap = look(s), used = [];
            for (let i = 0; i < snap.off.length; i++) if (snap.live[i] === 1) used.push(i);
            if (used.length === 0) return s.said = tell("noneChosen", {});
            const to = Math.min(Math.max(used.indexOf(chosen(s, snap)) + by, 0), used.length - 1);
            s.at[MARK] = snap.off[used[to]];
            return s.said = markText(s, snap);
        },
        /** Puts the mark on the used block that holds a unit, for a click on the strip. */
        pick(s, unit) {
            const snap = look(s), i = holding(snap, Math.floor(unit));
            if (i < 0) return s.said;
            if (snap.live[i] === 0) return s.said = tell("notUsed", { place: Math.floor(unit) });
            s.at[MARK] = snap.off[i];
            return s.said = markText(s, snap);
        },
    },
    tick: heapTick,
    stop(s) {
        const c = s.world.counts;
        s.said = tell("stopped", { steps: c[0], noSpace: NO_SPACE, noSpaces: c[1], noBlock: NO_BLOCKS,
            noBlocks: c[2] });
        if (!heap.can(s).random) s.said += " " + capped(s);
        return s.said;
    },

    view(s) {
        const snap = look(s), q = s.search, cursor = chosen(s, snap), mark = markText(s, snap);
        let changed = holding(snap, s.at[CHANGED]), seen = [], steps = null, target = -1;
        if (q !== null) {
            steps = q.way.steps.slice(0, q.shown);
            seen = steps.filter((x) => x.kind === "block").map((x) => x.index);
            if (q.shown === q.way.steps.length && q.way.index >= 0) {
                changed = q.way.index;
                target = listOf(snap.size[changed]);
            }
        }
        const more = (seen.length > 0 ? heap.lines.dots : "") + (mark === "" ? "" : " " + mark);
        return {
            strips: [{ label: "The range", snap, changed, seen, cursor, more }],
            lists: { snap, lines: HEAP_LINES, steps, target, more: steps === null ? "" : heap.lines.frames },
            table: { snap, around: changed >= 0 ? changed : Math.max(cursor, 0) },
            panel: snap, mark: true,
        };
    },
};

// --- numbers as texts ----------------------------------------------------------------------------
/** 1234 hundredths -> "12.34". */
function hundredths(h) {
    const all = Math.abs(h), part = all % 100;
    return (h < 0 ? "-" : "") + num((all - part) / 100) + "." + (part < 10 ? "0" : "") + part;
}
/** A strip without any mark. */
function plain(label, snap) { return { label, snap, changed: -1, seen: [], cursor: -1, more: "" }; }
function signed(h) { return (h > 0 ? "+" : "") + hundredths(h); }

// --- scene 02: same work -------------------------------------------------------------------------
/** Steps of scene 02 for each slot. The length is fixed before any count is seen. */
export const STEPS_PER_SLOT = 10;
const OURS = "lite-tlsf";
/** One column of the table: what one side counted. The mean is made here, from two whole numbers. */
function counted(c) {
    const none = same.lines.none;
    if (c[REQUESTS] === 0) return [num(0), none, none, none, num(0), num(0)];
    return [num(c[REQUESTS]), num(c[LAST]), num(c[MOST]), hundredths(Math.round(100 * c[SUM] / c[REQUESTS])),
        num(c[OVER_TWO]), num(c[REFUSED])];
}
const same = {
    id: "same", name: "Same work",
    fields: [seedField, choiceField("slots", 256, OFFERED),
        numberField("n", 0, 0, STEPS_PER_SLOT * OFFERED[OFFERED.length - 1])],
    check: (h) => (h.n > STEPS_PER_SLOT * h.slots ? "tooFar" : ""),
    lines: {
        question: "How many free ranges does a search look at?",
        lead: "Two allocators get the same requests: lite-tlsf, and first fit, which goes through its free ranges "
            + "until one is large enough. The program has a number of slots, and in each step it fills an empty one or "
            + "frees a full one.",
        start: "Nothing is played yet. The range has {length} units, and there are {slots} slots.",
        stopped: "{steps} of {end} steps are played, with {requests|request|requests} for a block.",
        ended: "This is the end of the run. Press \"Reset\" to begin again.",
        asked: "{call} was asked of both. lite-tlsf looked at {ours|free range|free ranges} and {oursSaid}. First fit "
            + "looked at {theirs|free range|free ranges} and {theirsSaid}.",
        yes: "granted it", no: "refused it",
        freedBoth: "The program freed a block of both sides. That needs no search.",
        freedOne: "The program freed a block that only one side had granted. That needs no search.",
        freedNone: "The program gave up something that it never got, because both sides had refused it.",
        none: "no request yet",
        counted: "Counted", requests: "Requests", last: "Free ranges looked at, last request",
        most: "The most in one request", mean: "Mean of all requests",
        overTwo: "Requests that looked at more than two",
        refused: "Requests refused",
        first: "First fit",
        about: "These are the numbers of lite-tlsf. First fit has no such table.",
        easy: "First fit is easy to beat on this count: it goes through its free ranges until one is large enough. "
            + "lite-tlsf has a long case too: when its first look misses, alloc can read every free range of one list.",
        nothing: "There was no request yet, so there is nothing to compare.",
        noneOver: "Here no request to lite-tlsf looked at more than two.",
        someOver: "Here {n} of {m} requests to lite-tlsf looked at more than two.",
        neverWalked: "alloc never read on in its own list.",
        walked: "alloc read on in its own list for {n|request|requests}.",
        together: "Until now both sides granted and refused the same requests, so they hold blocks of the same sizes.",
        apart: "{a|request was|requests were} granted by one side only. Since the first of them the two may hold "
            + "different blocks; now {b|block is|blocks are} held by one side only.",
        counts: "The looks of lite-tlsf are worked out from its lists before each call; the library does not count "
            + "them. These are counts, not times. lite-tlsf also reads up to three words of bits per search.",
    },

    start(h) {
        const s = { scene: same, said: "", pace: Math.ceil(STEPS_PER_SLOT * h.slots / 600), seed: h.seed,
            slots: h.slots, pair: createPair(h.seed, h.slots) };
        if (same.tick(s, h.n) !== h.n) throw new BadAddress("tooFar");
        if (h.n > 0) same.stop(s);
        else s.said = saying(same, "start", { length: s.pair.tlsf.pool.length, slots: s.slots });
        return s;
    },
    address: (s) => ({ scene: same.id, note: "", seed: s.seed, slots: s.slots, n: s.pair.bothCounts[PLAYED] }),
    can(s) {
        const more = s.pair.bothCounts[PLAYED] < STEPS_PER_SLOT * s.slots;
        return { step: more, play: more };
    },
    actions: {
        /** The same as tick(s, 1), told in words. */
        step(s) {
            const { tlsf, first: other, stream, tlsfCounts, firstCounts } = s.pair;
            const before = tlsf.pool.liveBlocks + other.pool.liveBlocks;
            if (same.tick(s, 1) === 0) return s.said = saying(same, "ended");
            if (stream.op[KIND] === FREE) {
                const freed = before - tlsf.pool.liveBlocks - other.pool.liveBlocks;
                return s.said = saying(same, freed === 2 ? "freedBoth" : freed === 1 ? "freedOne" : "freedNone");
            }
            const said = (world) => same.lines[world.answer[0] > 0 ? "yes" : "no"];
            return s.said = saying(same, "asked", { call: called(stream.op[SIZE], 1), ours: tlsfCounts[LAST],
                oursSaid: said(tlsf), theirs: firstCounts[LAST], theirsSaid: said(other) });
        },
    },
    tick(s, k) {
        const pair = s.pair, left = STEPS_PER_SLOT * s.slots - pair.bothCounts[PLAYED];
        const n = k >= left ? left : k; // NaN plays nothing
        let i = 0;
        for (; i < n; i++) stepPair(pair);
        return i;
    },
    stop(s) {
        s.said = saying(same, "stopped", { steps: s.pair.bothCounts[PLAYED], end: STEPS_PER_SLOT * s.slots,
            requests: s.pair.tlsfCounts[REQUESTS] });
        if (!same.can(s).play) s.said += " " + saying(same, "ended");
        return s.said;
    },

    view(s) {
        const { tlsf, first: other, tlsfCounts: c, firstCounts, bothCounts } = s.pair, { lines } = same;
        const snap = snapshot(tlsf.pool, tlsf.counts[1], tlsf.counts[2]);
        const ours = counted(c), theirs = counted(firstCounts), requests = c[REQUESTS];
        const fair = requests === 0 ? [saying(same, "nothing")] : [
            c[OVER_TWO] === 0 ? saying(same, "noneOver") : saying(same, "someOver", { n: c[OVER_TWO], m: requests }),
            c[WALKED] === 0 ? saying(same, "neverWalked") : saying(same, "walked", { n: c[WALKED] }),
            bothCounts[ONE_SIDE] === 0 ? saying(same, "together")
                : saying(same, "apart", { a: bothCounts[ONE_SIDE], b: bothCounts[HELD_APART] }),
        ];
        return {
            strips: [plain(OURS, snap), plain(lines.first, firstFitSnapshot(other.pool))],
            counts: {
                head: [lines.counted, OURS, lines.first],
                rows: ["requests", "last", "most", "mean", "overTwo", "refused"]
                    .map((k, i) => [lines[k], ours[i], theirs[i]]),
            },
            fair: [lines.easy, ...fair, lines.counts],
            panel: snap, about: lines.about, mark: true,
        };
    },
};

// --- scene 03: how full --------------------------------------------------------------------------
const TRACES = Object.freeze(["phase-6M", "nodeperf", "msg", "grow"]), THEIRS = "HalfFit";
let traces = null, HalfFit = null; // from load()

/** The traces of fills.json by their names. Throws if one is missing or does not hold what the page shows of it. */
function readFills(text) {
    const all = JSON.parse(text).traces, out = new Map();
    for (const name of TRACES) {
        const t = Array.isArray(all) ? all.find((x) => x !== null && typeof x === "object" && x.name === name) : null;
        const bad = (what) => { throw new Error("fills.json: " + name + ": " + what); };
        if (!t) bad("no such trace");
        if (typeof t.label !== "string" || t.label === "") bad("no label");
        if (!Number.isInteger(t.length) || t.length < 1) bad("no length");
        if (!Array.isArray(t.ops) || t.ops.length === 0) bad("no requests");
        if (!Number.isInteger(t.seeds) || t.seeds < 2) bad("no seeds");
        for (const x of out.values()) if (x.seeds !== t.seeds) bad("not as many seeds as the others"); // one sentence
        for (const k of ["engine", "half"]) {
            if (!Array.isArray(t[k]) || t[k].length !== t.seeds) bad("not one result for every seed");
            if (!t[k].every((v) => Number.isInteger(v) && v >= 0 && v <= t.length)) bad("a result outside the range");
        }
        out.set(name, t);
    }
    return out;
}
/**
 * The results of all seeds of a trace, in hundredths of a percent of the range: the mean of both builds, the mean
 * difference (HalfFit minus lite-tlsf, seed by seed) and three standard errors of it.
 * verdict: "worse" or "better" if HalfFit is so by three standard errors, else "alike".
 */
export function overSeeds(t) {
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const n = t.seeds, d = t.half.map((v, i) => (v - t.engine[i]) / t.length);
    const mean = sum(d) / n, three = 3 * Math.sqrt(sum(d.map((v) => (v - mean) ** 2)) / (n - 1) / n);
    const share = (a) => Math.round(1e4 * sum(a) / (n * t.length));
    return { engine: share(t.engine), half: share(t.half), difference: Math.round(1e4 * mean),
        three: Math.round(1e4 * three),
        verdict: mean < 0 && -mean >= three ? "worse" : mean > 0 && mean >= three ? "better" : "alike" };
}
/** How far one build got. */
function got(name, run) {
    return saying(howFull, run.refused > 0 ? "noSpace" : run.done ? "through" : "goesOn", { name, n: run.count + 1 });
}
const howFull = {
    id: "full", name: "How full",
    fields: [choiceField("trace", TRACES[0], TRACES), numberField("n", 0, 0, 999999)],
    /** n is held against the length of the trace by start(). */
    check: () => "",
    lines: {
        question: "How full does the range get before a request finds no space?",
        lead: "Free units help only if they lie together. A trace is a fixed list of requests and frees. Two builds "
            + "play the same frozen trace, each until it finds no space for a request. The line shows how many units "
            + "are in use then.",
        start: "Nothing is played yet. The range has {length} units, and {requests} requests are here to be played.",
        noSpace: "{name} found no space at request {n}.",
        goesOn: "{name} has granted every request so far.",
        through: "{name} has granted every request of the trace.",
        ended: "This is the end of the run. Press \"Reset\" to begin again.",
        trace: "Frozen trace {name}: {label}. Played here: the first of {seeds} seeds. No trace is a recording of a "
            + "program.",
        cut: "This page holds the trace only up to the last request that one of the two builds gets to.",
        line: "Both play the same requests, so the line is the same until one refuses. What differs is how far each "
            + "gets.",
        foil: "HalfFit is Tlsf.js with three edits: one list per power of two. Like lite-tlsf, it reads its own "
            + "list to the end before it says no.",
        notYet: "Neither build has refused a request yet.",
        why: "{name} had no space for {size|unit|units}. {free|unit is|units are} free in {ranges|range|ranges}, but "
            + "the largest has {largest}. {list} holds nothing that is large enough, and every list above it is empty.",
        list: "The list for {low} to {high} units",
        listOne: "The list for {low|unit|units}",
        about: "These are the numbers of lite-tlsf, not those of HalfFit.",
        headTrace: "Trace", headDifference: "Difference in points of the range, +- three standard errors",
        percent: "{part}%", difference: "{d} +- {e}",
        seeds: "A cell is the mean share of the range in use when that build finds no space for the first time, over "
            + "{seeds} seeds. The difference is HalfFit minus lite-tlsf. It counts as clear if it is further from zero "
            + "than three standard errors; a standard error says how much such a mean moves from one set of seeds to "
            + "another. These results were worked out before, not in your browser.",
        worse: "On this trace HalfFit fills clearly less of the range (difference {d} points, three standard errors "
            + "{e}). So the second level of lists, the {columns} per power of two, helps here.",
        better: "On this trace HalfFit fills clearly more of the range (difference {d} points, three standard errors "
            + "{e}). So the second level of lists, the {columns} per power of two, does harm here.",
        alike: "On this trace HalfFit is not clearly worse (difference {d} points, three standard errors {e}). So it "
            + "shows nothing about the second level of lists, the {columns} per power of two.",
    },
    async load(read) {
        const [fills, source] = await Promise.all([read("./fills.json"), read("../Tlsf.js")]);
        const all = readFills(fills), Class = await loadHalfFit(source);
        traces = all;
        HalfFit = Class;
    },
    ready: () => traces !== null,
    /** What the manifest of the benchmark says of a trace, "" before load(). */
    label: (name) => (traces === null ? "" : traces.get(name).label),

    start(h) {
        if (traces === null) throw new Error("[demo] the traces are not loaded yet");
        const trace = traces.get(h.trace);
        const s = { scene: howFull, said: "", pace: 1, trace, ours: createFill(RangeAllocator, trace),
            theirs: createFill(HalfFit, trace), at: new Int32Array(1) }; // steps played
        s.pace = Math.ceil(s.ours.curve.length / 300);
        if (howFull.tick(s, h.n) !== h.n) throw new BadAddress("tooFar");
        if (h.n > 0) howFull.stop(s);
        else s.said = saying(howFull, "start", { length: trace.length, requests: s.ours.curve.length });
        return s;
    },
    address: (s) => ({ scene: howFull.id, note: "", trace: s.trace.name, n: s.at[0] }),
    can(s) {
        const more = !(s.ours.done && s.theirs.done);
        return { end: more, play: more };
    },
    actions: {
        /** Both builds to their first refusal. */
        end(s) {
            howFull.tick(s, Infinity);
            return howFull.stop(s);
        },
    },
    tick(s, k) {
        const ours = s.ours, theirs = s.theirs;
        let i = 0;
        for (; i < k && !(ours.done && theirs.done); i++) {
            stepFill(ours);
            stepFill(theirs);
        }
        s.at[0] += i;
        return i;
    },
    stop(s) {
        s.said = got(OURS, s.ours) + " " + got(THEIRS, s.theirs);
        if (!howFull.can(s).play) s.said += " " + saying(howFull, "ended");
        return s.said;
    },

    view(s) {
        const { trace, ours, theirs } = s, { lines } = howFull;
        const snap = snapshot(ours.pool, ours.refused > 0 ? 1 : 0, 0); // a run ends at the first -1; -2 throws
        const side = (name, run) => ({ name, curve: run.curve, count: run.count, refused: run.refused });
        const reason = (name, run) => {
            const { size, freeUnits: free, freeRanges: ranges, largest, list: [low, high] } = why(run);
            return saying(howFull, "why", { name, size, free, ranges, largest,
                list: saying(howFull, low === high ? "listOne" : "list", { low, high }) });
        };
        const reasons = [[OURS, ours], [THEIRS, theirs]].filter((x) => x[1].refused > 0).map((x) => reason(...x));
        const percent = (h) => saying(howFull, "percent", { part: hundredths(h) }), facts = overSeeds(trace);
        return {
            curve: { length: trace.length, requests: ours.curve.length, a: side(OURS, ours), b: side(THEIRS, theirs) },
            strips: [plain(OURS, snap), plain(THEIRS, chain(theirs.pool))],
            why: reasons.length === 0 ? [lines.notYet] : reasons,
            seeds: {
                head: [lines.headTrace, OURS, THEIRS, lines.headDifference],
                rows: TRACES.map((name) => {
                    const x = overSeeds(traces.get(name));
                    return [name, percent(x.engine), percent(x.half),
                        saying(howFull, "difference", { d: signed(x.difference), e: hundredths(x.three) })];
                }),
                chosen: TRACES.indexOf(trace.name), about: saying(howFull, "seeds", { seeds: trace.seeds }),
            },
            verdict: saying(howFull, facts.verdict, { d: signed(facts.difference), e: hundredths(facts.three),
                columns: COLUMNS }),
            notes: [saying(howFull, "trace", { name: trace.name, label: trace.label, seeds: trace.seeds }), lines.cut,
                lines.line, lines.foil],
            panel: snap, about: lines.about, mark: true,
        };
    },
};

// --- scene 04: break it --------------------------------------------------------------------------
/**
 * The four mistakes: play() makes the calls, and as() says whether the facts that came back are those that the
 * sentence with the same name tells. If not, the page says that and not the sentence.
 */
const MISTAKES = {
    double: { play: doubleFree, ends: "refused",
        as: (f) => f.firstError === "" && f.secondError === "RangeError" && f.unchanged && f.otherLive === true },
    stale: { play: stale, ends: "refused",
        as: (f) => f.samePlace && f.staleError === "RangeError" && f.unchanged && f.ownerLive === true },
    foreign: { play: foreign, ends: "damage",
        as: (f) => f.foreignError === "" && f.theirsLive === false && f.mineLive === true
            && f.lateError === "RangeError" && f.lateTheirsLive === true },
    overrun: { play: overrun, ends: "damage",
        as: (f) => f.changed > 0 && f.unchanged && f.bLive === true && f.freeError === "" },
};
function mistake(s, name) {
    const one = MISTAKES[name], facts = one.play();
    s.did = name;
    s.facts = facts;
    s.right = one.as(facts);
    return s.said = saying(breakIt, "summary", { ends: breakIt.lines[s.right ? one.ends : "strange"],
        calls: facts.calls.length, errors: facts.calls.filter((c) => c.threw).length });
}
const breakIt = {
    id: "break", name: "Break it",
    fields: [choiceField("do", "none", ["none", ...Object.keys(MISTAKES)])],
    check: () => "",
    lines: {
        question: "What happens if the program makes a mistake?",
        lead: "The library sees handles and numbers, never the memory. So it can refuse some mistakes, and others it "
            + "cannot see. Every button takes new allocators, makes the calls and shows what really came back.",
        start: "Nothing is tried yet. Press one of the buttons.",
        summary: "{ends}: {calls|call was|calls were} made, and {errors} of them threw an error.",
        refused: "Refused", damage: "Damage", strange: "Not what this page expects",
        threw: "threw {error}",
        double: "Refused. The second free threw a RangeError and changed nothing.",
        stale: "Refused. The place belongs to a new block now. The old handle threw a RangeError, and the new block "
            + "was not touched.",
        foreign: "Damage. The handle of one instance was live in the other too, so free ended somebody else's block "
            + "without an error. In the second case the number was not live there, and free refused it. Do not count "
            + "on that.",
        overrun: "Damage. The write went past the end of a and changed {changed|byte|bytes} of b. The library cannot "
            + "see writes: its tables are unchanged, b is still live, and free(b) was accepted.",
        other: "This page has a sentence for what usually comes back here, and this time it is not true. Trust the "
            + "list of calls.",
        bytes: "The bytes of b before the write: {before}. After it: {after}.",
        about: "The allocator after the last call.",
        aboutForeign: "The allocator named second, after it lost its block.",
    },
    start(h) {
        const s = { scene: breakIt, said: saying(breakIt, "start"), pace: 1, did: "none", facts: null, right: true };
        if (h.do !== "none") mistake(s, h.do);
        return s;
    },
    address: (s) => ({ scene: breakIt.id, note: "", do: s.did }),
    can: () => ({ double: true, stale: true, foreign: true, overrun: true, play: false }),
    actions: Object.fromEntries(Object.keys(MISTAKES).map((name) => [name, (s) => mistake(s, name)])),
    tick: () => 0,
    stop: (s) => s.said,
    view(s) {
        if (s.facts === null) return { mark: false };
        const { facts, did } = s, { lines } = breakIt;
        return {
            calls: facts.calls.map((c) => ({ call: c.call,
                result: c.threw ? saying(breakIt, "threw", { error: c.gave }) : c.gave, threw: c.threw })),
            outcome: s.right ? saying(breakIt, did, facts) : lines.other,
            bytes: did !== "overrun" ? "" : saying(breakIt, "bytes", { before: facts.bytesBefore.join(" "),
                after: facts.bytesAfter.join(" ") }),
            panel: facts.snap, about: did === "foreign" ? lines.aboutForeign : lines.about,
            mark: did === "foreign" || did === "stale", // the place and the numbers
        };
    },
};

/** In the order of the tabs. */
export const SCENES = Object.freeze([heap, same, howFull, breakIt]);
export function sceneOf(id) { return SCENES.find((x) => x.id === id); }

// --- the address ---------------------------------------------------------------------------------
/** The beginning of a scene, as parse() returns it. */
export function first(scene, note = "") {
    const h = { scene: scene.id, note };
    for (const f of scene.fields) h[f.key] = f.first;
    return h;
}
function unused(scene, why, key = "") {
    return first(scene, fill(NOTES.unused, { why: fill(NOTES[why], { key }) }));
}
/** The text of location.hash -> h. Never throws. An empty text is the beginning of the first scene, without a note. */
export function parse(text) {
    const raw = text.startsWith("#") ? text.slice(1) : text;
    if (raw === "") return first(SCENES[0]);
    const got = new Map();
    let twice = false;
    for (const part of raw.split("&")) {
        const i = part.indexOf("=");
        if (i < 1) return unused(SCENES[0], "form");
        if (got.has(part.slice(0, i))) twice = true;
        got.set(part.slice(0, i), part.slice(i + 1));
    }
    const scene = sceneOf(got.get("scene"));
    if (scene === undefined) return unused(SCENES[0], got.has("scene") ? "scene" : "missing", "scene");
    if (twice) return unused(scene, "twice");
    const was = got.get("v");
    if (was === undefined) return unused(scene, "missing", "v");
    if (was !== VERSION) {
        return first(scene, fill(NOTES.version, { version: VERSION,
            was: /^[0-9A-Za-z.-]{1,20}$/.test(was) ? "version " + was : "another version" }));
    }
    const h = { scene: scene.id, note: "" };
    for (const f of scene.fields) {
        const value = got.get(f.key);
        if (value === undefined) return unused(scene, "missing", f.key);
        h[f.key] = f.read(value);
        if (h[f.key] === undefined) return unused(scene, "value", f.key);
    }
    if (got.size !== scene.fields.length + 2) return unused(scene, "unknown");
    const why = scene.check(h);
    return why === "" ? h : unused(scene, why);
}
/** h -> the text for location.hash. print(parse(x)) is x for every address that this page made. */
export function print(h) {
    let out = "#scene=" + h.scene + "&v=" + VERSION;
    for (const f of sceneOf(h.scene).fields) out += "&" + f.key + "=" + f.write(h[f.key]);
    return out;
}

// --- states --------------------------------------------------------------------------------------
/** The state that an address describes, and a note for the reader: "" if the address was used. */
export function open(text) {
    const h = parse(text), scene = sceneOf(h.scene);
    try {
        return { state: scene.start(h), note: h.note };
    } catch (e) {
        if (!(e instanceof BadAddress)) throw e;
        const begin = unused(scene, e.why);
        return { state: scene.start(begin), note: begin.note };
    }
}
/** The address of a state. For a click or a stop, not for a frame. */
export function link(s) { return print(s.scene.address(s)); }
/** Plays at most k steps and returns how many. Allocates nothing. */
export function tick(s, k) { return s.scene.tick(s, k); }
/** Steps for one press of Play when the reader asked for less motion: those of so many frames. */
export function batch(s) { return 60 * s.pace; }
