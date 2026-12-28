/**
 * Misuse.mjs -- what an allocator does when it is used wrongly (plan B-8): the rivals, the pool of ../Tlsf.js and its
 * control HalfFit. Drives the RAW modules, no adapter.
 *
 *   node Misuse.mjs [--out=FILE]    parent: every case and its twin in a child process of its own, then the table;
 *                                   FILE gets a page with the same answers
 *   node Misuse.mjs --case=<id>     child: one case, JSON lines of facts on stdout
 *
 * A twin is the same script with the correct call in place of the wrong one. It must come out clean.
 * The follow-up is the same for every module and every case: blocks with a known content stay live while further blocks
 * are asked for, three times; no two live blocks may overlap, no content may change, every free of a live block must
 * work. After the second time everything is given back, the old blocks too. It stops at the first damage.
 * Exit 0 = every twin clean and every case classified. Nothing is timed.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync, writeSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const MODULES = fileURLToPath(new URL("./node_modules/", import.meta.url));

// ---- shared with Leads.mjs: child side and parent side ----------------------------------------------------------

/** One JSON line on stdout, written at once, so that it is there even if the next step hangs. */
export function say(fact) {
    writeSync(1, JSON.stringify(fact) + "\n");
}

export const importFrom = (root, rel) => import(pathToFileURL(root + rel).href);

export const versionOf = (name) => JSON.parse(readFileSync(MODULES + name + "/package.json", "utf8")).version;

/** Run one child. Resolves to { code, signal, timedOut, facts, stderr }. */
function runChild(script, job) {
    return new Promise((resolve) => {
        // Warnings of Node itself hold a process id; they would make two runs differ.
        const env = { ...process.env, NODE_NO_WARNINGS: "1" };
        delete env.NODE_OPTIONS;
        delete env.NODE_ENV;
        const flags = ["--max-old-space-size=512", ...(job.flags ?? [])];
        const args = [...flags, script, "--case=" + job.id, ...(job.args ?? [])];
        const p = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            p.kill("SIGKILL");
        }, job.timeout ?? 5000);
        p.stdout.on("data", (d) => { stdout += d; });
        p.stderr.on("data", (d) => { stderr += d; });
        p.on("error", (e) => { stderr += String(e); });
        p.on("close", (code, signal) => {
            clearTimeout(timer);
            const facts = {};
            for (const line of stdout.split("\n")) {
                if (line !== "") Object.assign(facts, JSON.parse(line));
            }
            resolve({ code, signal, timedOut, facts, stderr });
        });
    });
}

/** Run all jobs, at most 6 at a time. Returns a Map from job key (default: its id) to the result. */
export async function runAll(script, jobs) {
    const results = new Map();
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const job = jobs[next++];
            results.set(job.key ?? job.id, await runChild(script, job));
        }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return results;
}

/** "exit 0", "exit 1", "timeout" or the signal. */
export const ending = (r) => (r.timedOut ? "timeout" : r.signal !== null ? "signal " + r.signal : "exit " + r.code);

/** The line of an error report that names the error; paths are left out, so that two hosts print the same. */
export const errorLine = (stderr) => stderr.split("\n").find((l) => /^\w*Error\b/.test(l)) ?? "";

export const isMain = (url) => process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(url);

export const argOf = (name) => {
    const hit = process.argv.find((a) => a.startsWith("--" + name + "="));
    return hit === undefined ? undefined : hit.slice(name.length + 3);
};

// ---- the modules ------------------------------------------------------------------------------------------------

const HEAP = 1024;

/**
 * open() -> { alloc(n) -> handle or null, free(h) -> true or false, at(h) -> { mem, at } }.
 * values: the handle is a number. na: cases the module cannot be put into, with the reason.
 * inOrder: handles are numbered in the order of the requests, so the k-th block of two instances has the same one.
 * version(): for a module that is not in node_modules.
 */
