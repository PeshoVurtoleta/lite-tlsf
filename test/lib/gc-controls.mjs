// The controls of the allocation gates: copies of the build under test that allocate on one exit, a copy that keeps
// every allocator, and the runner of child processes that test/torture.mjs, the tests and scripts/d8-gc.mjs share.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Every `from` quotes the build under test and has to occur in it exactly once; anything else makes the gate red. A new
// engine text needs new quotes here and nowhere else; name, exit and lanes stay.
// Each control stores a fresh object on exactly ONE exit; the store into `this` keeps escape analysis from dropping it.
// lanes = the lanes that MUST turn red (others may as well); the first one decides the test row.
const SINK = "this.sink = { a: 1 };";
const when = (cond) => "        if (" + cond + ") " + SINK + "\n";
const before = (from, cond) => [from, when(cond) + from];
const inside = (head) => [head, head + " " + SINK];
const CARVE = "        const blocks = rest !== 0 ? this._freeBlocks : this._freeBlocks - 1;\n"; // in _carve only
const REFUSED = "            if (f === 0) return NO_SPACE;\n        }\n"; // alloc and allocAligned have it both
const NO_SPACE = REFUSED + "        return this._carve(f, size);\n";
const FULL = REFUSED + "        const over = this._off[f] % align;\n";
const ALIGNED = "        return this._carveAligned(f, gap, size);\n";
const TOP = "            f = this._top();\n";
const WIDE = "size > this._length - (align - 1)";
const FREE = "        const ti = classOf(off[right] - start);\n";
const GROW = "        const n = wide ? last : this._spare;\n";
const LATE = "        return n;\n";
const STEP = "        while (n !== 0 && this._size(n) < size) n = fnext[n];\n";
const IS_LIVE = "    isLive(handle) {";
const ENDS = "        let t = tag[i];\n"; // in rebuild, as the next one
const NONE = "    const li = any === 0 ? 0 : classOf(length);\n";
const walkHit = (op) => before(LATE, "n !== 0 && this._size(n) " + op + " size");
const full = (method) => ["return this._refuse(\"" + method + "\");", "{ " + SINK + " return this._refuse(\"" +
    method + "\"); }"];
