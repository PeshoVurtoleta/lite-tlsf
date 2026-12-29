// Variants of the build under test: its own source with a few exact edits, written to a temporary file and imported.
// The engine has no option for tests; short lives and planted faults are made here instead.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SUBJECT } from "./subject.mjs";

const HANDLE_BITS_LINE = "const HANDLE_BITS = 30;";
let dir = null, count = 0;

/** Text with every edit [old, new] applied in turn. Each old text must occur exactly once, or it throws. */
export function applyEdits(source, edits, name) {
    for (const [from, to] of edits) {
        const k = from === "" ? 0 : source.split(from).length - 1;
        if (k !== 1) throw new Error("variant " + name + ": " + k + " matches, want 1, for: " + from.slice(0, 100));
        source = source.replace(from, () => to);
    }
    return source;
}

/** Absolute path of a new file: the source under test with the edits applied. Deleted when the process ends. */
export function variantFile(edits, name) {
    const text = applyEdits(readFileSync(SUBJECT, "utf8"), edits, name + " of " + SUBJECT);
    if (dir === null) {
        dir = mkdtempSync(join(tmpdir(), "lite-tlsf-"));
        process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
    }
    const file = join(dir, ++count + "-" + name.replace(/[^A-Za-z0-9_-]+/g, "-") + ".mjs");
    writeFileSync(file, text);
    return file;
}

/**
 * The edit [from, to] for the one place in this method: _carve and _carveAligned share many lines. Its old text is the
 * whole method. A place that is lost, or there twice, gives an old text that no build has, so it is red like any other.
 */
export function within(method, from, to) {
    const source = readFileSync(SUBJECT, "utf8"), a = source.indexOf("\n    " + method + "(");
    const text = a < 0 ? "" : source.slice(a, source.indexOf("\n    }\n", a)), k = text.split(from).length - 1;
    return k === 1 ? [text, text.replace(from, () => to)] : ["(" + k + " times in " + method + ") " + from, to];
}

/** The module of such a variant: const { RangeAllocator } = await variant([["old text", "new text"]], "name"). */
export async function variant(edits, name) {
    return import(pathToFileURL(variantFile(edits, name)).href);
}

/** Handles per node, 2^(bits - ib) - 1, for an instance of that limit. Throws if a node would have none. */
export function livesOf(bits, maxBlocks) {
    if (!Number.isInteger(bits) || bits < 1 || bits > 30) throw new Error("HANDLE_BITS " + bits + " is not 1 .. 30");
    if (!Number.isInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 524287) throw new Error("maxBlocks " + maxBlocks);
    const ib = 32 - Math.clz32(2 * maxBlocks + 1); // 2 L + 2 nodes, so the last index is 2 L + 1
    if (ib >= bits) throw new Error("HANDLE_BITS " + bits + " leaves no generation for maxBlocks " + maxBlocks +
        ": ib is " + ib);
    return 2 ** (bits - ib) - 1;
}

/** The edit that gives handles n bits, for instances up to maxBlocks: variant([handleBits(6, 2)], "short lives"). */
export function handleBits(n, maxBlocks) {
    livesOf(n, maxBlocks);
    return [HANDLE_BITS_LINE, "const HANDLE_BITS = " + n + ";"];
}