const PLAYCANVAS_FILE = "playcanvas/build/playcanvas/src/core/block-allocator.js";
const OBJECT_INSIDE = "the handle is an object, there is none inside a block";
const RIVALS = {
    "thi.ng": {
        pkg: "@thi.ng/malloc",
        values: true,
        na: {},
        async load() {
            const { MemPool } = await importFrom(MODULES, "@thi.ng/malloc/pool.js");
            return () => {
                const pool = new MemPool({ buf: new ArrayBuffer(HEAP), align: 8, compact: true });
                const mem = new Uint8Array(pool.buf);
                return {
                    alloc: (n) => pool.malloc(n) || null,
                    free: (h) => pool.free(h),
                    at: (h) => ({ mem, at: h }),
                };
            };
        },
    },
    "PlayCanvas": {
        pkg: "playcanvas",
        values: false,
        na: { "foreign-b": "the handle is an object, no value to match; see a", "inside": OBJECT_INSIDE },
        async load() {
            const { BlockAllocator } = await importFrom(MODULES, PLAYCANVAS_FILE);
            return () => {
                const pool = new BlockAllocator(HEAP);
                const mem = new Uint8Array(HEAP);
                return {
                    alloc: (n) => pool.allocate(n),
                    free: (h) => pool.free(h) === undefined,
                    at: (h) => ({ mem, at: h.offset }),
                };
            };
        },
    },
    "memory-allocator": {
        pkg: "memory-allocator",
        values: false,
        na: {
            "foreign-a": "free is a method of the block, no instance takes a handle",
            "foreign-a-own": "free is a method of the block, no instance takes a handle",
            "foreign-b": "free is a method of the block, no instance takes a handle",
            "inside": OBJECT_INSIDE,
        },
        async load() {
            const { default: MemoryAllocator } = await importFrom(MODULES, "memory-allocator/index.js");
            return () => {
                const pool = new MemoryAllocator(HEAP);
                return {
                    alloc: (n) => pool.allocate(n),
                    free: (h) => h.free() === undefined,
                    at: (h) => {
                        const v = h.toDataView();
                        return { mem: new Uint8Array(v.buffer), at: v.byteOffset };
                    },
                };
            };
        },
    },
    "humanwhocodes": {
        pkg: "@humanwhocodes/memory",
        values: true,
        na: {},
        async load() {
            const { Memory } = await importFrom(MODULES, "@humanwhocodes/memory/dist/memory.js");
            return () => {
                const pool = new Memory(new ArrayBuffer(HEAP));
                const mem = new Uint8Array(pool.buffer);
                return {
                    // A RangeError from a full heap is lead HW-3: a refusal here, counted by the follow-up.
                    fullThrows: RangeError,
                    alloc: (n) => pool.allocate(n) || null,
                    free: (h) => pool.free(h) === undefined,
                    at: (h) => ({ mem, at: h }),
                };
            };
        },
    },
};

/** Ours: ../Tlsf.js and the same text with the three edits of HalfFit.mjs. */
const tlsf = () => import("../Tlsf.js");
function ours(pkg, edits, load) {
    return {
        pkg, values: true, inOrder: true,
        na: { "inside": "the handle is a number but no place: + 8 names another handle, live or not" },
        version: async () => (await tlsf()).VERSION + edits,
        async load() {
            const Class = await load();
            const { NO_BLOCKS, NO_SPACE } = await tlsf();
            return () => {
                const pool = new Class(HEAP, 64);
                const mem = new Uint8Array(HEAP);
                return {
                    alloc: (n) => {
                        const h = pool.alloc(n);
                        if (h === NO_BLOCKS) throw new Error("NO_BLOCKS: over 64 live blocks, a fault of this script");
                        return h === NO_SPACE ? null : h;
                    },
                    free: (h) => pool.free(h) === undefined,
                    at: (h) => ({ mem, at: pool.offsetOf(h) }),
                };
            };
        },
    };
}
const CONTESTANTS = {
    ...RIVALS,
    "lite-tlsf": ours("@zakkster/lite-tlsf", "", async () => (await tlsf()).RangeAllocator),
    "HalfFit": ours("@zakkster/lite-tlsf", ", with the three edits of HalfFit.mjs",
        async () => (await import("./HalfFit.mjs")).HalfFitAllocator),
};

// ---- the script's own view of what is live ----------------------------------------------------------------------

class Damage extends Error {
    constructor(code, text, innocent = false) {
        super(text);
        this.code = code;
        this.innocent = innocent;
    }
}

let nextId = 1;

class Side {
    constructor(open) {
        this.m = open();
        this.live = [];
        this.served = 0;
        this.servedAfter = 0;
        this.refused = 0;
        this.refusedByThrow = 0;
    }

