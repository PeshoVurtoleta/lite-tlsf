// Rows D01 D03 D07 D11 O05 X03: the package as it is shipped. Each row has a check function that is run on the real
// file and on a broken copy, which it has to refuse with its own message, so the teeth ship with the row.
// TLSF_PKG, TLSF_DTS, TLSF_CI, TLSF_NIGHTLY (absolute paths) put another package.json, Tlsf.d.ts, ci.yml or
// nightly.yml in place of the real one.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { must } from "./lib/walk.mjs";
import { variantFile, within } from "./lib/make.mjs";
import { MODULE, SUBJECT, VERSION } from "./lib/subject.mjs";

const at = (rel) => fileURLToPath(new URL(rel, import.meta.url));
function pick(name, rel) {
    const v = process.env[name];
    if (v === undefined) return at(rel);
    if (!isAbsolute(v) || !statSync(v, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(name + " is not the absolute path of a file: '" + v + "'");
    }
    return v;
}
const PKG = pick("TLSF_PKG", "../package.json");
const DTS = pick("TLSF_DTS", "../Tlsf.d.ts");
const CI = pick("TLSF_CI", "../.github/workflows/ci.yml");
const NIGHTLY = pick("TLSF_NIGHTLY", "../.github/workflows/nightly.yml");
const read = (f) => readFileSync(f, "utf8");

/** The check has to refuse a broken copy, and with its own message. */
function refuses(id, what, fn, rx) {
    assert.throws(fn, (e) => e.name === "Found" && rx.test(e.message),
        id + ": " + what + " was not refused with " + rx);
}
/** One exact replacement, so that a broken copy is never the unbroken one. */
function once(id, text, from, to) {
    must(text.split(from).length === 2, id, "the self-test wants exactly one '" + from + "'");
    return text.replace(from, () => to);
}

// ---------- D01 ----------
function checkPackage(p) {
    const want = (ok, msg) => must(ok, "D01", msg);
    for (const f of ["dependencies", "optionalDependencies", "bundleDependencies", "bundledDependencies"]) {
        want(!Object.hasOwn(p, f), "package.json has a " + f + " field, wanted none");
    }
    want(p.type === "module", "type is " + JSON.stringify(p.type) + ", wanted \"module\"");
    want(p.sideEffects === false, "sideEffects is " + JSON.stringify(p.sideEffects) + ", wanted false");
    want(p.engines?.node === ">=22", "engines.node is " + JSON.stringify(p.engines?.node) + ", wanted \">=22\"");
    for (const f of ["Tlsf.js", "Tlsf.d.ts", "README.md", "llms.txt", "CHANGELOG.md", "LICENSE"]) {
        want(Array.isArray(p.files) && p.files.includes(f), "files[] lacks " + f);
    }
    want(p.files.length === 6, "files[] ships more than the six files: " + p.files.join(" "));
    for (const [name, v] of Object.entries(p.devDependencies ?? {})) {
        want(/^\d+\.\d+\.\d+$/.test(v), "devDependency " + name + " is " + v + ", wanted an exact version");
    }
}

test("D01 package.json: no dependencies, type module, sideEffects false, node >= 22, docs and typings shipped", () => {
    const real = JSON.parse(read(PKG));
    checkPackage(real);
    const broken = [["dependencies", { x: "1.0.0" }], ["type", "commonjs"], ["sideEffects", true],
        ["engines", { node: ">=20" }], ["files", real.files.filter((f) => f !== "llms.txt")],
        ["devDependencies", { typescript: "^7.0.2" }]];
    for (const [key, value] of broken) {
        refuses("D01", "a changed " + key, () => checkPackage({ ...real, [key]: value }), /^D01: /);
    }
});

// ---------- D03 ----------
/** A reader of exactly the forms that the typings use. Anything else is an error, never skipped. */
function readTypings(text) {
    const fail = (s) => must(false, "D03", "Tlsf.d.ts has a form this reader does not know: " + s.slice(0, 80));
    let rest = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, " ").trim();
    const out = { constants: new Map(), methods: [], readonly: [], classes: [] };
    const take = (rx) => {
        const m = rx.exec(rest);
        if (m !== null) rest = rest.slice(m[0].length).trim();
        return m;
    };
    while (rest !== "") {
        let m;
        if (take(/^export type \w+ = number;/)) continue;
        if ((m = take(/^export declare const (\w+): (-?\d+|"[^"\n]*");/))) {
            out.constants.set(m[1], JSON.parse(m[2]));
            continue;
        }
        if (!(m = take(/^export declare class (\w+) \{/))) fail(rest);
        out.classes.push(m[1]);
        while (!take(/^\}/)) {
            if (take(/^constructor\([^()]*\);/)) continue;
            if ((m = take(/^readonly (\w+): number;/))) out.readonly.push(m[1]);
            else if ((m = take(/^(\w+)\([^()]*\): (?:number|boolean|void);/))) out.methods.push(m[1]);
            else fail(rest);
        }
    }
    return out;
}

function checkSurface(text, mod) {
    const t = readTypings(text);
    const same = (got, want, what) => must(got.slice().sort().join() === want.slice().sort().join(), "D03",
        what + ": the module has [" + got.sort().join(" ") + "], the typings [" + want.sort().join(" ") + "]");
    same(Object.keys(mod), [...t.constants.keys(), ...t.classes], "exports");
    for (const [name, value] of t.constants) {
        must(Object.is(mod[name], value), "D03", name + " is " + String(mod[name]) + ", the typings say " + value);
    }
    must(t.classes.join() === "RangeAllocator", "D03", "the typings declare the classes " + t.classes.join());
    const own = Object.getOwnPropertyDescriptors(mod.RangeAllocator.prototype);
    const names = Object.keys(own).filter((k) => k !== "constructor" && !k.startsWith("_"));
    same(names.filter((k) => typeof own[k].value === "function"), t.methods, "methods");
    same(names.filter((k) => own[k].get !== undefined), t.readonly, "getters");
    for (const k of names) must(own[k].set === undefined, "D03", k + " has a setter");
}

test("D03 the typings and the module have the same exports, methods and constants with the same values", () => {
    const text = read(DTS);
    checkSurface(text, MODULE);
    refuses("D03", "a renamed method", () => checkSurface(once("D03", text, "    offsetOf(", "    offsetAt("), MODULE),
        /^D03: methods: /);
    refuses("D03", "a changed constant", () => checkSurface(once("D03", text, "NO_BLOCKS: -2;", "NO_BLOCKS: -3;"),
        MODULE), /^D03: NO_BLOCKS /);
    refuses("D03", "an unknown form", () => checkSurface(text + "\nexport default 1;", MODULE),
        /^D03: .*does not know/);
});

// ---------- D07 ----------
function checkVersion(version, pkg) {
    must(typeof version === "string" && version === pkg.version, "D07",
        "VERSION is " + String(version) + ", package.json says " + pkg.version);
}

test("D07 VERSION equals the version in package.json", () => {
    const pkg = JSON.parse(read(PKG));
    checkVersion(VERSION, pkg);
    refuses("D07", "another version", () => checkVersion(VERSION, { ...pkg, version: pkg.version + "-x" }), /^D07: /);
});

// ---------- D11 ----------
const NODE_22 = process.versions.node.split(".")[0] === "22";

function audit(file) {
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, [at("../scripts/import-audit.mjs"), file], { env, encoding: "utf8" });
    must(run.error === undefined && run.status !== null, "D11", "import-audit did not run: " + run.error);
    return { status: run.status, out: run.stdout + run.stderr };
}
function checkImport(file) {
    const r = audit(file);
    must(r.status === 0 && /\bCLEAN\b/.test(r.out), "D11",
        "import-audit ended with " + r.status + ", wanted 0 CLEAN: " + r.out.trim().slice(-600));
}
function checkScripts(pkg) {
    const s = pkg.scripts ?? {};
    must(s["import-audit"] === "node scripts/import-audit.mjs Tlsf.js", "D11", "script import-audit is " +
        s["import-audit"]);
    must(s.budget === "node scripts/budget.mjs", "D11", "script budget is " + s.budget);
    for (const name of ["import-audit", "budget"]) {
        must((s.verify ?? "").split(" && ").includes("npm run " + name), "D11", "verify does not run " + name);
    }
}

test("D11 importing the module has no side effect (import-audit; node 22 is skipped by name)", (t) => {
    const pkg = JSON.parse(read(PKG));
    checkScripts(pkg);
    refuses("D11", "a verify without the audit", () => checkScripts({ ...pkg,
        scripts: { ...pkg.scripts, verify: "npm test && npm run budget" } }), /^D11: verify/);
    if (NODE_22) {
        const r = audit(SUBJECT);
        must(r.status === 0 && /SKIP on node 22/.test(r.out), "D11", "on node 22 wanted the named skip, got " + r.out);
        t.skip("D11: import-audit knows node 24, 26 and 27 only; node 22 is skipped by name");
        return;
    }
    checkImport(SUBJECT);
    const dir = mkdtempSync(join(tmpdir(), "tlsf-d11-"));
    try {
        const copy = join(dir, "side.mjs");
        writeFileSync(copy, read(SUBJECT) + "\nglobalThis.tlsfSideEffect = 1;\n");
        refuses("D11", "a module that writes a global", () => checkImport(copy), /^D11: import-audit ended with 1/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

// ---------- O05 ----------
function budget(file) {
    const env = { ...process.env, TLSF_SUBJECT: file };
    delete env.NODE_OPTIONS;
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, [at("../scripts/budget.mjs")], { env, encoding: "utf8" });
    must(run.error === undefined && run.status !== null, "O05", "budget.mjs did not run: " + run.error);
    return { status: run.status, out: (run.stdout + run.stderr).replace(/^TLSF_SUBJECT: .*\n/m, "").trim() };
}
function checkBudget(file) {
    const r = budget(file);
    must(r.status === 0 && /none longer than recorded/.test(r.out), "O05", "the budget ended with " + r.status +
        ", wanted 0: " + r.out.split("\n")[0].slice(0, 600));
}

test("O05 no hot function is longer in bytecode than recorded (a node version without a record is NO VERDICT)", (t) => {
    const recorded = Object.keys(JSON.parse(read(at("../scripts/budget.json"))).nodes);
    // the job that has to give a verdict runs on an exact version, and that one is recorded
    const job = /^ {2}verify:\n([\s\S]*?)(?=^ {2}\S|(?![\s\S]))/m.exec(read(CI))?.[1] ?? "";
    must(/^ {8}run: npm run verify$/m.test(job) && !/^[ -]+(?:exclude|if|continue-on-error):/m.test(job) &&
        /^ +node-version: \$\{\{ matrix\.node \}\}$/m.test(job), "O05",
        "ci.yml has no job verify that runs npm run verify");
    const pins = [...job.matchAll(/^ {8}node: \['(\d+\.\d+\.\d+)'\]$/gm)].map((m) => "v" + m[1]);
    must(pins.length === 1 && recorded.includes(pins[0]), "O05", "ci.yml pins [" + pins.join(" ") +
        "] for npm run verify, recorded are " + recorded.join(" "));
    if (!recorded.includes(process.version)) {
        const r = budget(SUBJECT);
        must(r.status === 3 && /NO VERDICT/.test(r.out), "O05", "without a record wanted exit 3 and NO VERDICT, got " +
            r.status + ": " + r.out);
        t.skip("O05: NO VERDICT, no record for node " + process.version);
        return;
    }
    checkBudget(SUBJECT);
    for (const way of ["_carve", "_carveAligned"]) {
        const longer = variantFile([within(way, "const handle = ~tag[x];", "const handle = ~tag[x];\n" +
            "        if (handle <= 0) throwTorn(\"alloc\");")], "longer " + way);
        refuses("O05", "one more statement in " + way, () => checkBudget(longer),
            new RegExp("^O05: the budget ended with 1, .*longer than recorded: " + way + " \\d+, recorded \\d+$"));
    }
});

// ---------- X03 ----------
// What came after Node 22, as syntax or as a built-in. A list, not a parser: the run on node 22 itself is the proof.
const NEWER = [
    ["a using declaration", /\busing\s+[A-Za-z_$][\w$]*\s*=/],
    ["regexp modifiers", /\(\?(?:[ims]+(?:-[ims]*)?|-[ims]+):/],
    ["a duplicate named group", /\(\?<([A-Za-z_]\w*)>[^\n]*\|[^\n]*\(\?<\1>/],
    ["a decorator", /^\s*@[A-Za-z_]/m],
    ["a deferred or source-phase import", /\bimport\s+(?:defer|source)\s+[\w*{]/],
    ["a newer built-in", new RegExp("\\b(?:Float16Array|Promise\\.try|RegExp\\.escape|Math\\.sumPrecise|" +
        "Error\\.isError|Atomics\\.pause|Iterator\\.concat)\\b|\\.(?:toBase64|fromBase64|toHex|fromHex|getOrInsert|" +
        "getOrInsertComputed|getFloat16|setFloat16)\\(")],
];
function checkSyntax(source) {
    // comments and plain strings hold words, not syntax
    const code = source.replace(/\/\*[\s\S]*?\*\/|(?<![\\:])\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
        " ");
    for (const [what, rx] of NEWER) must(!rx.test(code), "X03", "the shipped source has " + what + " (after Node 22)");
}
function checkMatrix(yml) {
    const job = /^ {2}test:\n([\s\S]*?)(?=^ {2}\S|(?![\s\S]))/m.exec(yml);
    must(job !== null, "X03", "ci.yml has no job named test");
    const list = (key) => (new RegExp("^ {8}" + key + ": \\[([^\\]]*)\\]$", "m").exec(job[1])?.[1] ?? "")
        .split(",").map((s) => s.trim().replace(/'/g, "")).sort().join();
    must(list("node") === "22,24,26", "X03", "the test matrix has node [" + list("node") + "], wanted 22,24,26");
    must(list("os") === "macos-latest,ubuntu-latest", "X03", "the test matrix has os [" + list("os") + "]");
    must(/^ +run: npm test$/m.test(job[1]), "X03", "the test job does not run npm test");
    for (const line of ["runs-on: ${{ matrix.os }}", "node-version: ${{ matrix.node }}"]) {
        must(job[1].split("\n").some((l) => l.trim() === line), "X03",
            "the test job does not use its matrix: no " + line);
    }
    must(/^ {2}push:$/m.test(yml) && /^ {2}pull_request:$/m.test(yml), "X03",
        "ci.yml does not run on push and pull_request");
    must(!/^[ -]+(?:exclude|if|continue-on-error):/m.test(job[1]), "X03", "the test job leaves a cell or a step out");
}

/** npm test runs every test file; a shorter list would leave all jobs green. */
function checkTestScript(p) {
    must(p.scripts?.test === 'node --test "test/*.test.mjs"', "X03", "script test is " + p.scripts?.test);
}

/** The nightly run: a seed that reaches the fuzz through TLSF_SEED and is kept as an artifact. */
function checkNightly(yml) {
    const want = (rx, what) => {
        const m = rx.exec(yml);
        must(m !== null, "X03", "nightly.yml does not " + what);
        return m.index;
    };
    want(/^ {2}schedule:$/m, "run on a schedule");
    const set = want(/^ +echo "TLSF_SEED=\$seed" >> "\$GITHUB_ENV"$/m, "put TLSF_SEED into the environment");
    want(/^ +lane: \[fuzz, soak\]$/m, "have the lanes fuzz and soak");
    want(/seed="\$\(node -p 'require\("node:crypto"\)\.randomInt\(1, 2147483647\)'\)"/, "draw a fresh seed");
    const fuzz = want(/^ +- name: npm run fuzz\n +if: matrix\.lane == 'fuzz'\n +run: npm run fuzz$/m,
        "run the fuzz");
    must(fuzz > set, "X03", "nightly.yml runs the fuzz before it has a seed");
    want(/^ +printf 'TLSF_SEED=%s[\s\S]{0,300}?\| tee seed\/seed\.txt$/m, "write the seed into seed/seed.txt");
    const kept = want(/uses: actions\/upload-artifact@[0-9a-f]{40}[^\n]*\n(?: {8,}[^\n]*\n)*? +path: seed\/seed\.txt$/m,
        "save seed/seed.txt as an artifact");
    must(kept < fuzz, "X03", "nightly.yml saves the seed after the fuzz");
    must(!/^[ -]+(?:continue-on-error:|if: false)/m.test(yml), "X03", "nightly.yml leaves a step out");
}

test("X03 the CI matrix has node 22, 24, 26 on ubuntu and macos and the source needs no newer node (runs are hosted)",
    () => {
        const yml = read(CI), source = read(SUBJECT);
        checkMatrix(yml);
        checkSyntax(source);
        const pkg = JSON.parse(read(PKG));
        checkTestScript(pkg);
        refuses("X03", "a test script that runs one file", () => checkTestScript({ ...pkg,
            scripts: { ...pkg.scripts, test: "node --test test/oracle.test.mjs" } }), /^X03: script test is /);
        const nightly = read(NIGHTLY);
        checkNightly(nightly);
        refuses("X03", "a fuzz without the seed",
            () => checkNightly(once("X03", nightly, 'echo "TLSF_SEED=$seed" >> "$GITHUB_ENV"', "true")),
            /^X03: nightly\.yml does not put TLSF_SEED/);
        refuses("X03", "a seed that is not saved",
            () => checkNightly(once("X03", nightly, "path: seed/seed.txt", "path: out/")), /^X03: .*as an artifact/);
        refuses("X03", "a matrix without node 22",
            () => checkMatrix(once("X03", yml, "node: ['22', '24', '26']", "node: ['24', '26']")), /^X03: .*node \[/);
        for (const newer of ["{ using x = null; }", "const r = /(?i:a)/;", "const f = new Float16Array(1);"]) {
            refuses("X03", "newer syntax " + newer, () => checkSyntax(source + "\n" + newer + "\n"), /^X03: /);
        }
    });
