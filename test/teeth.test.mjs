// Row M01: every check can fail. Each mutant of test/lib/mutants.mjs is written to a temporary file, the test of its
// row runs on it alone in a process of its own, and has to fail with the wanted message of that row. Anything else is
// red: a mutant that survives, a crash, another message, no test that ran, an edit without exactly one match.
// TLSF_TEETH=<part>[,<part>] runs only these parts, to split the work over several jobs; all parts together are needed.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { applyEdits } from "./lib/make.mjs";
import { PARTS } from "./lib/mutants.mjs";
import { SUBJECT, WALK } from "./lib/subject.mjs";
import { must } from "./lib/walk.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const at = (rel) => join(ROOT, rel);
// What a mutant can change, and the variable that puts the changed copy in its place.
const TARGETS = { build: [SUBJECT, "TLSF_SUBJECT"], walk: [WALK, "TLSF_WALK"], package: [at("package.json"),
    "TLSF_PKG"], ci: [at(".github/workflows/ci.yml"), "TLSF_CI"] };
const LANES = 4; // child processes at a time
const LIMIT_MS = 600000; // a child that hangs is ended then, and that is red

// Every row that has a test here. A row that comes or goes has to be entered.
const ROWS = ("A01 A02 A03 A04 A05 A06 A07 A08 A09 A10 A11 A12 A13 A14 A15 A17 A20 A21 A22 " +
    "C01 C02 C03 C04 C05 C07 C08 C09 C10 D01 D02 D03 D04 D05 D06 D07 D08 D09 D10 D11 E01 E02 E04 E05 E06 " +
    "F01 F02 F03 F04 F06 F07 G01 G02 G04 G05 G06 G07 G08 G09 " +
    "H01 H02 H03 H04 H05 H07 H08 H09 H11 H13 H14 H15 H16 H17 I01 I02 I04 I05 I06 M01 " +
    "N01 N02 N03 N04 N05 N06 N08 N09 N10 O01 O02 O03 O04 O05 S01 S03 " +
    "W00 W01 W02 W03 W04 W07 W08 W09 W10 W11 W13 W14 W15 W16 W17 W18 W19 W20 W21 W22 W23 W24 W25 W26 W27 W28 W29 W30 " +
    "X01 X03 Z01 Z03 Z05 Z06 Z07 Z08 Z09 Z10").split(" ");
// Rows without a mutant: they judge documents and typings, and carry their broken copies inside. [file, text of it].
const BUILT_IN = {
    D02: ["test/docs.test.mjs", 'refuses("D02", "an em dash in '],
    D04: ["test/docs.test.mjs", 'refuses("D04", "a renamed method"'],
    D05: ["test/docs.test.mjs", 'refuses("D05", "a row that does not exist"'],
    D06: ["test/docs.test.mjs", 'refuses("D06", bad'],
    D08: ["test/docs.test.mjs", 'refuses("D08", "a sentence without a driver"'],
    D09: ["test/types/check.mjs", "const CONTROLS = "],
    D10: ["test/docs.test.mjs", 'refuses("D10", S[i][0] + " taken out"'],
    M01: ["test/teeth.test.mjs", '["an entry without an edit", "SURVIVED"'],
};
// Rows that may skip themselves, with the words they say then: no d8 (with TLSF_REQUIRE_D8=1 the row is red instead),
// a node that import-audit does not know, a node without a record. Their mutants are skipped with them, by name.
const MAY_SKIP = { D11: /node 22 is skipped by name/, O05: /NO VERDICT/, Z07: /D8 SKIP/ };

const TMP = mkdtempSync(join(tmpdir(), "tlsf-teeth-"));
const running = new Set();
const kill = (p) => { try { process.kill(-p.pid, "SIGKILL"); } catch { p.kill("SIGKILL"); } }; // with its children
process.on("exit", () => { for (const p of running) kill(p); rmSync(TMP, { recursive: true, force: true }); });
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit(1));

// One JSON line per finished test. The text formats of node differ from version to version.
const REPORTER = join(TMP, "reporter.mjs");
writeFileSync(REPORTER, `export default async function* (source) {
    for await (const { type, data } of source) {
        if (type !== "test:pass" && type !== "test:fail") continue;
        const e = data.details?.error, c = e?.cause;
        yield JSON.stringify({ ok: type === "test:pass", name: data.name, nesting: data.nesting, skip: data.skip,
            wrapper: e?.failureType === "subtestsFailed",
            message: type === "test:pass" ? "" : String(c?.message ?? c ?? e?.message ?? e) }) + "\\n";
    }
}
`);