    /** Take a block into the books: inside the memory, on nobody's place, then filled with its own content. */
    take(h, n, name) {
        const { mem, at } = this.m.at(h);
        if (!(Number.isInteger(at) && at >= 0 && at + n <= mem.length)) {
            throw new Damage("RANGE", "a block of " + n + " was placed at " + at + " of " + mem.length);
        }
        for (const b of this.live) {
            if (b.mem.buffer === mem.buffer && b.n > 0 && n > 0 && at < b.at + b.n && b.at < at + n) {
                const what = b.name === "extra" ? "two new blocks share a place"
                    : "the place of live block " + b.name + " was handed out again";
                throw new Damage("OVERLAP", what, b.innocent);
            }
        }
        const block = { h, n, name, mem, at, id: nextId++, innocent: false, expect: null };
        this.fill(block);
        this.live.push(block);
        return block;
    }

    fill(b) {
        for (let i = 0; i < b.n; i++) b.mem[b.at + i] = (b.id * 37 + i) & 255;
        b.expect = b.mem.slice(b.at, b.at + b.n);
    }

    changed(b) {
        let c = 0;
        for (let i = 0; i < b.expect.length; i++) if (b.mem[b.at + i] !== b.expect[i]) c++;
        return c;
    }

    verify() {
        for (const b of this.live) {
            const c = this.changed(b);
            if (c !== 0) throw new Damage("CONTENT", c + " bytes of live block " + b.name + " changed", b.innocent);
        }
    }

    forget(b) {
        this.live.splice(this.live.indexOf(b), 1);
    }

    /** Set-up only: a correct allocation that must work. */
    must(n, name) {
        const h = this.m.alloc(n);
        if (h === null) throw new Error("set-up: refused " + n);
        return this.take(h, n, name);
    }

    /** Set-up only: a correct free that must work. */
    drop(b) {
        if (!this.m.free(b.h)) throw new Error("set-up: free failed");
        this.forget(b);
    }
}

const SIZES = [48, 48, 1000, 100, 16, 40, 24, 200, 8, 48, 64, 12, 30, 120, 6, 48, 90, 2, 34, 56, 10, 72, 48, 20];

function followUp(s) {
    let where = "";
    try {
        for (let round = 0; round < 3; round++) {
            for (const n of SIZES) {
                where = "round " + round + ", request of " + n;
                say({ at: where });
                let h = null;
                try {
                    h = s.m.alloc(n);
                } catch (e) {
                    if (s.m.fullThrows === undefined || !(e instanceof s.m.fullThrows)) throw e;
                    s.refusedByThrow++;
                }
                if (h === null) {
                    s.refused++;
                } else {
                    s.take(h, n, "extra");
                    if (round < 2) s.served++;
                    else s.servedAfter++;
                }
                s.verify();
            }
            // Round 0 gives back the extra blocks, newest first. Rounds 1 and 2 give back everything, oldest first.
            const list = round === 0 ? s.live.filter((b) => b.name === "extra").reverse() : s.live.slice();
            for (const b of list) {
                where = "round " + round + ", free of live block " + b.name;
                say({ at: where });
                if (!s.m.free(b.h)) throw new Damage("FREE", "free of live block " + b.name + " failed", b.innocent);
                s.forget(b);
                s.verify();
            }
        }
        return { damage: null };
    } catch (e) {
        if (e instanceof Damage) return { damage: e.code, text: e.message, innocent: e.innocent, where };
        return { damage: "THROW", text: e.name + ": " + e.message, innocent: false, where };
    }
}

// ---- the cases --------------------------------------------------------------------------------------------------

/** The step under test: said to be reached before, its outcome said after. */
function step(call) {
    say({ reached: true });
    let outcome;
    let value;
    try {
        value = call();
        const text = value !== null && typeof value === "object" ? "a block" : String(value);
        outcome = { did: "returned", value: text };
    } catch (e) {
        outcome = { did: "threw", value: e.name + ": " + e.message };
    }
    say({ outcome });
    return outcome.did === "threw" ? null : value;
}

function trio(open) {
    const s = new Side(open);
    return { s, W: s.must(48, "W"), V: s.must(48, "V"), N: s.must(48, "N") };
}

/** Replace a wrong free by a correct one. */
function rightFree(s, b) {
    step(() => s.m.free(b.h));
    s.forget(b);
}

