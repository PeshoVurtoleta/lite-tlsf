// Row D09: right.ts compiles under strict; each wrong use of wrong.ts alone is exactly one error on its own line.
// The compiler is this package's own `typescript`, run as its `tsc` program. MIT (c) Zahary Shinikchiev
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "../..");
const FLAGS = ["--noEmit", "--strict", "--target", "es2022", "--module", "nodenext", "--moduleResolution", "nodenext",
    "--lib", "es2022", "--pretty", "false"];
const DIRECTIVE = "// @ts-expect-error";
const ERROR = /^(.+?)\((\d+),\d+\): error (TS\d+):/;

let failed = 0;
const say = (ok, text) => { console.log((ok ? "ok   " : "FAIL ") + text); if (!ok) failed++; };

function compiler() {
    const at = join(ROOT, "node_modules/typescript/package.json");
    if (!existsSync(at)) throw new Error("typescript is not installed in this package (no " + at + "); npm install");
    const pkg = JSON.parse(readFileSync(at, "utf8"));
    const bin = pkg.bin && pkg.bin.tsc;
    if (!bin || !existsSync(join(dirname(at), bin))) throw new Error("typescript " + pkg.version + " has no tsc");
    return { tsc: join(dirname(at), bin), version: pkg.version };
}

/** Compiles the files against a copy of the package with these typings. Returns the lines that report an error. */
function compile(tsc, dir, files, typings) {
    const pkg = join(dir, "node_modules/@zakkster/lite-tlsf");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }');
    writeFileSync(join(pkg, "package.json"), readFileSync(join(ROOT, "package.json")));
    writeFileSync(join(pkg, "Tlsf.d.ts"), typings);
    for (const [name, text] of files) writeFileSync(join(dir, name), text);
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    const args = [tsc, ...FLAGS, ...files.map((f) => f[0])];
    const run = spawnSync(process.execPath, args, { cwd: dir, env, encoding: "utf8" });
    if (run.error || run.status === null) throw new Error("tsc did not run: " + (run.error || run.signal));
    const errors = (run.stdout + run.stderr).split("\n").filter((l) => /error TS\d+/.test(l));
    if ((run.status === 0) !== (errors.length === 0)) {
        throw new Error("tsc status " + run.status + " does not fit its output: " + run.stdout + run.stderr);
    }
    return errors;
}

/** One file per wrong use: the lines above the first directive, then the use itself. */
function split(wrong) {
    const lines = wrong.split("\n");
    const first = lines.findIndex((l) => l.startsWith(DIRECTIVE));
    if (first < 0) throw new Error("wrong.ts has no wrong use");
    const head = lines.slice(0, first).filter((l) => l !== "");
    const uses = [];
    for (let i = first; i < lines.length; i += 2) {
        if (lines[i] === "" && i === lines.length - 1) break;
        const use = lines[i + 1];
        if (!lines[i].startsWith(DIRECTIVE) || !use || use.startsWith("//")) {
            throw new Error("wrong.ts line " + (i + 1) + ": wanted a directive and one line under it");
        }
        uses.push({ use, file: "use" + uses.length + ".ts", line: head.length + 1, text: head.concat(use).join("\n") });
    }
    return { head: head.join("\n"), uses };
}

/** Every way in which the errors are not exactly one per wrong use, on the line of that use. */
function judge(uses, errors) {
    const by = new Map(uses.map((u) => [u.file, []])), problems = [];
    for (const e of errors) {
        const m = ERROR.exec(e);
        if (m && by.has(m[1])) by.get(m[1]).push({ line: Number(m[2]), e });
        else problems.push({ use: null, what: "an error outside the wrong uses: " + e });
    }
    for (const u of uses) {
        const got = by.get(u.file);
        if (got.length === 0) problems.push({ use: u.use, what: "compiles: " + u.use });
        else if (got.length > 1 || got[0].line !== u.line) {
            const seen = got.map((g) => g.e).join(" ; ");
            problems.push({ use: u.use, what: "not one error on its line: " + u.use + " -> " + seen });
        }
    }
    return problems;
}

const once = (text, from, to) => {
    if (text.split(from).length !== 2) throw new Error("the typings do not hold exactly one `" + from + "`");
    return text.replace(from, to);
};

// Loosened typings. Each must be reported, and for the one wrong use that it lets through.
const CONTROLS = [
    ["one readonly dropped", "readonly freeUnits", "freeUnits", "r.freeUnits = 0;"],
    ["one parameter any", "alloc(size: number)", "alloc(size: any)", 'r.alloc("10");'],
    ["a resize added", "reset(): void;\n", "reset(): void;\n    resize(handle: number, size: number): void;\n",
        "r.resize(h, 20);"],
];

let TMP = null, wrongs = 0, alone = 0, caught = 0;
try {
    const { tsc, version } = compiler();
    console.log("typescript " + version);
    const read = (f) => readFileSync(join(ROOT, f), "utf8");
    const typings = read("Tlsf.d.ts"), right = read("test/types/right.ts"), wrong = read("test/types/wrong.ts");
    const { head, uses } = split(wrong);
    wrongs = uses.length;
    TMP = mkdtempSync(join(tmpdir(), "tlsf-types-"));
    let n = 0;
    const build = (files, dts) => compile(tsc, join(TMP, "c" + n++), files, dts);
    const files = uses.map((u) => [u.file, u.text]);

    const a = build([["right.ts", right]], typings);
    say(a.length === 0, "right.ts compiles under strict" + (a.length ? "\n" + a.join("\n") : ""));
    const b = build([["head.ts", head]], typings);
    say(b.length === 0, "the lines above the wrong uses compile alone" + (b.length ? "\n" + b.join("\n") : ""));
    const problems = judge(uses, build(files, typings));
    for (const p of problems) say(false, p.what);
    alone = uses.length - problems.filter((p) => p.use !== null).length;
    say(problems.length === 0, alone + " of " + uses.length + " wrong uses fail alone, each on its own line");
    const c = build([["wrong.ts", wrong]], typings);
    say(c.length === 0, "wrong.ts as written: no directive is unused" + (c.length ? "\n" + c.join("\n") : ""));

    for (const [name, from, to, use] of CONTROLS) {
        const got = judge(uses, build(files, once(typings, from, to)));
        const ok = got.length === 1 && got[0].use === use;
        if (ok) caught++;
        say(ok, "control, " + name + ": " + (ok ? "reported, " + got[0].what
            : "wanted only `" + use + "` to compile, got " + (got.map((g) => g.what).join(" | ") || "nothing")));
    }
} catch (e) {
    say(false, e.message);
} finally {
    if (TMP) rmSync(TMP, { recursive: true, force: true });
}
const pass = failed === 0 && wrongs > 0 && alone === wrongs && caught === CONTROLS.length;
console.log("TYPES " + (pass ? "PASS" : "FAIL") + ": " + alone + " of " + wrongs + " wrong uses alone, "
    + caught + " of " + CONTROLS.length + " controls reported, " + failed + " failures");
process.exitCode = pass ? 0 : 1;