let free = LANES;
const queue = [];
/** Runs node with these arguments, at most LANES at a time. Returns { code, out, cut }. */
async function node(args, env) {
    if (free > 0) free--; else await new Promise((go) => queue.push(go));
    try {
        return await new Promise((done) => {
            const clean = { ...process.env, ...env };
            for (const k of ["NODE_OPTIONS", "NODE_TEST_CONTEXT", "NODE_V8_COVERAGE", "TLSF_TEETH"]) delete clean[k];
            for (const [, name] of Object.values(TARGETS)) if (env[name] === undefined) delete clean[name];
            const p = spawn(process.execPath, args, { cwd: ROOT, env: clean, detached: true,
                stdio: ["ignore", "pipe", "pipe"] });
            running.add(p);
            let out = "", cut = false;
            const add = (d) => { out += d; if (out.length > 4e6) out = out.slice(-2e6); };
            p.stdout.setEncoding("utf8").on("data", add);
            p.stderr.setEncoding("utf8").on("data", add);
            const timer = setTimeout(() => { cut = true; kill(p); }, LIMIT_MS);
            const end = (code) => { clearTimeout(timer); running.delete(p); done({ code, out, cut }); };
            p.on("error", (e) => { out += String(e); end("no start"); });
            p.on("close", (code, signal) => end(code ?? signal));
        });
    } finally {
        const next = queue.shift();
        if (next !== undefined) next(); else free++;
    }
}
const tail = (s) => s.trim().split("\n").filter((l) => l.trim() !== "" && !/^\s+at /.test(l)).slice(-4).join(" | ")
    .slice(0, 500);

const TEXTS = new Map(readdirSync(at("test")).filter((f) => f.endsWith(".test.mjs")).map((f) => ["test/" + f,
    readFileSync(at("test/" + f), "utf8")]));
/** The one test file with a title that starts with "<row> ". */
function fileOf(row) {
    const hit = [...TEXTS].filter(([, text]) => new RegExp("\\b(?:test|it)\\(\\s*[\"'`]" + row + " ").test(text));
    if (hit.length !== 1) throw new Error("row " + row + " is in " + hit.length + " test files");
    return hit[0][0];
}

let serial = 0;
/** { verdict: "pass" | "fail" | "skip" | "error", messages, note } of one row, or of the script that stands for it. */
async function judge(m, env) {
    const all = { ...m.env, ...env };
    if (m.cmd !== undefined) {
        const r = await node(m.cmd, all);
        if (r.cut || typeof r.code !== "number") return { verdict: "error", messages: [], note: "ended by " + r.code };
        return { verdict: r.code === 0 ? "pass" : "fail", messages: r.out.split("\n"), note: "exit " + r.code + ": " +
            tail(r.out) };
    }
    const file = fileOf(m.row), log = join(TMP, "events-" + ++serial);
    const r = await node([...(m.flags ?? []), "--test-name-pattern=^" + m.row + " ", "--test-reporter=" +
        pathToFileURL(REPORTER).href, "--test-reporter-destination=" + log, file], all);
    if (r.cut) return { verdict: "error", messages: [], note: "still running after " + LIMIT_MS / 1000 + " s" };
    const events = (existsSync(log) ? readFileSync(log, "utf8") : "").split("\n").filter(Boolean)
        .map((l) => JSON.parse(l));
    const seen = events.filter((e) => e.skip === undefined);
    const skipped = events.filter((e) => typeof e.skip === "string" && (e.nesting > 0 ||
        e.name.startsWith(m.row + " "))).map((e) => e.skip);
    const bad = seen.filter((e) => !e.ok), own = seen.filter((e) => e.nesting === 0 && e.name.startsWith(m.row + " "));
    if (bad.length === 0 && r.code === 0 && skipped.length > 0) return { verdict: "skip", messages: skipped,
        note: skipped.join("; ") };
    if (own.length === 0) return { verdict: "error", messages: [], note: "0 tests of the row ran in " + file +
        ", exit " + r.code + ": " + tail(r.out) };
    if (bad.length === 0) return r.code === 0 ? { verdict: "pass", messages: [], note: "" } : { verdict: "error",
        messages: [], note: "the row passed, but node ended with " + r.code + ": " + tail(r.out) };
    const real = bad.filter((e) => !e.wrapper);
    return { verdict: "fail", messages: real.map((e) => e.message), note: (real[0] ?? bad[0]).message.split("\n")[0] };
}

