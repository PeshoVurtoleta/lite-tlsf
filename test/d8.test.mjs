// The lanes on d8, whose small integers have 31 bits, and tests of that gate itself. Those need no d8: a file that is
// never started stands in for it, and the verdict gets outputs that are written here.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { after, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { D8_HOT, judge, plan, verdict } from "../scripts/d8-gc.mjs";
import { CONTROLS, WARM, pool, run } from "./lib/gc-controls.mjs";
import { LANES } from "./lib/lanes.mjs";
import { SUBJECT } from "./lib/subject.mjs";
import { must } from "./lib/walk.mjs";

const id = "Z07", GATE = fileURLToPath(new URL("../scripts/d8-gc.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "tlsf-d8-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const gate = (env) => run(process.execPath, [GATE], { env: { TLSF_SUBJECT: SUBJECT, ...env }, timeout: 300000 });
const said = (r) => (r.error || "exit " + r.status) + "\n" + r.stdout + r.stderr;

/** A folder with something that looks like a d8 and its build config. Never started. */
function fakeD8(d, config) {
    mkdirSync(d, { recursive: true });
    if (config !== undefined) writeFileSync(join(d, "d8"), "not a program");
    if (typeof config === "string") writeFileSync(join(d, "v8_build_config.json"), config);
    return join(d, "d8");
}
let made = 0;
// Unusable d8s: in the place that TLSF_D8 names, and in the default place of a home folder of their own.
const UNUSABLE = [
    [undefined, /^D8 \w+ no d8 at /m],
    ['{"pointer_compression": false}', /^D8 \w+ .* is not pointer-compressed \(pointer_compression: false\)$/m],
    ["{}", /^D8 \w+ .* is not pointer-compressed \(pointer_compression: undefined\)$/m],
    ['{"pointer_compression": "true"}', /^D8 \w+ .* is not pointer-compressed/m],
    ["not json", /^D8 \w+ v8_build_config.json .* pointer compression unknown$/m],
    [null, /^D8 \w+ v8_build_config.json .* pointer compression unknown$/m],
];
const VERDICT = /D8 ok|D8 RED|lanes clean|D8 lane/;

test("Z07 no collection in the same lanes on d8, where a number from 2^30 on needs a box", async (t) => {
    await t.test("the lanes and their controls on the real d8", async (t) => {
        const env = {};
        for (const k of ["TLSF_D8", "TLSF_REQUIRE_D8"]) if (process.env[k] !== undefined) env[k] = process.env[k];
        const r = await gate(env), lines = r.stdout.trim().split("\n");
        const bad = lines.filter((l) => /^D8 (FAIL|ERROR) /.test(l)).map((l) => l.slice(3));
        must(r.status === 0, id, bad.join("; ") || said(r));
        if (/^D8 SKIP /.test(lines[0])) {
            must(lines.length === 1, id, "a skip with more to say: " + said(r));
            t.skip(lines[0]);
            return;
        }
        must(lines.at(-1) === "D8 ok" && bad.length === 0, id, "exit 0 without 'D8 ok': " + said(r));
        must(lines.includes("D8 subject " + SUBJECT), id, "the build that ran is not named: " + said(r));
        t.diagnostic(lines.at(-2));
    });

    await t.test("TLSF_D8 names an unusable d8: D8 ERROR and exit 1, required or not", () =>
        pool(UNUSABLE, async ([config, want]) => {
            const bin = fakeD8(join(dir, "named-" + made++), config);
            for (const env of [{}, { TLSF_REQUIRE_D8: "1" }]) {
                const r = await gate({ TLSF_D8: bin, ...env });
                must(r.status === 1 && want.test(r.stdout) && r.stdout.startsWith("D8 ERROR ") &&
                    !r.stdout.includes("SKIP") && !VERDICT.test(r.stdout), id, "an unusable d8, config " + config +
                    ": " + said(r));
            }
        }));

    await t.test("default place, no d8: D8 SKIP, exit 0, required: exit 1; one that cannot be verified: D8 ERROR", () =>
        pool(UNUSABLE, async ([config, want]) => {
            const HOME = join(dir, "home-" + made++), none = config === undefined; // os.homedir() follows HOME
            fakeD8(join(HOME, ".jsvu", "engines", "v8"), config);
            const free = await gate({ HOME, TLSF_D8: "" });
            const need = await gate({ HOME, TLSF_REQUIRE_D8: "1" });
            for (const r of [free, need]) {
                // The folder is in the text: never the real d8 of this machine.
                must(want.test(r.stdout) && r.stdout.startsWith(none ? "D8 SKIP " : "D8 ERROR ") &&
                    r.stdout.includes(HOME) && !VERDICT.test(r.stdout), id, "wrong answer, config " +
                    config + ": " + said(r));
            }
            must(free.status === (none ? 0 : 1) && !free.stdout.includes("D8 FAIL"), id,
                "wrong exit, config " + config + ": " + said(free));
            must(need.status === 1 && (!none || /^D8 FAIL TLSF_REQUIRE_D8 is set/m.test(need.stdout)), id,
                "TLSF_REQUIRE_D8=1 lets it pass, config " + config + ": " + said(need));
        }));

    await t.test("the whole verdict: green on good outputs, red on one bad lane, one blind or missing control", () => {
        const { jobs, lost } = plan(), steps = D8_HOT + WARM, gc = "[1:0x1]        5 ms: Scavenge 1.0 (1.5)\n";
        must(lost.length === 0, id, lost.join("; "));
        const output = (lane, gcs, status = 0) => ({ status, signal: null, error: "", stderr: "",
            stdout: "MARK begin " + lane + "\n" + gc.repeat(gcs) + "MARK end " + lane + "\nCHECK " + lane + " steps=" +
                steps + " ok\n" });
        // Good outputs for all jobs but one: that of `control` in alloc-split is `bad`.
        const read = (control, bad, js = jobs, gone = []) => verdict(js, gone, js.map((j) =>
            (j.lane === "alloc-split" && j.control === control ? bad : output(j.lane, j.control === "" ? 0 : 2))));
        const good = read("", output("alloc-split", 0)), wanted = jobs.length - LANES.length;
        must(good.code === 0 && good.lines.at(-1) === "D8 ok" && good.lines.at(-2) === "D8 lanes clean " +
            LANES.length + "/" + LANES.length + ", controls caught " + wanted + "/" + wanted + " (" +
            (CONTROLS.length + 1) + " controls), d8 processes " + jobs.length, id, "good outputs are not green: " +
            good.lines.join("\n"));
        const fine = output("alloc-split", 0), short = jobs.slice(0, -1);
        const cases = [
            [read("", output("alloc-split", 1)), "D8 FAIL lane alloc-split: 1 GCs in the window, want 0"],
            [read("gc-alloc", output("alloc-split", 1)), "D8 FAIL control gc-alloc in alloc-split: 1 GCs, want >= 2: " +
                "the lane is blind on this exit"],
            [read("gc-alloc", output("alloc-split", 3, 1)), "D8 FAIL control gc-alloc in alloc-split: d8 exit 1"],
            [read("", fine, jobs, ["control x cannot be built"]), "D8 FAIL control x cannot be built"],
            [read("", fine, short), "D8 RED"], [read("", fine, []), "D8 RED"],
        ];
        for (const [r, want] of cases) must(r.code === 1 && r.lines.includes(want) && r.lines.at(-1) === "D8 RED", id,
            "not red with '" + want + "': " + r.lines.join("\n"));
    });

    await t.test("every broken output of a d8 process has its own complaint", () => {
        const B = "MARK begin x\n", E = "MARK end x\n", C = "CHECK x steps=500 ok\n", gc = "[1:0x1] 5 ms: ";
        const ok = { status: 0, signal: null, error: "", stdout: B + E + C, stderr: "" };
        const read = (change) => judge({ ...ok, ...change }, "x", 500);
        const clean = read({ stdout: gc + "Scavenge 1.0\n" + B + E + gc + "Scavenge 1.0\n" + C });
        must(clean.gcs === 0 && clean.problems.length === 0, id, "a good output has problems: " + clean.problems);
        const two = read({ stdout: B + gc + "Scavenge 1.0\n" + gc + "Mark-Compact 1.0\n" + E + C });
        must(two.gcs === 2 && two.problems.length === 0, id, "two collections are read as " + two.gcs);
        const cases = [
            [{ stdout: B + gc + "Something-New 1.0\n" + E + C }, /^unknown line in the window/],
            [{ stdout: B + C }, /^window never closed$/], [{ stdout: C }, /^window missing$/],
            [{ stdout: "" }, /^0 CHECK lines, want 1$/], [{ stdout: B + E }, /^0 CHECK lines, want 1$/],
            [{ stdout: B + E + C + C }, /^2 CHECK lines, want 1$/],
            [{ stdout: B + E + B + E + C }, /^unexpected 'MARK begin x' \(window doubled/],
            [{ stdout: E + B + C }, /^unexpected 'MARK end x'/],
            [{ stdout: "MARK begin y\nMARK end y\n" + C }, /^unexpected 'MARK begin y'/],
            [{ stdout: B + E + "CHECK x steps=500 the exit was taken on 1 of 500 steps\n" }, /^lane proof failed/],
            [{ stdout: B + E + "CHECK x steps=5 ok\n" }, /^lane proof failed/],
            [{ status: 3 }, /^d8 exit 3$/], [{ status: null, signal: "SIGKILL" }, /^d8 killed by SIGKILL$/],
            [{ status: null, error: "timeout after 1 ms" }, /^d8 did not run to its end: timeout/],
        ];
        for (const [change, want] of cases) {
            const { problems } = read(change);
            must(problems.some((p) => want.test(p)), id, "no complaint " + want + " about " + JSON.stringify(change) +
                ", only: " + problems.join("; "));
        }
    });
});