export const CONTROLS = [
    { name: "gc-alloc", exit: "alloc:split", edit: before(CARVE, "rest !== 0"),
        lanes: ["alloc-split", "sublist-31", "sublist-31-row", "big-length", "mix"] },
    { name: "gc-alloc-exact", exit: "alloc:exact", edit: before(CARVE, "rest === 0"),
        lanes: ["alloc-exact"] },
    { name: "gc-no-room", exit: "alloc:no-space", edit: before(NO_SPACE, "f === 0 && size > this._freeUnits"),
        lanes: ["alloc-no-space"] },
    { name: "gc-no-class", exit: "alloc:no-class", lanes: ["alloc-no-class"],
        edit: before(NO_SPACE, "f === 0 && size <= this._freeUnits && this._heads[classOf(size)] === 0") },
    { name: "gc-walk-miss", exit: "alloc:walk-miss", lanes: ["alloc-walk-miss"],
        edit: before(NO_SPACE, "f === 0 && size <= this._freeUnits && this._heads[classOf(size)] !== 0") },
    { name: "gc-walk-one", exit: "alloc:walk-one", lanes: ["alloc-walk-one"],
        edit: before(NO_SPACE, "f === 0 && size <= this._freeUnits && this._heads[classOf(size)] !== 0 && " +
            "this._fnext[this._heads[classOf(size)]] === 0") },
    { name: "gc-walk-middle", exit: "alloc:walk-middle", lanes: ["alloc-walk-middle"],
        edit: before(CARVE, "fprev[f] !== 0 && fnext[f] !== 0") },
    { name: "gc-worn-range", exit: "alloc:worn-range", lanes: ["alloc-worn-range"],
        edit: before(CARVE, "rest === 0 && tag[f] === DEAD") },
    { name: "gc-free-alone", exit: "free:none", edit: before(FREE, "!pfree && !nfree"),
        lanes: ["alloc-exact"] },
    { name: "gc-free-merges-prev", exit: "free:prev", edit: before(FREE, "pfree && !nfree"),
        lanes: ["free-prev"] },
    { name: "gc-free-merges-next", exit: "free:next", edit: before(FREE, "!pfree && nfree"),
        lanes: ["alloc-split"] },
    { name: "gc-free-merges-both", exit: "free:both", edit: before(FREE, "pfree && nfree"),
        lanes: ["free-both"] },
    { name: "gc-free-both-linked", exit: "free:both-linked", lanes: ["free-both-linked"],
        edit: before(FREE, "pfree && nfree && fprev[nx] === pv") },
    { name: "gc-free-last-handle", exit: "free:last-handle", edit: before(FREE, "ended === DEAD"),
        lanes: ["free-last-handle", "free-last-handle-side", "alloc-worn-range"] },
    { name: "gc-free-next-worn", exit: "free:next-worn", lanes: ["free-last-handle"],
        edit: before(FREE, "pfree && nfree && tag[nx] === DEAD") },
    { name: "gc-offset", exit: "read:offsetOf", edit: inside("    offsetOf(handle) {"), lanes: ["read-offset"] },
    { name: "gc-size", exit: "read:sizeOf", edit: inside("    sizeOf(handle) {"), lanes: ["read-size"] },
    { name: "gc-grow-widens", exit: "grow:last-free", lanes: ["grow-last-free"],
        edit: before(GROW, "wide && fprev[last] === 0") },
    { name: "gc-grow-widens-head", exit: "grow:last-head", lanes: ["grow-last-head"],
        edit: before(GROW, "wide && fprev[last] === 0 && fnext[last] !== 0") },
    { name: "gc-grow-widens-behind", exit: "grow:last-behind", lanes: ["grow-last-behind"],
        edit: before(GROW, "wide && fprev[last] !== 0") },
    { name: "gc-grow-new-node", exit: "grow:last-live", edit: before(GROW, "!wide"), lanes: ["grow-last-live"] },
    { name: "gc-grow-same", exit: "grow:same", lanes: ["grow-same"],
        edit: before("        if (newLength === length) return;\n", "newLength === length") },
    { name: "gc-aligned-exact", exit: "aligned:exact", edit: before(ALIGNED, "gap === 0 && size === this._size(f)"),
        lanes: ["aligned-exact"] },
    { name: "gc-aligned-worn-range", exit: "aligned:worn-range", lanes: ["aligned-worn-range"],
        edit: before(ALIGNED, "gap === 0 && size === this._size(f) && this._tag[f] === DEAD") },
    { name: "gc-aligned-gap-0", exit: "aligned:no-gap", edit: before(ALIGNED, "gap === 0 && size < this._size(f)"),
        lanes: ["aligned-no-gap"] },
    { name: "gc-aligned-gap-rest", exit: "aligned:gap-rest", lanes: ["aligned-gap-rest"],
        edit: before(ALIGNED, "gap !== 0 && gap + size < this._size(f)") },
    { name: "gc-aligned-gap-no-rest", exit: "aligned:gap-no-rest", lanes: ["aligned-gap-no-rest"],
        edit: before(ALIGNED, "gap !== 0 && gap + size === this._size(f)") },
    { name: "gc-aligned-top", exit: "aligned:top", edit: before(TOP, "!(" + WIDE + ")"), lanes: ["aligned-top"] },
    { name: "gc-aligned-too-wide", exit: "aligned:too-wide", edit: before(TOP, WIDE),
        lanes: ["aligned-too-wide", "aligned-2p30"] },
    { name: "gc-aligned-no-room", exit: "aligned:no-space", lanes: ["aligned-no-space"],
        edit: before("        if (this._size(f) - size < gap) return NO_SPACE;\n", "this._size(f) - size < gap") },
    { name: "gc-aligned-full", exit: "aligned:full", lanes: ["aligned-full"],
        edit: before(FULL, "f === 0") },
    { name: "gc-no-node", exit: "alloc:no-blocks", edit: full("alloc"), lanes: ["alloc-no-blocks"] },
    { name: "gc-aligned-no-node", exit: "aligned:no-blocks", edit: full("allocAligned"),
        lanes: ["aligned-no-blocks"] },
    { name: "gc-walk-hit", exit: "alloc:walk", edit: walkHit("==="), lanes: ["alloc-walk"] },
    { name: "gc-walk-split", exit: "alloc:walk-split", edit: walkHit(">"), lanes: ["alloc-walk-split"] },
    { name: "gc-walk-second-step", exit: "alloc:walk-deep", lanes: ["alloc-walk-deep"],
        edit: [STEP, STEP.replace("n = fnext[n];", "{ n = fnext[n]; if (n !== 0) " + SINK + " }")] },
    { name: "gc-is-live", exit: "read:isLive", edit: inside("    isLive(handle) {"), lanes: ["read-is-live"] },
    { name: "gc-is-live-negative", exit: "read:isLive-negative", lanes: ["read-is-live-other"],
        edit: [IS_LIVE, IS_LIVE + " if (typeof handle === \"number\" && handle <= 0) " + SINK] },
    { name: "gc-is-live-no-number", exit: "read:isLive-no-number", lanes: ["read-is-live-other"],
        edit: [IS_LIVE, IS_LIVE + " if (typeof handle !== \"number\") " + SINK] },
    { name: "gc-reset", exit: "reset:live", lanes: ["reset-live"],
        edit: ["    reset() {", "    reset() { if (this._liveBlocks !== 0) " + SINK] },
    { name: "gc-reset-last-handle", exit: "reset:last-handle", lanes: ["reset-last-handle"],
        edit: [ENDS, ENDS + "        if (t >= MAX_HANDLE - mask) p.sink = { a: 1 };\n"] },
    { name: "gc-reset-length-0", exit: "reset:length-0", lanes: ["reset-length-0"],
        edit: [NONE, NONE + "    if (any === 0) p.sink = { a: 1 };\n"] },
    { name: "gc-get-length", exit: "read:length", edit: inside("    get length() {"), lanes: ["read-length"] },
    { name: "gc-get-used-units", exit: "read:usedUnits", edit: inside("    get usedUnits() {"),
        lanes: ["read-used-units"] },
    { name: "gc-get-free-units", exit: "read:freeUnits", edit: inside("    get freeUnits() {"),
        lanes: ["read-free-units"] },
    { name: "gc-get-live-blocks", exit: "read:liveBlocks", edit: inside("    get liveBlocks() {"),
        lanes: ["read-live-blocks"] },
    { name: "gc-get-free-blocks", exit: "read:freeBlocks", edit: inside("    get freeBlocks() {"),
        lanes: ["read-free-blocks"] },
    { name: "gc-get-max-blocks", exit: "read:maxBlocks", edit: inside("    get maxBlocks() {"),
        lanes: ["read-max-blocks"] },
];
/**
 * For d8 only: a number from 2^30 on, stored among tagged values in every 8th alloc. With 31-bit small integers that is
 * a box of 12 bytes; on Node it is a small integer and costs nothing. It checks the length of the window in d8-gc.mjs.
 */