const unchanged = new Map();
/** The row on the files as they are, once for all its mutants. */
function before(m) {
    const key = JSON.stringify([m.row, m.cmd, m.flags, m.env]);
    if (!unchanged.has(key)) unchanged.set(key, judge(m, {}));
    return unchanged.get(key);
}

/**
 * What the row's own test makes of a mutant: { verdict, note }.
 * CAUGHT: it failed with the wanted message. SURVIVED: it passed. WRONG REASON: it failed otherwise, a crash included.
 * RED BEFORE: it fails without the edit too, so nothing is shown. SKIPPED: the row skips itself, and may.
 * ERROR: no verdict, see the note.
 */
async function verdictOn(m) {
    const error = (note) => ({ verdict: "ERROR", note });
    try {
        if (!/^[A-Z]\d\d$/.test(m.row) || typeof m.name !== "string" || !Array.isArray(m.edits) ||
            !(m.rx instanceof RegExp) || m.rx.global || m.rx.sticky || !Object.hasOwn(TARGETS, m.on ?? "build")) {
            return error("a bad entry");
        }
        const [source, variable] = TARGETS[m.on ?? "build"];
        const text = applyEdits(readFileSync(source, "utf8"), m.edits, m.name);
        const first = await before(m);
        if (first.verdict === "skip") return MAY_SKIP[m.row]?.test(first.note) ?
            { verdict: "SKIPPED", note: first.note } : error("the row skipped itself: " + first.note);
        if (first.verdict === "fail") return { verdict: "RED BEFORE", note: first.note };
        if (first.verdict !== "pass") return error("without the edit: " + first.note);
        const dir = join(TMP, "m" + ++serial);
        mkdirSync(dir);
        const file = join(dir, (m.row + "-" + m.name).replace(/[^\w-]+/g, "-") +
            (extname(source) === ".js" ? ".mjs" : extname(source)));
        writeFileSync(file, text);
        const r = await judge(m, { [variable]: file });
        if (r.verdict === "pass") return { verdict: "SURVIVED", note: m.edits.length === 0 ? "it has no edit" : "" };
        if (r.verdict !== "fail") return error(r.note);
        const hit = r.messages.find((t) => t.startsWith(m.row + ": ") && m.rx.test(t));
        return hit !== undefined ? { verdict: "CAUGHT", note: hit.split("\n")[0] } :
            { verdict: "WRONG REASON", note: r.note + "  -- wanted " + m.rx };
    } catch (e) {
        return error(e.message);
    }
}

/** The mutants are made from Tlsf.js. On another build they would show nothing about it. */
function ownBuild() {
    must(process.env.TLSF_SUBJECT === undefined, "M01", "TLSF_SUBJECT is set: the mutants are made from Tlsf.js, " +
        "so this file does not run on another build; unset it");
}

test("M01 the judge itself: only a fault that its row reports is caught", { concurrency: LANES }, async (t) => {
    ownBuild();
    const door = "isWhole(maxBlocks, 1, MAX_BLOCKS)", wider = [[door, "isWhole(maxBlocks, 0, MAX_BLOCKS)"]];
    const good = { row: "C02", name: "control", edits: wider, rx: /^C02: maxBlocks 0 / };
    const cases = [
        ["a mutant that is caught", "CAUGHT", {}, /^C02: maxBlocks 0 /],
        ["an entry without an edit", "SURVIVED", { edits: [] }, /no edit/],
        ["an edit that changes nothing", "SURVIVED", { edits: [[door, door + " "]] }, /^$/],
        ["another message than the wanted one", "WRONG REASON", { rx: /^C02: maxBlocks 7 / }, /wanted/],
        ["a crash", "WRONG REASON", { row: "W00", rx: /./, edits: [["    free(handle) { ",
            "    free(handle) { null.x; "]] }, /null/],
        ["a build that does not load", "ERROR", { edits: [[door, door + "("]], rx: /./ }, /^0 tests of the row ran/],
        ["an edit without a match", "ERROR", { edits: [["no such text", ""]] }, /0 matches/],
        ["an edit with two matches", "ERROR", { edits: [["this._sl = ", ""], ["Int32Array(nodes)", ""]] }, /matches/],
        ["a row that no test has", "ERROR", { row: "Q99" }, /in 0 test files/],
        ["a row that is red without the edit", "RED BEFORE", { row: "D05", env: { TLSF_DOCS: TMP } }, /missing/],
        // the default place of a d8 is below the home folder, and TMP holds none
        ["a mutant for a d8 where there is none", "SKIPPED", { row: "Z07", env: { HOME: TMP, TLSF_D8: undefined,
            TLSF_REQUIRE_D8: undefined } }, /^D8 SKIP /],
        ["the same where a d8 is required", "RED BEFORE", { row: "Z07", env: { HOME: TMP, TLSF_D8: undefined,
            TLSF_REQUIRE_D8: "1" } }, /TLSF_REQUIRE_D8/],
        ["a bad entry", "ERROR", { rx: "C02" }, /bad entry/],
    ];
    await Promise.all(cases.map(([what, want, change, note]) => t.test(what, async () => {
        const r = await verdictOn({ ...good, ...change });
        must(r.verdict === want && note.test(r.note), "M01", what + " is " + r.verdict + " (" + r.note + "), want " +
            want + " " + note);
    })));
});

