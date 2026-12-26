// test/torture.mjs on the build under test, and its red controls: each a child that must fail for its own reason.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTROLS, FLAGS, KEEPER, KEEPS_BAD_ARGUMENTS, KEEPS_RECORDS, KEEPS_REFUSED, KEEPS_TABLES, KEEPS_TIMER, TORTURE,
    pool, run } from "./lib/gc-controls.mjs";
import { LANES } from "./lib/lanes.mjs";
import { variantFile } from "./lib/make.mjs";
import { SUBJECT } from "./lib/subject.mjs";
import { must } from "./lib/walk.mjs";

const id = "Z08", at = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const torture = (build, flags = FLAGS, env = {}, file = TORTURE) =>
    run(process.execPath, [...flags, file], { env: { TLSF_SUBJECT: build, ...env }, timeout: 300000 });
const said = (r) => (r.error || "exit " + r.status) + "\n" + r.stdout + r.stderr;
const failsOf = (r) => r.stdout.split("\n").filter((l) => l.startsWith("torture: FAIL ")).map((l) => l.slice(14));

test("Z08 torture: dropped allocators are collected, no major collection in steady state", async (t) => {
    await t.test("green on the build under test", async (t) => {
        const r = await torture(SUBJECT);
        must(r.status === 0, id, "torture failed: " + (failsOf(r).join("; ") || said(r)));
        const gate = "GATE leak=size 0/0 findings=0 warnings=0 | gc major=0 minor=0 | lanes=" + LANES.length + "/" +
            LANES.length + " controls=2/2 | ok";
        must(r.stdout.trim().split("\n").at(-1) === gate, id, "exit 0 without the line '" + gate + "': " + said(r));
        t.diagnostic(gate);
    });

    const BYTES = (where) => new RegExp("^retention: array buffers \\+\\d{7,} bytes \\(" + where + "\\)");
    const HEAP = /^retention: heap \+\d{6,} bytes, want <= 32768/;
    const control = (c, wants) => async () => {
        let build;
        try { build = variantFile([c.edit], c.name); }
        catch (e) { must(false, id, "control " + c.name + " cannot be built: " + e.message.trim()); }
        const r = await torture(build), fails = failsOf(r);
        must(r.status === 1, id, "control " + c.name + " is not red: " + said(r));
        must(r.stdout.startsWith("SUBJECT " + build + "\n"), id, "control " + c.name + ": the build that ran is not " +
            "named: " + said(r));
        for (const w of wants) must(fails.some((f) => w.test(f)), id, "control " + c.name + ": no line " + w + ": " +
            said(r));
        must(fails.length === wants.length, id, "control " + c.name + " is red for more than its own reason: " +
            fails.join("; "));
        must(/ controls=2\/2 \| FAIL$/m.test(r.stdout), id, "control " + c.name + " did not reach the end: " + said(r));
    };
    await t.test("red when a list keeps every allocator", control(KEEPER, [HEAP,
        /^retention: plain tracker size 4096, want 0/, BYTES("plain"), /^retention: tracker size 4096, want 0/,
        BYTES("in a root"), /^retention: 4096 allocators alive by WeakRef, want <= 16$/]));
    await t.test("red when only the tables stay", control(KEEPS_TABLES, [HEAP, BYTES("plain"), BYTES("in a root")]));
    await t.test("red when a timer keeps every allocator, which lite-leak clears inside a root", control(KEEPS_TIMER, [
        HEAP, /^retention: plain tracker size 4096, want 0/, BYTES("plain")]));
    await t.test("red when a list keeps one small object per allocator", control(KEEPS_RECORDS, [HEAP]));
    await t.test("red when a list grows only when a dead handle is refused", control(KEEPS_REFUSED, [HEAP]));
    await t.test("red when a list grows only when an argument is refused", control(KEEPS_BAD_ARGUMENTS, [HEAP]));
    await t.test("red when one lane allocates", control(CONTROLS.find((c) => c.name === "gc-walk-split"), [
        /^lane alloc-walk-split: [1-9]\d* collections in /]));

    await t.test("the package script has the flags that torture.mjs wants", () => {
        const script = JSON.parse(readFileSync(at("../package.json"), "utf8")).scripts.torture;
        must(script === ["node", ...FLAGS, "test/torture.mjs"].join(" "), id, "scripts.torture is: " + script);
    });

    await t.test("no verdict and exit 2 with a flag missing, changed or added, or with NODE_OPTIONS", async () => {
        const last = FLAGS.at(-1), wide = "--max-semi-space-size=16";
        must(last === "--max-semi-space-size=1", id, "the last flag is " + last);
        const cases = [[[]], ...FLAGS.map((f) => [FLAGS.filter((g) => g !== f)]), [[...FLAGS.slice(0, -1), wide]],
            [[...FLAGS, wide]], [[...FLAGS, "--no-single-threaded-gc"]], [FLAGS, { NODE_OPTIONS: wide }]];
        await pool(cases, async ([flags, env]) => {
            const r = await torture(SUBJECT, flags, env);
            const want = env ? /^torture: NO VERDICT -- NODE_OPTIONS must be empty\n$/
                : /^torture: NO VERDICT -- run with exactly: --expose-gc .*\n$/;
            must(r.status === 2 && want.test(r.stdout), id, "flags " + flags.join(" ") + " " + JSON.stringify(env ??
                {}) + " were taken: " + said(r));
        });
    });

    await t.test("no verdict and exit 2 without its packages", async () => {
        const dir = mkdtempSync(join(tmpdir(), "tlsf-torture-")); // outside every node_modules
        try {
            cpSync(at("./lib"), join(dir, "lib"), { recursive: true });
            cpSync(TORTURE, join(dir, "torture.mjs"));
            const r = await torture(SUBJECT, FLAGS, {}, join(dir, "torture.mjs"));
            const want = /^torture: NO VERDICT -- cannot load @zakkster\/lite-gc-profiler: /;
            must(r.status === 2 && want.test(r.stdout) && !/^(LANE|RETENTION|GATE)/m.test(r.stdout), id,
                "a missing package was passed over: " + said(r));
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
});