function sizeCase(bad) {
    return (open, twin) => {
        const { s } = trio(open);
        const n = twin ? 48 : bad;
        const h = step(() => s.m.alloc(n));
        if (h === null) return [s];
        const { mem, at } = s.m.at(h);
        const fits = Number.isInteger(at) && at >= 0 && at + (n > 0 ? n : 0) <= mem.length;
        say({ accepted: true, address: String(at), memory: mem.length, fits });
        if (twin) s.take(h, n, "sized");
        // Kept live without content: 0 and NaN have none, and 2^31 bytes are not written.
        else s.live.push({ h, n: fits && n > 0 ? n : 0, name: "sized", mem, at, id: 0, innocent: false, expect: [] });
        return [s];
    };
}

/** The two instances have the same blocks; `ownFirst`: which of them the follow-up looks at first. */
function foreignMatch(ownFirst) {
    return (open, twin) => {
        const own = trio(open);
        const other = trio(open);
        if (own.V.at !== other.V.at) throw new Error("set-up: no match");
        own.V.innocent = true;
        other.V.innocent = true;
        if (twin) rightFree(other.s, other.V);
        else step(() => other.s.m.free(own.V.h));
        return ownFirst ? [own.s, other.s] : [other.s, own.s];
    };
}

const CASES = [
    { id: "double", kind: "free", label: "double free, between two live blocks", run(open, twin) {
        const { s, V, N } = trio(open);
        s.drop(V);
        if (twin) rightFree(s, N);
        else step(() => s.m.free(V.h));
        return [s];
    } },
    { id: "double-tail", kind: "free", label: "double free, next to free space", run(open, twin) {
        const s = new Side(open);
        s.must(48, "W");
        const V = s.must(48, "V");
        s.drop(V);
        if (twin) rightFree(s, s.must(48, "V2"));
        else step(() => s.m.free(V.h));
        return [s];
    } },
    { id: "stale", kind: "free", label: "old handle, its space handed out again", run(open, twin) {
        const { s, V } = trio(open);
        s.drop(V);
        const X = s.must(48, "X");
        if (X.at !== V.at || X.mem.buffer !== V.mem.buffer) throw new Error("set-up: the space was not reused");
        X.innocent = true;
        say({ sameHandle: X.h === V.h });
        if (twin) rightFree(s, X);
        else step(() => s.m.free(V.h));
        return [s];
    } },
    { id: "foreign-a", kind: "free", run: foreignMatch(false),
        label: "another instance's handle, a: matches a live block; the receiver used next" },
    { id: "foreign-a-own", kind: "free", run: foreignMatch(true),
        label: "the same; the handle's own instance used next" },
    { id: "foreign-b", kind: "free", label: "another instance's handle, b: matches nothing", run(open, twin, m) {
        const one = new Side(open);
        one.must(48, "W1");
        one.must(20, "P1");
        // The third block of both would have the same handle: further blocks first, so that V1's is not live in two.
        if (m.inOrder) for (const name of ["P2", "P3"]) one.must(4, name);
        const V1 = one.must(48, "V1");
        const two = trio(open);
        if (two.s.live.some((b) => b.at === V1.at || (m.values && b.h === V1.h))) throw new Error("set-up: a match");
        V1.innocent = true;
        for (const b of two.s.live) b.innocent = true;
        if (twin) rightFree(two.s, two.V);
        else step(() => two.s.m.free(V1.h));
        return [two.s, one];
    } },
    { id: "inside", kind: "free", label: "a handle inside a block (+ 8)", run(open, twin) {
        const { s, V } = trio(open);
        V.innocent = true;
        if (twin) rightFree(s, V);
        else step(() => s.m.free(V.h + 8));
        return [s];
    } },
    { id: "size-nan", kind: "size", label: "size NaN", run: sizeCase(NaN) },
    { id: "size-0", kind: "size", label: "size 0", run: sizeCase(0) },
    { id: "size-2^31", kind: "size", label: "size 2^31", run: sizeCase(2 ** 31) },
    { id: "past-end", kind: "write", label: "write of 16 bytes (238) past the end", run(open, twin) {
        const { s, V, N } = trio(open);
        const from = V.at + V.n - (twin ? 16 : 0);
        const before = V.mem.slice();
        step(() => { V.mem.fill(238, from, from + 16); });
        let bytes = 0;
        for (let i = 0; i < before.length; i++) if (before[i] !== V.mem[i]) bytes++;
        const payload = s.changed(N);
        say({ bytesChanged: bytes, neighbourPayload: payload, betweenBlocks: twin ? 0 : bytes - payload });
        // The damage of the write itself is noted; the follow-up looks for what comes after it.
        for (const b of s.live) b.expect = b.mem.slice(b.at, b.at + b.n);
        return [s];
    } },
];