test("M01 every row has a mutant, or stands in the table with its built-in control", () => {
    ownBuild();
    const titles = new Set([...TEXTS.values()].flatMap((text) => [...text.replace(/^\s*\/\/.*$/gm, "")
        .matchAll(/\b(?:test|it)\(\s*["'`]([A-Z]\d\d) /g)].map((m) => m[1])));
    const only = (a, b) => a.filter((x) => !b.includes(x)).join(" ");
    must(only([...titles], ROWS) === "" && only(ROWS, [...titles]) === "", "M01", "tests of rows that are not " +
        "listed: [" + only([...titles], ROWS) + "], listed rows without a test: [" + only(ROWS, [...titles]) + "]");
    const all = Object.entries(PARTS).flatMap(([part, list]) => list.map((m) => ({ part, ...m })));
    for (const [part, list] of Object.entries(PARTS)) must(list.length > 0, "M01", "part " + part + " is empty");
    const mutated = [...new Set(all.map((m) => m.row))], table = Object.keys(BUILT_IN);
    must(only(mutated, ROWS) === "", "M01", "mutants of unknown rows: " + only(mutated, ROWS));
    must(only(ROWS, [...mutated, ...table]) === "", "M01", "rows without a mutant or a control: " +
        only(ROWS, [...mutated, ...table]));
    must(only(table, ROWS) === "" && !table.some((r) => mutated.includes(r)), "M01", "the table names a row that " +
        "has a mutant or is unknown");
    for (const [row, [file, text]] of Object.entries(BUILT_IN)) {
        // a control that is commented out is not there
        const parts = readFileSync(at(file), "utf8").replace(/^\s*\/\/.*$/gm, "").split(text);
        must(parts.length === (file === "test/teeth.test.mjs" ? 3 : 2), "M01", "the control of " + row +
            " is not in " + file);
    }
    const names = all.map((m) => m.row + " " + m.name), twice = names.filter((n, i) => names.indexOf(n) !== i);
    must(twice.length === 0, "M01", "two mutants with one name: " + twice.join(", "));
    const empty = all.filter((m) => m.edits.length === 0).map((m) => m.row + " " + m.name);
    must(empty.length === 0, "M01", "mutants without an edit: " + empty.join(", "));
});

const asked = process.env.TLSF_TEETH?.split(",") ?? Object.keys(PARTS);
test("M01 every mutant fails its row's own test with that row's message", { concurrency: LANES }, async (t) => {
    ownBuild();
    for (const part of asked) must(Object.hasOwn(PARTS, part), "M01", "TLSF_TEETH names '" + part +
        "', which is none of " + Object.keys(PARTS).join(", "));
    const left = Object.keys(PARTS).filter((p) => !asked.includes(p));
    if (left.length > 0) t.diagnostic("NOT RUN here, TLSF_TEETH leaves them to other jobs: " + left.join(", "));
    const count = {};
    await Promise.all(asked.flatMap((part) => PARTS[part].map((m) => t.test(part + " " + m.row + " " + m.name,
        async (s) => {
            const r = await verdictOn(m);
            count[r.verdict] = (count[r.verdict] ?? 0) + 1;
            if (r.verdict === "SKIPPED") return s.skip(r.note);
            must(r.verdict === "CAUGHT", "M01", m.row + " " + m.name + " is " + r.verdict + ": " + r.note);
        }))));
    t.diagnostic(JSON.stringify(count));
    must((count.CAUGHT ?? 0) > 0, "M01", "no mutant was caught");
});
