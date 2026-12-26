// The ONE file that names the build under test. Every test takes the class and its constants from here, but for
// boundary.test.mjs: it was written without the files of lib/ and reads TLSF_SUBJECT itself.
// TLSF_SUBJECT=<absolute path> puts another build in its place, TLSF_WALK=<absolute path> another structure check
// (mutants, child processes, revert checks). A value that is not an existing absolute path is an error, not a default.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SUBJECT_DEFAULT = "../../Tlsf.js";

const at = (rel) => fileURLToPath(new URL(rel, import.meta.url));
function pick(name, rel) {
    const v = process.env[name];
    if (v === undefined) return at(rel);
    if (!isAbsolute(v) || !statSync(v, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(name + " is not the absolute path of a file: '" + v + "'");
    }
    process.stderr.write(name + ": testing " + v + "\n"); // stderr: some children print results on stdout
    return v;
}

/** Absolute path of the build under test. */
export const SUBJECT = pick("TLSF_SUBJECT", SUBJECT_DEFAULT);
/** Absolute path of the control that a cut call can damage. The tests of cut calls must fail it. */
export const UNSAFE = at("./Unsafe.mjs");
/** Absolute path of the structure check in use. */
export const WALK = pick("TLSF_WALK", "./walk.mjs");

/** The whole module under test, for tests that look at its export list. */
export const MODULE = await import(pathToFileURL(SUBJECT).href);
// A name that the build does not export is undefined here; the row that needs it goes red, the others still run.
export const { RangeAllocator, NO_SPACE, NO_BLOCKS, MAX_LENGTH, VERSION } = MODULE;
if (typeof RangeAllocator !== "function") throw new Error("no class RangeAllocator in " + SUBJECT);

/** The structure check in use, see walk.mjs. Only the W rows take it from here: it is what TLSF_WALK replaces. */
export const { walk } = await import(pathToFileURL(WALK).href);
if (typeof walk !== "function") throw new Error("no function walk in " + WALK);