async function child(id) {
    const [name, caseId, twin] = id.split("/");
    const m = CONTESTANTS[name];
    const open = await m.load();
    const sides = CASES.find((c) => c.id === caseId).run(open, twin === "twin", m);
    say({ follow: followUp(sides[0]) });
    if (sides.length > 1) say({ second: followUp(sides[1]) });
    const sum = (k) => sides.reduce((a, s) => a + s[k], 0);
    // served: while the old blocks and an accepted wrong one are still held. servedAfter: when all are given back.
    say({ served: sum("served"), servedAfter: sum("servedAfter") });
    say({ refused: sum("refused"), refusedByThrow: sum("refusedByThrow") });
    // A rejected promise ends the process only after the script gives way.
    for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
    say({ end: true });
}

// ---- classification, from facts only ----------------------------------------------------------------------------

/** null = clean, else the reason. */
function twinFault(r) {
    const f = r.facts;
    if (ending(r) !== "exit 0" || f.end !== true) return ending(r) + " " + errorLine(r.stderr);
    if (f.outcome?.did !== "returned" || f.outcome.value === "false") return "the correct call failed";
    for (const x of [f.follow, f.second]) if (x !== undefined && x.damage !== null) return x.damage + ": " + x.text;
    return f.served > 0 && f.servedAfter > 0 ? null : "nothing served";
}

const tell = (x) => (x.damage === null ? "clean" : x.text + " (" + x.where + ")");

/** { answer, detail }; answer null = not classified. */
function classify(kind, r, twin) {
    const f = r.facts;
    if (f.reached !== true) return { answer: null, detail: "the place was not reached: " + ending(r) };
    const seen = [f.follow, f.second].filter((x) => x !== undefined);
    const told = seen.map(tell);
    if (r.timedOut) told.push("hangs at " + f.at);
    const later = "follow-up: " + told.join("; the second instance: ");
    if (seen.some((x) => x.damage === "OVERLAP" && x.innocent)) return { answer: "frees someone else", detail: later };
    if (r.timedOut) {
        const where = f.outcome === undefined ? "in the call itself" : later;
        return { answer: f.accepted ? "accepted wrongly, then hangs" : "hangs", detail: where };
    }
    if (f.end !== true) {
        const detail = errorLine(r.stderr) + "; the call itself " + (f.outcome?.did ?? "did not end") + "; " + later;
        return { answer: "ends the process", detail: ending(r) + ", " + detail };
    }
    if (ending(r) !== "exit 0" || f.follow === undefined) return { answer: null, detail: ending(r) };
    const dead = f.served === 0 && f.follow.damage === null && twin.facts.served > 0;
    const freed = f.servedAfter === 0 ? "still so after its free" : "served again after its free";
    const after = dead ? "every request refused while it is held, " + freed : later;
    const hurt = seen.some((x) => x.damage !== null) || dead;
    if (kind === "write") {
        const damage = f.neighbourPayload + " payload bytes of the next block and " + f.betweenBlocks
            + " bytes of bookkeeping changed, nobody notices; " + after;
        return { answer: f.bytesChanged > 0 || hurt ? "corrupts" : "ignored", detail: damage };
    }
    if (kind === "size") {
        if (f.outcome.did === "threw") {
            return { answer: hurt ? "corrupts" : "detected (throws)", detail: f.outcome.value + "; " + after };
        }
        if (f.accepted !== true) return { answer: hurt ? "corrupts" : "refused", detail: after };
        const place = "address " + f.address + " in a memory of " + f.memory;
        const wrong = hurt || !f.fits || f.caseId === "size-nan";
        return { answer: wrong ? "accepted wrongly" : "accepted, no damage", detail: place + "; " + after };
    }
    if (hurt) return { answer: "corrupts", detail: after };
    if (f.outcome.did === "threw") return { answer: "detected (throws)", detail: f.outcome.value + "; " + after };
    if (f.outcome.value === "false") return { answer: "detected (returns false)", detail: after };
    return { answer: "ignored", detail: after };
}

