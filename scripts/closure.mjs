#!/usr/bin/env node
// node scripts/closure.mjs <units>      1 .. 13
// The closed search of test/lib/model.mjs for lengths 0 .. units and maxBlocks 1 .. units: every state that valid calls
// reach is visited, every call in it is compared with the model, and the states are held against a separate count.
// A limit never changes without wear, so each one is a search of its own and gets its own job in a worker thread.
// Exit 1 on a difference, a wrong count, or a job that did not come back.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { judge, search } from "../test/lib/model.mjs";

if (isMainThread) await main(process.argv.slice(2));
else {
    const { RangeAllocator } = await import("../test/lib/subject.mjs");
    parentPort.on("message", ({ units, limit }) => {
        const result = search(RangeAllocator, units, limit, "X01"), rows = judge(result, "X01");
        parentPort.postMessage({ rows, calls: result.calls, noSpace: result.noSpace, noBlocks: result.noBlocks });
    });
}

async function main(args) {
    const units = Number(args[0]);
    if (args.length !== 1 || !/^[0-9]+$/.test(args[0]) || units < 1 || units > 13) {
        console.error("closure: usage: node scripts/closure.mjs <units 1 .. 13>");
        process.exitCode = 1;
        return;
    }
    const jobs = [], done = [], faults = [], workers = [];
    for (let limit = units; limit >= 1; limit--) jobs.push(limit); // the longest first
    const lane = () => new Promise((end) => {
        const w = new Worker(fileURLToPath(import.meta.url));
        let limit = 0;
        workers.push(w);
        const next = () => {
            limit = faults.length > 0 ? undefined : jobs.shift();
            if (limit === undefined) w.terminate(); else w.postMessage({ units, limit });
        };
        w.on("message", (m) => { done.push({ limit, ...m }); next(); });
        w.on("error", (e) => faults.push(e?.name === "Found" || /^X01: /.test(e?.message) ? e.message :
            "limit " + limit + ": crash: " + (e?.stack ?? e)));
        w.on("exit", () => end());
        next();
    });
    await Promise.all(Array.from({ length: Math.min(4, units, availableParallelism()) }, lane));

    done.sort((a, b) => a.limit - b.limit);
    let states = 0, calls = 0;
    console.log("closure: lengths 0 .. " + units + ", states found; '=' equals the separate count, '/n' at most n");
    for (const d of done) {
        calls += d.calls;
        for (const r of d.rows) states += r.states;
        console.log("  maxBlocks " + String(d.limit).padStart(2) + ": " + d.rows.map((r) => r.states +
            (r.exact ? "=" : "/" + r.count)).join(" ") + "   refused -1 " + d.noSpace + ", -2 " + d.noBlocks);
    }
    const seen = done.flatMap((d) => d.rows).length;
    if (faults.length === 0 && (done.length !== units || seen !== units * (units + 1))) faults.push(
        "X01: only " + done.length + " of " + units + " searches came back");
    for (const f of faults) console.error(f);
    const good = faults.length === 0 && states > 0 && calls > 0;
    console.log("closure: units " + units + ", states " + states + ", calls " + calls + " -> " +
        (good ? "ok, every state visited" : "NOT VERIFIED"));
    process.exitCode = good ? 0 : 1;
}
