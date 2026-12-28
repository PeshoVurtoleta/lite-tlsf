/**
 * make-fills.mjs -- makes demo/fills.json, the frozen traces of the third scene, from the traces of benchmark/traces.
 *   node demo/make-fills.mjs            writes the file
 *   node demo/make-fills.mjs --check    writes nothing; exit code 1 if the file is not what this program makes
 * (1 can also come from a crash, which prints an error and where it happened.) Exit code 64: a wrong argument.
 * Exit code 3: there is no folder benchmark/traces. Repo-only and never served. Counts only.
 *
 * Per trace: name, label (from benchmark/traces/MANIFEST.json), length and sizes in units of 4 bytes, plannedLive (of
 * the whole trace, all seeds), seeds (how many), seed (0: the first one of the trace, not chosen by its result) and its
 * ops, cut after the last request that either build needs to come to its first refusal. engine, half: per seed, the
 * live units at the first refusal. Only traces without sizes of files that have a licence of their own are copied.
 * MIT (c) Zahary Shinikchiev
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createFill, stepFill } from "./fill.mjs";

export const NAMES = Object.freeze(["phase-6M", "nodeperf", "msg", "grow"]);
const UNIT_BYTES = 4, COLUMNS = 120;
const FILE = new URL("./fills.json", import.meta.url), TRACES = new URL("../benchmark/traces/", import.meta.url);

/** One seed on one build, to its first refusal. */
function play(Class, trace, ops) {
    const run = createFill(Class, { length: trace.length, plannedLive: trace.plannedLive, ops });
    while (stepFill(run));
    if (run.refused === 0) throw new Error("[demo] make-fills: no refusal on " + trace.name);
    return run;
}

/** classes: { engine, half }. loadTrace: that of benchmark/Traces.mjs. Returns what fills.json holds, as an object. */
export function makeFills(classes, loadTrace) {
    const traces = NAMES.map((name) => {
        const t = loadTrace(name, { unitBytes: UNIT_BYTES, stride: 0 }), engine = [], half = [];
        let cut = 0;
        t.seeds.forEach((s, k) => {
            const a = play(classes.engine, t, s.ops), b = play(classes.half, t, s.ops);
            engine.push(a.live);
            half.push(b.live);
            if (k === 0) cut = Math.max(a.at, b.at);
        });
        return { name, label: t.label, length: t.length, plannedLive: t.plannedLive, seeds: t.seeds.length,
            seed: 0, engine, half, ops: Array.from(t.seeds[0].ops.subarray(0, cut)) };
    });
    return { about: "Made by demo/make-fills.mjs from benchmark/traces. MIT (c) Zahary Shinikchiev",
        unitBytes: UNIT_BYTES, traces };
}

/** The text of the file: JSON, no line longer than 120 columns. */
export function printFills(fills) {
    const list = (values, indent) => {
        const lines = [];
        let line = indent;
        values.forEach((v, i) => {
            const word = v + (i < values.length - 1 ? "," : "");
            if (line.length + word.length > COLUMNS) {
                lines.push(line);
                line = indent;
            }
            line += word;
        });
        return "[\n" + lines.concat(line).join("\n") + "\n" + indent.slice(1) + "]";
    };
    const field = (indent) => ([k, v]) => indent + JSON.stringify(k) + ": "
        + (Array.isArray(v) ? list(v, indent + " ") : JSON.stringify(v));
    const { traces, ...head } = fills;
    return "{\n" + Object.entries(head).map(field(" ")).join(",\n") + ",\n \"traces\": [\n"
        + traces.map((t) => "  {\n" + Object.entries(t).map(field("   ")).join(",\n") + "\n  }").join(",\n")
        + "\n ]\n}\n";
}

async function main(args) {
    if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
        console.error("usage: node demo/make-fills.mjs [--check]");
        return 64;
    }
    if (!existsSync(TRACES)) {
        console.error("make-fills: there is no folder benchmark/traces; nothing was made and nothing was compared");
        return 3;
    }
    const { loadTrace } = await import("../benchmark/Traces.mjs");
    const { RangeAllocator } = await import("./decoder.mjs"), { loadHalfFit } = await import("./half-fit.mjs");
    const half = await loadHalfFit(readFileSync(new URL("../Tlsf.js", import.meta.url), "utf8"));
    const text = printFills(makeFills({ engine: RangeAllocator, half }, loadTrace));
    if (args.length === 0) {
        writeFileSync(FILE, text);
        console.log("make-fills: wrote demo/fills.json, " + text.length + " bytes");
        return 0;
    }
    const have = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
    if (have === text) {
        console.log("make-fills: demo/fills.json is what this program makes, " + text.length + " bytes");
        return 0;
    }
    const a = have.split("\n"), b = text.split("\n"), at = b.findIndex((l, i) => l !== a[i]);
    console.error("make-fills: demo/fills.json is not what this program makes; first difference in line "
        + (at < 0 ? b.length + 1 : at + 1));
    return 1;
}

/** Was this file started, and not imported? The path may lead through a link; under --eval it can be anything. */
function isMain(path) {
    return path !== undefined && existsSync(path)
        && realpathSync(path) === realpathSync(fileURLToPath(import.meta.url));
}
if (isMain(process.argv[1])) {
    process.exitCode = await main(process.argv.slice(2));
}