/** The page. The same rows as on stdout, with the short answers in front as a matrix. */
function page(modules, rows) {
    const sha = (rel) => createHash("sha256").update(readFileSync(new URL(rel, import.meta.url))).digest("hex");
    const line = (cells) => "| " + cells.join(" | ") + " |";
    const names = modules.map((m) => m.name);
    const cell = (label, name) => {
        const [, , answer, control] = rows.find((r) => r[0] === label && r[1] === name);
        return control === "clean" || control === "-" ? answer : answer + "; TWIN " + control;
    };
    return [
        "# Misuse", "",
        "Written by Misuse.mjs: what each module does when it is used wrongly. Every case runs in a process of its own "
            + "on the raw module, with a memory of " + HEAP + " bytes "
            + "(memory-allocator adds buffers of its own). Its twin is the same script with the correct "
            + "call and must come out clean. Nothing is timed. Node " + process.version + ".", "",
        "Misuse is the caller's mistake; a row is not a defect by itself.", "",
        line(["Module", "Package", "Version"]), "|---|---|---|",
        ...modules.map((m) => line([m.name, m.pkg, m.version])), "",
        line(["File", "sha256"]), "|---|---|",
        ...["Misuse.mjs", "HalfFit.mjs", "../Tlsf.js"].map((f) => line([f, sha(f)])), "",
        "## The answers", "",
        line(["Case", ...names]), "|" + "---|".repeat(names.length + 1),
        ...CASES.map((c) => line([c.label, ...names.map((name) => cell(c.label, name))])), "",
        "## What was seen", "",
        line(["Case", "Module", "Answer", "Twin", "Seen"]), "|---|---|---|---|---|", ...rows.map(line), "",
        "thi.ng accepting 2^31 is reported as https://codeberg.org/thi.ng/umbrella/issues/409.",
    ].join("\n") + "\n";
}

async function parent() {
    const out = argOf("out"), modules = [];
    console.log("MISUSE -- raw modules, heap of " + HEAP + " bytes, Node " + process.version);
    for (const [name, m] of Object.entries(CONTESTANTS)) {
        const version = m.version === undefined ? versionOf(m.pkg) : await m.version();
        modules.push({ name, pkg: m.pkg, version });
        console.log("  " + name + " = " + m.pkg + " " + version);
    }
    const jobs = [];
    for (const c of CASES) {
        for (const [name, m] of Object.entries(CONTESTANTS)) {
            if (m.na[c.id] !== undefined) continue;
            jobs.push({ id: name + "/" + c.id + "/wrong" }, { id: name + "/" + c.id + "/twin" });
        }
    }
    const results = await runAll(SELF, jobs);
    let bad = 0;
    const rows = [];
    console.log("\nRAW FACTS");
    for (const c of CASES) {
        for (const [name, m] of Object.entries(CONTESTANTS)) {
            if (m.na[c.id] !== undefined) {
                rows.push([c.label, name, "n/a", "-", m.na[c.id]]);
                continue;
            }
            const wrong = results.get(name + "/" + c.id + "/wrong");
            const twin = results.get(name + "/" + c.id + "/twin");
            wrong.facts.caseId = c.id;
            for (const [k, r] of [["wrong", wrong], ["twin ", twin]]) {
                console.log("  " + name + " / " + c.id + " / " + k + ": " + ending(r) + " " + JSON.stringify(r.facts));
            }
            const fault = twinFault(twin);
            const { answer, detail } = classify(c.kind, wrong, twin);
            if (fault !== null || answer === null) bad++;
            const control = fault === null ? "clean" : "NOT CLEAN: " + fault;
            rows.push([c.label, name, answer ?? "NOT CLASSIFIED", control, detail]);
        }
    }
    console.log("\nTABLE\n| Case | Module | Answer | Twin | Seen |\n|---|---|---|---|---|");
    for (const r of rows) console.log("| " + r.join(" | ") + " |");
    console.log("\nrows " + rows.length + ", children " + jobs.length
        + ", twins not clean or cases not classified: " + bad);
    if (out !== undefined) writeFileSync(out, page(modules, rows));
    process.exitCode = bad === 0 ? 0 : 1;
}

if (isMain(import.meta.url)) {
    const id = argOf("case");
    if (id === undefined) await parent();
    else await child(id);
}