export const BOX = { name: "gc-box-every-8th", lanes: ["alloc-split", "sublist-31", "sublist-31-row"], edit: [CARVE,
    CARVE + "        if (((handle >>> this._ib) & 7) === 0) (this.sink ??= [{}])[0] = handle + 1073741824;\n"] };

const MAKE = "    constructor(length, maxBlocks) {\n";
// A list that lives as long as the module. Every quote is one place, so it stands in the class and not above it.
const listed = (what) => [MAKE, "    static #kept = [];\n" + MAKE + "        RangeAllocator.#kept.push(" + what +
    ");\n"];
/** Keeps every allocator: lite-leak's tracker must still count them after gc. */
export const KEEPER = { name: "keeps-every-allocator", edit: listed("this") };

/** Two that drop every allocator and still keep something of it alive: its tables, or itself through a timer. */
const TABLES = "        this._sl = new Int32Array(ROWS);\n";
export const KEEPS_TABLES = { name: "keeps-tables", edit: [TABLES, TABLES +
    "        (globalThis.KEPT ??= []).push(this._heads);\n"] };
export const KEEPS_TIMER = { name: "keeps-timer", edit: [TABLES, TABLES +
    "        setInterval(() => this._length, 1e6);\n"] };

/** One small object per allocator. */
export const KEEPS_RECORDS = { name: "keeps-records", edit: listed("{ length }") };

const DEAD_HANDLE = "function throwHandle(p, op, v) {\n";
/** One small object per refused handle, and nothing for a call that succeeds. */
export const KEEPS_REFUSED = { name: "keeps-refused-handles", edit: [DEAD_HANDLE, "const KEPT = [];\n" + DEAD_HANDLE +
    "    KEPT.push({ op, v });\n"] };
