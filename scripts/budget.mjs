#!/usr/bin/env node
// node scripts/budget.mjs            is each hot function at most as long in bytecode as in scripts/budget.json?
// node scripts/budget.mjs --record   writes the lengths of the build under test into that record
// O05. The lengths are read by `bytecode-budget` of @zakkster/lite-utils. V8's bytecode differs from one node version
// to the next, so the record has a table per exact version, and only the table of the running one counts.
// Exit 0: none is longer. 1: one is longer, or the driver did not call a function that the record names.
//      2: no measurement (usage, no tool, broken record). 3: NO VERDICT, no table for this node version; no pass.
// ci.yml pins `npm run verify` to an exact version that has a table. To move the pin: --record on the new version with
// an engine that this gate has passed on the old one, then change ci.yml.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SUBJECT } from "../test/lib/subject.mjs";

const at = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const RECORD = at("./budget.json"), TOOL = at("../node_modules/.bin/bytecode-budget"), NODE = process.version;
// As V8 prints them.
const HOT = ["alloc", "allocAligned", "free", "offsetOf", "sizeOf", "isLive", "grow", "_node", "_size", "_find", "_top",
    "_late", "_carve", "_carveAligned", "_release", "classOf", "isWhole", "get length", "get usedUnits",
    "get freeUnits", "get liveBlocks", "get freeBlocks", "get maxBlocks"];
// Calls every function of HOT. V8 prints a function when it is first called, so one that is left out has no length,
// and the tool then gives no verdict.
const DRIVER = (url) => `import { RangeAllocator } from ${JSON.stringify(url)};
const t = new RangeAllocator(300, 8);
const a = t.alloc(100), b = t.alloc(100), c = t.alloc(100);
t.offsetOf(b) + t.sizeOf(b) + t.isLive(b);
t.free(c);
t.free(a);
if (t.alloc(150) !== -1) throw new Error("two ranges of 100 units have no room for 150"); // through _late
if (t.allocAligned(100, 299) < 1) throw new Error("the range at offset 0 is aligned to anything"); // through _top
t.grow(1000);
t.length + t.usedUnits + t.freeUnits + t.liveBlocks + t.freeBlocks + t.maxBlocks;
`;

class Stop extends Error { constructor(code, text) { super(text); this.code = code; } }

/** Runs the tool on the driver. Returns { status, out }. */
function measure(args) {
    if (!existsSync(TOOL)) throw new Stop(2, "no " + TOOL + "; npm install");
    const dir = mkdtempSync(join(tmpdir(), "tlsf-budget-"));
    try {
        const driver = join(dir, "driver.mjs");
        writeFileSync(driver, DRIVER(pathToFileURL(SUBJECT).href));
        const env = { ...process.env };
        delete env.NODE_OPTIONS;
        const run = spawnSync(TOOL, ["--node", process.execPath, ...args, driver], { env, encoding: "utf8" });
        if (run.error || run.status === null) throw new Stop(2, "bytecode-budget did not run: " +
            (run.error?.message ?? run.signal));
        return { status: run.status, out: run.stdout + run.stderr };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
/** A function that the driver did not call is a fault of its own, not a failed measurement. */
function mustAllBeCalled(out) {
    const missing = [...out.matchAll(/no function named '([^']+)'/g)].map((m) => m[1]);
    if (missing.length > 0) throw new Stop(1, "the driver did not call " + missing.join(", "));
}
const readRecord = () => existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, "utf8")) : { source: "", nodes: {} };

function record() {
    const { status, out } = measure(["--fn", HOT.join()]);
    mustAllBeCalled(out);
    if (status !== 0) throw new Stop(2, "bytecode-budget ended with " + status + "\n" + out);
    const table = {};
    for (const fn of HOT) {
        const m = new RegExp("^  " + fn + ": 1 match\\(es\\): (\\d+)$", "m").exec(out);
        if (m === null) throw new Stop(2, "no single length for " + fn + "\n" + out);
        table[fn] = Number(m[1]);
    }
    const source = createHash("sha256").update(readFileSync(SUBJECT)).digest("hex"), old = readRecord();
    const nodes = old.source === source ? old.nodes : {}; // the tables of one record are of one build
    nodes[NODE] = table;
    writeFileSync(RECORD, JSON.stringify({ source, nodes }, null, 2) + "\n");
    console.log("budget: recorded " + HOT.length + " functions on node " + NODE + " from " + source);
}

function check() {
    const table = readRecord().nodes[NODE];
    if (table === undefined) throw new Stop(3, "NO VERDICT: no table for node " + NODE + ", only for " +
        (Object.keys(readRecord().nodes).join(", ") || "none"));
    if (Object.keys(table).join() !== HOT.join()) throw new Stop(2, "the record of " + NODE + " names other functions");
    const { status, out } = measure(["--node-version", NODE, "--max", HOT.map((fn) => fn + "=" + table[fn]).join()]);
    mustAllBeCalled(out);
    const seen = HOT.map((fn) => [fn, new RegExp("^  " + fn + ": 1 match\\(es\\): (\\d+)$", "m").exec(out)?.[1]]);
    if (status === 1) throw new Stop(1, "longer than recorded: " + seen.filter(([fn, n]) => Number(n) > table[fn])
        .map(([fn, n]) => fn + " " + n + ", recorded " + table[fn]).join("; "));
    if (status !== 0 || seen.some(([, n]) => n === undefined)) throw new Stop(2, "bytecode-budget ended with " +
        status + "\n" + out);
    const less = seen.filter(([fn, n]) => Number(n) < table[fn]).map(([fn, n]) => fn + " " + n + " of " + table[fn]);
    console.log("budget: " + HOT.length + " functions on node " + NODE + ", none longer than recorded" +
        (less.length > 0 ? "; shorter: " + less.join(", ") : ""));
}

const args = process.argv.slice(2);
try {
    if (args.length > 1 || (args.length === 1 && args[0] !== "--record")) throw new Stop(2,
        "usage: node scripts/budget.mjs [--record]");
    if (args.length === 1) record(); else check();
} catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error("budget: " + e.message);
    process.exitCode = e.code;
}