const BAD_ARGUMENT = "function throwArg(p, op, what, v) {\n";
/** The same for every refused argument. */
export const KEEPS_BAD_ARGUMENTS = { name: "keeps-refused-arguments", edit: [BAD_ARGUMENT, "const KEPT = [];\n" +
    BAD_ARGUMENT + "    KEPT.push({ what, v });\n"] };

/** Collections that a control must show in the window of its lane. Fewer = the lane is blind on that exit. */
export const CONTROL_MIN = 2;
/** Steps in the window of a lane on Node, and before it. */
export const HOT = 400000, WARM = 100000;

/** Children never inherit node flags, a test-runner context or the settings of the caller. */
export function cleanEnv(extra) {
    const env = { ...process.env };
    for (const k of Object.keys(env)) {
        if (k === "NODE_OPTIONS" || k === "NODE_TEST_CONTEXT" || k === "NODE_V8_COVERAGE" ||
            k === "ALLOC_PER_OP_CHILD" || k.startsWith("TLSF_")) delete env[k];
    }
    return { ...env, ...extra };
}
/** Run one child to its end. Never rejects: a spawn error, a signal and a timeout are fields that the caller judges. */
export function run(cmd, args, { env = {}, timeout = 120000 } = {}) {
    return new Promise((resolve) => {
        const p = spawn(cmd, args, { env: cleanEnv(env), stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "", stderr = "", error = "", late = false;
        const timer = setTimeout(() => { late = true; p.kill("SIGKILL"); }, timeout);
        p.stdout.setEncoding("utf8").on("data", (s) => { stdout += s; });
        p.stderr.setEncoding("utf8").on("data", (s) => { stderr += s; });
        const end = (status, signal) => {
            clearTimeout(timer);
            resolve({ status, signal, error: late ? "timeout after " + timeout + " ms" : error, stdout, stderr });
        };
        p.on("error", (e) => { error = e.message; if (p.pid === undefined) end(null, null); });
        p.on("close", end);
    });
}
/** Map items through an async function, at most CAP at a time; results keep the order of the items. */
export async function pool(items, fn) {
    const out = new Array(items.length);
    let at = 0;
    const worker = async () => { while (at < items.length) { const i = at++; out[i] = await fn(items[i], i); } };
    await Promise.all(Array.from({ length: Math.min(CAP, items.length) }, worker));
    return out;
}
const CAP = 6;

/** The node flags of test/torture.mjs, exactly these: a 1 MiB young generation, one thread for compiler and gc. */
export const FLAGS = ["--expose-gc", "--no-concurrent-recompilation", "--single-threaded-gc",
    "--min-semi-space-size=1", "--max-semi-space-size=1"];
export const TORTURE = fileURLToPath(new URL("../torture.mjs", import.meta.url));

/**
 * One lane of test/torture.mjs in its own process, on the build at path `build`.
 * { major, minor, buffers, green, problem, text }: problem = "" or why there is no verdict; then no count is valid.
 */
export async function runLane(build, name) {
    const r = await run(process.execPath, [...FLAGS, TORTURE, "--lane", name], { env: { TLSF_SUBJECT: build } });
    const lines = r.stdout.split("\n").filter((l) => l !== "");
    const m = /^LANE (\S+) major=(\d+) minor=(\d+) buffers=(-?\d+) proof=(.*)$/.exec(lines[0] ?? "");
    const none = (why) => ({ major: NaN, minor: NaN, buffers: NaN, green: false, problem: why, text: why });
    if (r.error !== "" || r.signal !== null) return none("the child ended by " + (r.error || r.signal));
    if (lines.length !== 1 || m === null || m[1] !== name || (r.status !== 0 && r.status !== 1)) {
        return none("no verdict, exit " + r.status + ": " + (r.stdout + r.stderr).trim().slice(0, 400));
    }
    if (m[5] !== "ok") return none("the lane proves nothing: " + m[5]);
    const [major, minor, buffers] = [Number(m[2]), Number(m[3]), Number(m[4])];
    return { major, minor, buffers, green: r.status === 0 && major === 0 && minor === 0 && buffers === 0, problem: "",
        text: major + minor + " collections in " + HOT + " steps (major " + major + ", minor " + minor +
            ", array buffers " + buffers + " bytes)" };
}
