// Rows D02 D04 D05 D06 D08 D10: the documents. TLSF_DOCS (absolute path of a folder) holds README.md and llms.txt;
// without it they are read from the package root, and CHANGELOG.md has to be there too. A missing file is red.
// Each row runs its check on a broken copy as well, which has to be refused with its own message.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync,
    writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { must } from "./lib/walk.mjs";
import { SUBJECT } from "./lib/subject.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DOCS = docsFolder();
function docsFolder() {
    const v = process.env.TLSF_DOCS;
    if (v === undefined) return ROOT;
    if (!isAbsolute(v) || !statSync(v, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error("TLSF_DOCS is not the absolute path of a folder: '" + v + "'");
    }
    return v;
}
// TLSF_TESTS (absolute path of a folder) is a copy of test/ whose titles D05 reads instead.
const TESTS = process.env.TLSF_TESTS ?? join(ROOT, "test");
if (!isAbsolute(TESTS) || !statSync(TESTS, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("TLSF_TESTS is not the absolute path of a folder: '" + TESTS + "'");
}
function doc(id, name, folder = DOCS) {
    const file = join(folder, name);
    must(existsSync(file), id, name + " is missing in " + folder);
    return readFileSync(file, "utf8");
}
function refuses(id, what, fn, rx) {
    assert.throws(fn, (e) => e.name === "Found" && rx.test(e.message),
        id + ": " + what + " was not refused with " + rx);
}

/** The prose of a document: no comments, code blocks, table of contents, link targets or marks; one space each. */
function prose(text) {
    return text.replace(/<!--[\s\S]*?-->/g, " ").replace(/^```[\s\S]*?^```/gm, " ")
        .replace(/^\s*- \[[^\]]*\]\(#[^)]*\)\s*$/gm, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/^\s*>\s?/gm, "").replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim();
}

/** The sentences of a document; a table row and a list item never run into their neighbour. */
function sentences(text) {
    return text.replace(/<!--[\s\S]*?-->/g, " ").replace(/^```[\s\S]*?^```/gm, "\n\n")
        .split(/\n\s*\n|\n(?=\s*(?:[-*|#]|\d+\. ))/).flatMap((b) => prose(b).split(/(?<=[.!?])\s+/))
        .filter((s) => s !== "");
}

// ---------- the sentences the README has to say ----------
// [id, rows or "-", why no row can hold it, pattern or list of patterns (all needed), one wording of the sentence]
const OUT = "advice or a limit of scope, no test can hold it";
const S = [
    ["DS-01", "S03 T04", "", /tables (live|are|sit|stay) outside your memory[^.]{0,40}never (reads or writes|touches)/,
        "Its tables live outside your memory, which it never reads or writes."],
    ["DS-02", "D04", "", /region of a WebAssembly memory/, "A region of a WebAssembly memory."],
    ["DS-03", "D04 T04", "", /many meshes in one WebGL ?2 buffer/, "Many meshes in one WebGL2 buffer."],
    ["DS-04", "-", OUT, /use new Float32Array\(n\)[^.]{0,20}simpler/, "Use new Float32Array(n): it is simpler."],
    ["DS-05", "-", OUT, /region that the module leaves alone/,
        "Give the allocator a region that the module leaves alone."],
    ["DS-06", "-", "a fact about other projects, no test can hold it", /no package of this suite uses it/,
        "No package of this suite uses it today."],
    ["DS-07", "H01", "", /handle is an opaque whole number above 0/, "A handle is an opaque whole number above 0."],
    ["DS-08", "H02 H05 H08 H11", "", /freed handle is refused for ever/, "A freed handle is refused for ever."],
    ["DS-09", "C08", "", /no option (turns|switches) (this|it) off/, "No option turns this off."],
    ["DS-10", "H05", "", /one entry lasts 16,383 frees[^.]{0,120}1,023[^.]{0,40}524,287/,
        "One entry lasts 16,383 frees when maxBlocks is 32,767, and 1,023 when it is 524,287."],
    ["DS-11", "N06", "", /maxBlocks falls by one with the first worn-out entry[^.]{0,30}every second one\. (?!F)/,
        "maxBlocks falls by one with the first worn-out entry, then with every second one. Then it goes on."],
    ["DS-12", "H13", "", /billion frees[^.]{0,200}-2[\s\S]{0,200}(?<!not )only a new instance/,
        "After at most about a billion frees the instance is worn out and answers -2. " +
            "reset() does not help, only a new instance."],
    ["DS-13", "N06", "", /same block gets its first -2 after the life of one entry/,
        "An instance kept full that replaces the same block gets its first -2 after the life of one entry."],
    ["DS-14", "N02 N03", "", /NO_BLOCKS \(-2\)[^.]{0,40}maxBlocks blocks are live/,
        "NO_BLOCKS (-2): maxBlocks blocks are live."],
    ["DS-15", "N03", "", /never rises[^.]{0,20}choose it for the largest length/,
        "It never rises, so choose it for the largest length that you expect."],
    ["DS-16", "N01 N04", "", /2 x maxBlocks \+ 2 (table )?entries[^.]{0,120}no other method can run out/,
        "The constructor makes 2 x maxBlocks + 2 table entries, and no other method can run out of them."],
    ["DS-17", "G01", "", /(extends the range|grow[^.]{0,40})\. ?nothing moves/, "Extends the range. Nothing moves."],
    ["DS-18", "-", OUT, /never calls it by itself/, "The class never calls it by itself."],
    ["DS-19", "G02", "", /grow cannot be undone/, "grow cannot be undone."],
    ["DS-20", "-", OUT, /make the larger buffer first/, "Make the larger buffer first, then call grow."],
    ["DS-21", "-", OUT, /copy the old contents[^.]{0,40}replace every reference/,
        "Then copy the old contents and replace every reference to the old buffer."],
    ["DS-22", "-", OUT, /through offsetOf\(handle\)[^.]{0,60}do not store it/,
        "Read the place through offsetOf(handle) when you need it, and do not store it."],
    ["DS-23", "-", OUT, /later version may move blocks when you call it/,
        "A later version may move blocks when you call it to do so."],
    ["DS-24", "A10", "", /NO_SPACE \(-1\)[^.]{0,30}alloc[^.]{0,30}no free range holds size units/,
        "NO_SPACE (-1) from alloc: no free range holds size units."],
    ["DS-25", "A05", "",
        /NO_SPACE \(-1\)[^.]{0,40}allocAligned[^.]{0,40}1\/32 or more larger than size \+ align - 1/,
        "NO_SPACE (-1) from allocAligned: no free range is 1/32 or more larger than size + align - 1."],
    ["DS-26", "A17", "",
        /after a block is freed, alloc with that block's size does not return -1 if it is the next call/,
        "After a block is freed, alloc with that block's size does not return -1 if it is the next call."],
    ["DS-27", "G05", "",
        /same holds after grow when the free range at the end (can hold|is large enough for) the request/,
        "The same holds after grow when the free range at the end can hold the request."],
    ["DS-28", "A17", "", /it can still return -2/, "It can still return -2."],
    ["DS-29", "-", OUT, /allocAligned makes no such promise/, "allocAligned makes no such promise."],
    ["DS-30", "G09", "", /growing by size \+ align - 1 always (does|helps)/,
        "Growing by size + align - 1 always does."],
    ["DS-31", "-", "which of two refusals comes is unspecified, so no test can fix it",
        /-1 or -2[^.]{0,10}\. which one is unspecified/, "Then the answer is -1 or -2. Which one is unspecified."],
    ["DS-32", "A02", "", /block has exactly the size that you asked for/,
        "A block has exactly the size that you asked for."],
    ["DS-33", "-", OUT, /sizes within 3% of each other, round them up/,
        "If you have many sizes within 3% of each other, round them up yourself."],
    ["DS-34", "A07", "", /any whole alignment, not only powers of two/,
        "Any whole alignment, not only powers of two."],
    ["DS-35", "D04", "", /there is no resize\. allocate, copy, free/, "There is no resize. Allocate, copy, free."],
    ["DS-36", "D04", "", /keep one block spare, and room for both sizes/,
        "So keep one block spare, and room for both sizes."],
    ["DS-37", "S03", "", /they cannot be written\. calls and refusals are not counted/,
        "They cannot be written. Calls and refusals are not counted."],
    ["DS-38", "D03", "", /named exports only, no default export/, "Named exports only, no default export."],
    ["DS-39", "I04", "", /call that throws has changed nothing/, "A call that throws has changed nothing."],
    ["DS-40", "I01 I02", "", /stops, at the stack limit or at a timeout, never leaves the instance half changed/,
        "A call that the engine stops, at the stack limit or at a timeout, never leaves the instance half changed."],
    ["DS-41", "I05", "", [
        /(other method then throws|from every method) until reset\(\) has run to its end(, and|;) isLive answers false/,
        /six numbers can be read but mean nothing until then/],
        "Every other method then throws until reset() has run to its end, and isLive answers false; " +
        "the six numbers can be read but mean nothing until then."],
    ["DS-42", "D03", "", /RangeAllocator\(length, maxBlocks\)/, "One class, RangeAllocator(length, maxBlocks)."],
    ["DS-43", "-", OUT, /it does not move blocks/, "It does not move blocks."],
    ["DS-44", "-", OUT, /block table does not grow, and the range does not shrink/,
        "The block table does not grow, and the range does not shrink."],
    ["DS-45", "-", OUT, /one instance belongs to one thread/, "One instance belongs to one thread."],
    ["DS-46", "-", OUT, /cannot be saved and loaded/, "Its state cannot be saved and loaded."],
    ["DS-47", "-", OUT, /does not copy, upload or clear anything/, "It does not copy, upload or clear anything."],
    ["DS-48", "-", OUT, /gives you no small number per block/, "It gives you no small number per block."],
    ["DS-49", "-", OUT, /no code for any engine or framework/, "It contains no code for any engine or framework."],
    ["DS-50", "-", OUT, /resize and a growing table can come later without breaking you/,
        "Moving blocks, resize and a growing table can come later without breaking you."],
    ["DS-51", "H09 H14", "", /throw a RangeError on a handle that is not live\. isLive answers false/,
        "They throw a RangeError on a handle that is not live. isLive answers false."],
    ["DS-52", "-", "the reason for a choice, no test can hold it", /NaN offset would turn into 0/,
        "A NaN offset would turn into 0 in a GPU call and overwrite the first block."],
    ["DS-53", "C04", "", /MAX_LENGTH[^.]{0,30}2\^30 - 1 units/, "MAX_LENGTH is 2^30 - 1 units."],
    ["DS-54", "C02", "", /maxBlocks[^.]{0,80}\b1 to 524,?287\b/, "maxBlocks is 1 to 524287."],
    ["DS-55", "-", OUT, /new block holds whatever was there before/, "A new block holds whatever was there before."],
    ["DS-56", "-", OUT, /two instances over the same memory do not notice each other/,
        "Two instances over the same memory do not notice each other."],
    ["DS-57", "-", OUT, /handle belongs to one instance, and another instance may accept it/,
        "A handle belongs to one instance, and another instance may accept it."],
    ["DS-58", "-", OUT, /built anew, for example after a lost GPU context/,
        "This includes an instance that you built anew, for example after a lost GPU context."],
    ["DS-59", "-", OUT, /enough free units in total are no promise that a block fits/,
        "Enough free units in total are no promise that a block fits."],
    ["DS-60", "-", OUT, /first change, then record the draws, then submit/,
        "First change, then record the draws, then submit."],
    ["DS-61", "T04", "", /attribute pointers are set at draw time/, "The attribute pointers are set at draw time."],
    ["DS-62", "-", OUT, /which free range alloc picks is unspecified/,
        "Which free range alloc picks is unspecified."],
    ["DS-63", "A15", "", /first search fails, alloc reads the free ranges of one size class/,
        "If the first search fails, alloc reads the free ranges of one size class."],
    ["DS-64", "-", OUT, /two bad arguments it is unspecified which one is named/,
        "With two bad arguments it is unspecified which one is named."],
    ["DS-65", "D06", "",
        /zero heap allocation per call once optimized; unoptimized calls can create short-lived heap numbers/,
        "Zero heap allocation per call once optimized; unoptimized calls can create short-lived heap numbers."],
    ["DS-66", "D01", "", /node(\.js)? 22 or newer/, "Node 22 or newer."],
    ["DS-67", "X01", "", /every state that valid calls can reach on every range of up to 7 units/,
        "npm test visits every state that valid calls can reach on every range of up to 7 units."],
    ["DS-68", "X01", "", /one instance on one thread, without worn-out entries and with no engine error/,
        "This holds for one instance on one thread, without worn-out entries and with no engine error in a call."],
    ["DS-69", "-", OUT, /do not free a range that a module or a thread is still reading/,
        "Do not free a range that a module or a thread is still reading."],
    ["DS-70", "-", OUT, /alloc\(data\.byteLength\) reserves one vertex for every byte/,
        "alloc(data.byteLength) reserves one vertex for every byte."],
    ["DS-71", "N06", "", /wears an entry out, the next alloc can answer -2 although a block was just freed/,
        "If free wears an entry out, the next alloc can answer -2 although a block was just freed."],
    ["DS-72", "A10 A05", "", /allocAligned\(size, 1\) can answer -1 where alloc\(size\) succeeds/,
        "Without an alignment use alloc: allocAligned(size, 1) can answer -1 where alloc(size) succeeds."],
    ["DS-73", "S03", "", /writing one[^.]{0,30}throws a TypeError in strict code and does nothing in sloppy code/,
        "Writing one throws a TypeError in strict code and does nothing in sloppy code."],
];
// Rows that no file in test/ holds, and why.
const ELSEWHERE = { T04: "checked by hand on a page in a browser" };

// A match counts only if it denies no more than the sentence's own wording, and nothing before it in its sentence does.
const DENIAL = /\b(?:not|never|nobody|false that|untrue|wrong|fewer|less than|too)\b/gi;
const denials = (t) => (t.match(DENIAL) ?? []).join().toLowerCase();
const patterns = (p) => [p].flat().map((r) => new RegExp(r.source, "i"));
function says([, , , p, own], text) {
    return [p].flat().every((r) => {
        const ms = [...text.matchAll(new RegExp(r.source, "gi"))];
        const want = denials(new RegExp(r.source, "i").exec(own)[0]);
        return ms.length > 0 && ms.every((m) => denials(m[0]) === want &&
            denials(text.slice(0, m.index).split(/[.:!?|]\s/).at(-1)) === "");
    });
}
const USERS = /\blite-gl\b|\blite-charts-gl\b/i;

function checkSentences(readme, llms) {
    const text = prose(readme);
    const missing = S.filter((s) => !says(s, text)).map((s) => s[0]);
    must(missing.length === 0, "D10", "README.md lacks " + missing.join(", "));
    for (const [name, t] of [["README.md", readme], ["llms.txt", llms]]) {
        const user = USERS.exec(t);
        must(user === null, "D10", name + " names " + user?.[0]);
    }
}

test("D10 the README says every demanded sentence, and no document names lite-gl or lite-charts-gl", () => {
    checkSentences(doc("D10", "README.md"), doc("D10", "llms.txt"));
});

test("D10 each sentence pattern fails when its own sentence is taken out", () => {
    const all = S.map((s) => s[4]);
    checkSentences(all.join("\n\n"), "");
    for (let i = 0; i < S.length; i++) {
        const without = all.filter((_, k) => k !== i).join("\n\n");
        refuses("D10", S[i][0] + " taken out", () => checkSentences(without, ""),
            new RegExp("^D10: README.md lacks .*" + S[i][0]));
        const at = all[i].search(patterns(S[i][3])[0]);
        const denied = all[i].slice(0, at) + "it is not true that " + all[i].slice(at);
        refuses("D10", S[i][0] + " denied", () => checkSentences(without + "\n\n" + denied, ""),
            new RegExp("^D10: README.md lacks .*" + S[i][0]));
    }
    for (const name of ["lite-gl", "lite-charts-gl"]) {
        refuses("D10", "a README with " + name, () => checkSentences(all.join("\n\n") + "\nSee " + name + ".", ""),
            /^D10: README.md names /);
        refuses("D10", "an llms.txt with " + name, () => checkSentences(all.join("\n\n"), name),
            /^D10: llms.txt names /);
    }
    assert.equal(S.length, 73, "D10: the list has " + S.length + " sentences, wanted 73");
    S.forEach((s, i) => assert.equal(s[0], "DS-" + String(i + 1).padStart(2, "0"), "D10: the ids have a gap"));
});

// ---------- D05 ----------
/** The row ids in the titles of a test file; a title that is commented out does not count. */
const idsIn = (text) => [...text.replace(/^\s*\/\/.*$/gm, "").matchAll(/\b(?:test|it)\(\s*["'`]([A-Z]\d\d) /g)]
    .map((m) => m[1]);
function testIds() {
    return new Set(readdirSync(TESTS).filter((n) => n.endsWith(".test.mjs"))
        .flatMap((f) => idsIn(readFileSync(join(TESTS, f), "utf8"))));
}
function checkRows(table, ids) {
    must(ids.size > 0, "D05", "no test title with a row id in test/");
    const bad = [];
    for (const [id, rows, why] of table) {
        if (rows === "-") {
            if (why === "") bad.push(id + " has no row and no reason");
            continue;
        }
        if (rows === "") bad.push(id + " names no row");
        for (const r of rows.split(" ").filter(Boolean)) {
            if (!ids.has(r) && !Object.hasOwn(ELSEWHERE, r)) bad.push(id + " names " + r + ", which no test has");
        }
    }
    must(bad.length === 0, "D05", bad.join("; "));
}

test("D05 every promise of the README and llms.txt names its row, and every named row exists", () => {
    doc("D05", "README.md");
    doc("D05", "llms.txt");
    const ids = testIds();
    checkRows(S, ids);
    refuses("D05", "a sentence without a row", () => checkRows([["DS-00", "", ""]], ids), /^D05: DS-00 names no row/);
    refuses("D05", "a sentence without a reason", () => checkRows([["DS-00", "-", ""]], ids), /^D05: .*no reason/);
    const title = (id) => "test(" + JSON.stringify(id + " title") + ", f);\n"; // in one piece it would count itself
    refuses("D05", "a row whose test is commented out", () => checkRows([["DS-00", "Q01 Q02", ""]],
        new Set(idsIn(title("Q01") + "// " + title("Q02")))), /^D05: DS-00 names Q02, which no test has$/);
    refuses("D05", "a row that does not exist", () => checkRows([["DS-00", "Q99", ""]], ids), /^D05: DS-00 names Q99/);
});

// ---------- D06 ----------
const ALLOCATION =
    /zero heap allocation per call once optimized; unoptimized calls can create short-lived heap numbers/i;
const TOO_STRONG = new RegExp("never allocates?|allocation[- ]free|allocates? (?:nothing|no )|not allocate|" +
    "zero[- ]allocations?|without allocat|\\bno allocations?\\b|no (?:call|method) allocates (?!one later)", "i");
const CONSTANT = new RegExp("\\bO\\(1\\)|\\bconstant[- ]time\\b|(?<!at the )\\bsame time\\b|" +
    "independent of the number of (?:live )?blocks", "i");
// a sentence that hands the claim before it on to something else
const HANDED_ON = /^[\s*>#|/-]*(?:and )?(?:so (?:is|does|are|do)\b|the same (?:holds|goes|applies|is true)\b)/i;
/** Sentences, and the lines of the code blocks: a comment there is read as well. */
const claims = (text) => [...sentences(text), ...fences(text).flatMap(([, code]) => code.split("\n"))];
/** What else ships and can claim something: the changelog, the comments of the source, the line that npm shows. */
function alsoShipped(id) {
    const source = readFileSync(SUBJECT, "utf8").match(/\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n *\/\/[^\n]*)*/g) ?? [];
    const out = [["Tlsf.js", source.join("\n\n").replace(/^ *(?:\/\*\*?|\*\/|\*|\/\/) ?/gm, "")],
        ["package.json", JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).description]];
    if (DOCS === ROOT || existsSync(join(DOCS, "CHANGELOG.md"))) out.push(["CHANGELOG.md", doc(id, "CHANGELOG.md")]);
    return out;
}
function checkClaims(name, text) {
    if (/^(README|llms)/.test(name)) {
        must(ALLOCATION.test(prose(text)), "D06", name + " lacks the allocation sentence");
    }
    let before = "";
    for (const s of claims(text)) {
        must(!(HANDED_ON.test(s) && CONSTANT.test(before)), "D06", name + " hands O(1) on to something else: " + s);
        before = s;
        must(!TOO_STRONG.test(s), "D06", name + " says more than the allocation sentence: " + s);
        if (!CONSTANT.test(s)) continue;
        must(/counted, not timed/i.test(s), "D06", name + " says O(1) without 'counted, not timed': " + s);
        must(!/refus|\brefuse|NO_SPACE|NO_BLOCKS|allocAligned|\bwalk|second (search|look)|(^|\s)-[12]\b/i.test(s),
            "D06", name + " says O(1) of a refusal, a walk or allocAligned: " + s);
        must(/\b(?:alloc|free|offsetOf|sizeOf|isLive|grow)\b/.test(s) &&
            !/\b(?:every|each|all|any|also|even)\b/i.test(s),
            "D06", name + " says O(1) of more than the methods that it names: " + s);
        must(!/\balloc\b/.test(s) || /first search (?:finds (?!no)|succeeds)/i.test(s), "D06",
            name + " says O(1) of every alloc, the walk included: " + s);
    }
}

test("D06 the allocation sentence is the ruled one, and O(1) is claimed only as ruled", () => {
    const texts = [["README.md", doc("D06", "README.md")], ["llms.txt", doc("D06", "llms.txt")],
        ["Tlsf.d.ts", doc("D06", "Tlsf.d.ts", ROOT)], ...alsoShipped("D06")];
    for (const [name, text] of texts) {
        checkClaims(name, text);
        for (const bad of ["It never allocates.", "`allocAligned` is O(1), counted, not timed.", "`free` is O(1).",
            "`alloc` is O(1), counted, not timed.", "Every method is O(1), counted, not timed.",
            "```js\nfree(a); // O(1)\n```", "A refusal is O(1), counted, not timed.",
            "`free` is O(1), counted, not timed. So is `allocAligned`.",
            "`allocAligned` takes the same time for every range."]) {
            refuses("D06", bad, () => checkClaims(name, text + "\n\n" + bad + "\n"), /^D06: /);
        }
    }
});

// ---------- D08 ----------
function checkInlining(name, text) {
    for (const s of claims(text)) {
        if (!/inlin/i.test(s)) continue;
        const driver = /[\w./-]+\.mjs\b/.exec(s);
        must(driver !== null && existsSync(join(ROOT, driver[0])), "D08",
            name + " speaks of inlining without a driver that exists: " + s);
    }
}

test("D08 no sentence on inlining without the name of its driver", () => {
    const texts = [["README.md", doc("D08", "README.md")], ["llms.txt", doc("D08", "llms.txt")],
        ["Tlsf.d.ts", doc("D08", "Tlsf.d.ts", ROOT)], ...alsoShipped("D08")];
    for (const [name, text] of texts) {
        checkInlining(name, text);
        refuses("D08", "a sentence without a driver",
            () => checkInlining(name, text + "\n\nV8 inlines `free` into the loop.\n"), /^D08: /);
    }
});

// ---------- D02 ----------
function checkBytes(name, text) {
    const at = [...text].findIndex((c) => !/^[\x20-\x7e\t\n\u00d7\u00b5]$/.test(c));
    must(at < 0, "D02", name + " has the character U+" + (at < 0 ? "" :
        [...text][at].codePointAt(0).toString(16).padStart(4, "0")) + " at position " + at);
    const tag = new RegExp("<\\/?(antml|function_calls|function_results|invoke|parameter|content|file_path|" +
        "old_string|new_string)\\b|antml:").exec(text);
    must(tag === null, "D02", name + " has a stray tool tag " + tag?.[0]);
}
/** The files of package.json files[]. Tlsf.js is the build under test; the documents come from the docs folder. */
function shipped() {
    const files = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).files;
    must(Array.isArray(files) && files.length > 0, "D02", "package.json ships no files");
    const out = [["package.json", readFileSync(join(ROOT, "package.json"), "utf8")]];
    for (const f of files) {
        if (f === "Tlsf.js") out.push([f, readFileSync(SUBJECT, "utf8")]);
        else if (f === "README.md" || f === "llms.txt") out.push([f, doc("D02", f)]);
        // a folder given by TLSF_DOCS holds two documents only
        else if (f === "CHANGELOG.md" && DOCS !== ROOT && !existsSync(join(DOCS, f))) continue;
        else out.push([f, doc("D02", f, f === "CHANGELOG.md" ? DOCS : ROOT)]);
    }
    return out;
}

test("D02 every shipped file is ASCII (U+00D7 and U+00B5 excepted) and holds no stray tool tag", () => {
    const files = shipped();
    for (const [name, text] of files) checkBytes(name, text);
    for (const [name, text] of files) {
        refuses("D02", "an em dash in " + name, () => checkBytes(name, text + "\u2014"), /^D02: .*U\+2014/);
    }
    refuses("D02", "a tool tag", () => checkBytes("x", "</" + "invoke>"), /^D02: .*tool tag/);
});

// ---------- D04 ----------
// The names a block may use without declaring them, and what drives a block that only declares something.
const WASM = [0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 96, 2, 127, 127, 1, 125, 2, 14, 1, 2, 106, 115, 6, 109, 101, 109,
    111, 114, 121, 2, 0, 1, 3, 2, 1, 0, 7, 7, 1, 3, 115, 117, 109, 0, 0, 10, 45, 1, 43, 1, 1, 125, 2, 64, 3, 64, 32,
    1, 69, 13, 1, 32, 2, 32, 0, 42, 2, 0, 146, 33, 2, 32, 0, 65, 4, 106, 33, 0, 32, 1, 65, 1, 107, 33, 1, 12, 0, 11,
    11, 32, 2, 11]; // sum(at, n): adds n floats from byte address at
const RUNNER = `
const memory = new WebAssembly.Memory({ initial: 32, maximum: 64 });
const dsp = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(${JSON.stringify(WASM)})),
    { js: { memory } }).exports;
Object.assign(globalThis, { memory, dsp, padSamples: new Float32Array(4321).fill(0.25),
    kickSamples: new Float32Array(1000).fill(1) });
const block = await import("./block.mjs");
const lib = await import("@zakkster/lite-tlsf");
if (globalThis.tlsfReplace) {
    const ranges = new lib.RangeAllocator(1000, 8), data = new Float32Array(1000);
    const old = ranges.alloc(10);
    globalThis.tlsfReplace(data, ranges, old, 20);
}
if (block.SharedBuffer) {
    // Buffers with real bytes. There is no copyBufferSubData: a WebGL2 buffer must not grow by a copy (LEDGER D23).
    const bound = {};
    const gl = { createBuffer: () => ({ bytes: new Uint8Array(0) }), deleteBuffer(b) { b.bytes = null; },
        bindVertexArray() {}, bindBuffer(t, b) { bound[t] = b; }, vertexAttribPointer() {}, drawElements() {},
        bufferData(t, n) { bound[t].bytes = new Uint8Array(n); }, getBufferParameter: (t) => bound[t].bytes.length,
        bufferSubData(t, at, d) { bound[t].bytes.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), at); },
        ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2, COPY_READ_BUFFER: 3, COPY_WRITE_BUFFER: 4, DYNAMIC_DRAW: 5,
        BUFFER_SIZE: 6, TRIANGLES: 7, UNSIGNED_SHORT: 8, UNSIGNED_INT: 9 };
    const vertices = new block.SharedBuffer(gl, gl.ARRAY_BUFFER, 4, 16, 8);
    const indices = new block.SharedBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, 2, 16, 8);
    const data = [12, 30, 5].map((n, k) => Float32Array.from({ length: n }, (_, i) => 100 * k + i + 1));
    const holds = (when, live) => live.forEach(([handle, d], k) => {
        const got = vertices.buffer.bytes.slice(vertices.byteOffset(handle)).buffer;
        if (d.some((v, i) => new Float32Array(got, 0, d.length)[i] !== v)) {
            throw new Error("block " + k + " is not in the buffer " + when);
        }
    });
    const first = vertices.buffer;
    const mesh = { vertices: vertices.add(data[0]), indices: indices.add(new Uint16Array(6)), stride: 12, count: 6 };
    const aligned = vertices.add(data[1], 3), last = vertices.add(data[2]);
    if (vertices.buffer === first) throw new Error("add() did not grow the buffer");
    holds("after a growth", [[mesh.vertices, data[0]], [aligned, data[1]], [last, data[2]]]);
    block.drawMesh(gl, vertices, indices, mesh, [[0, 3, 0, false, 0]]);
    vertices.remove(aligned);
    vertices.grow(500);
    holds("after a growth behind remove()", [[mesh.vertices, data[0]], [last, data[2]]]);
    vertices.buffer.bytes = null; // a lost context
    vertices.restore();
    holds("after restore()", [[mesh.vertices, data[0]], [last, data[2]]]);
}
if (block.growBuffer) {
    // A WebGPU device as far as growBuffer needs it. An answer comes later, a refused buffer is an object without
    // bytes, a device that is lost during the wait reports no error, and a copy runs at submit(), where a destroyed
    // buffer or a place outside a buffer is an error.
    const later = (v) => new Promise((f) => setTimeout(f, 5, v));
    const run = async (name, refusedBy, lost) => {
        const log = [], scopes = [], ranges = new lib.RangeAllocator(64, 8), a = ranges.alloc(10), b = ranges.alloc(20);
        ranges.free(a);
        const make = (size, usage, exists) => ({ size, usage, bytes: exists ? new Uint8Array(size) : null, alive: true,
            destroy() { this.alive = false; log.push(this === old ? "old destroyed" : "new destroyed"); } });
        const old = make(64 * 8, 12, true);
        old.bytes.forEach((_, i) => { old.bytes[i] = i % 251 + 1; });
        const device = { lost: new Promise((f) => { if (lost) setTimeout(f, 1, { reason: "unknown" }); }),
            pushErrorScope(filter) { scopes.push({ filter, error: null }); },
            popErrorScope() { return later(scopes.pop().error); },
            createBuffer({ size, usage }) {
                const scope = scopes.findLast((s) => s.filter === refusedBy);
                if (scope !== undefined) scope.error = { message: "refused" };
                return make(size, usage, !lost && refusedBy === "");
            },
            createCommandEncoder() {
                const copies = [];
                return { copyBufferToBuffer(...c) { copies.push(c); }, finish: () => copies };
            },
            queue: { submit(lists) {
                for (const [from, at, to, start, size] of lists.flat()) {
                    if (!from.alive || !to.alive) log.push("copy with a destroyed buffer");
                    else if (at + size > from.size || start + size > to.size) log.push("copy out of range");
                    else if (to.bytes !== null) to.bytes.set(from.bytes.subarray(at, at + size), start);
                }
                log.push("submitted");
            } } };
        const growing = block.growBuffer(device, old, ranges, 8, 100), what = "growBuffer, " + name + ": ";
        old.bytes[0] = 255; // somebody writes into the old buffer while growBuffer waits
        const held = old.bytes.slice(), next = await growing;
        const want = (ok, text) => { if (!ok) throw new Error(what + text); };
        want(scopes.length === 0, "an error scope is left open");
        if (refusedBy !== "" || lost) {
            want(next === null, "the answer is not null");
            want(ranges.length === 64 && ranges.liveBlocks === 1, "ranges has changed");
            want(old.alive, "the old buffer is destroyed");
            return;
        }
        want(next !== null, "the answer is null");
        want(log.join() === "submitted,old destroyed", "wanted submitted, old destroyed; got " + log.join(", "));
        want(next.alive && next.size === 800 && next.usage === old.usage, "the new buffer is not the one asked for");
        want(held.every((v, i) => next.bytes[i] === v), "bytes of the old buffer are not in the new one");
        want(ranges.length === 100 && ranges.isLive(b), "ranges has not grown");
    };
    await run("a good growth", "", false);
    await run("refused by validation", "validation", false);
    await run("refused by out-of-memory", "out-of-memory", false);
    await run("a lost device", "", true);
    const said = await block.growBuffer({}, null, new lib.RangeAllocator(64, 8), 8, 63).catch((e) => e.name);
    if (said !== "RangeError") throw new Error("growBuffer, a shorter length: wanted a RangeError, got " + said);
}
if (globalThis.tlsfUses === 0) throw new Error("the block ran without a call on the allocator");
`;
const SHIM = (url) => `import * as real from ${JSON.stringify(url)};
export * from ${JSON.stringify(url)};
globalThis.tlsfUses = 0;
for (const name of ["alloc", "allocAligned", "free", "offsetOf", "sizeOf", "isLive", "grow"]) {
    const method = real.RangeAllocator.prototype[name];
    if (method === undefined) continue;
    real.RangeAllocator.prototype[name] = function (...args) {
        globalThis.tlsfUses++;
        return method.apply(this, args);
    };
}
`;

function runBlock(code) {
    const dir = mkdtempSync(join(tmpdir(), "tlsf-d04-"));
    try {
        const pkg = join(dir, "node_modules/@zakkster/lite-tlsf");
        mkdirSync(pkg, { recursive: true });
        writeFileSync(join(pkg, "package.json"), '{ "type": "module", "exports": "./index.js" }');
        writeFileSync(join(pkg, "index.js"), SHIM(pathToFileURL(SUBJECT).href));
        const hook = /^function replace\(/m.test(code) ? "\nglobalThis.tlsfReplace = replace;\n" : "";
        writeFileSync(join(dir, "block.mjs"), code + hook);
        writeFileSync(join(dir, "run.mjs"), RUNNER);
        const env = { ...process.env };
        delete env.NODE_OPTIONS;
        delete env.NODE_TEST_CONTEXT;
        const r = spawnSync(process.execPath, ["run.mjs"], { cwd: dir, env, encoding: "utf8" });
        if (r.status === 0) return "";
        return /^\w*Error[^\n]*/m.exec(r.stderr)?.[0] ?? "exit " + r.status + " " + r.stderr.slice(0, 300);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const fences = (text) => [...text.matchAll(/^ *```([^\n]*)\n([\s\S]*?)^ *```/gm)].map((m) => [m[1].trim(), m[2]]);
const GROWS = /^export async function growBuffer\(/m;
const WANTED = [["a region of a WebAssembly memory", /\bmemory\.buffer\b/], ["a WebGL buffer", /\bgl\.bindBuffer\(/],
    ["another size for a block", /^function replace\(/m], ["a growing WebGPU buffer", GROWS]];
function checkExamples(readme, typings, scripts) {
    must(!/^[ \t>]*~~~|^[ \t]*>[ \t]*```|^ *\t[ \t]*```|<pre\b/m.test(readme), "D04",
        "README.md has a code block in a form that nothing runs");
    const blocks = fences(readme);
    let ran = 0;
    for (const [i, [language, code]] of blocks.entries()) {
        const where = "README code block " + (i + 1) + " (" + language + ")";
        if (language === "js" || language === "javascript" || language === "mjs") {
            const error = runBlock(code);
            must(error === "", "D04", where + " does not run: " + error);
            ran++;
        } else if (language === "ts") { // signatures only, each one as the typings have it
            for (const line of code.split("\n").map((l) => l.replace(/\s*\/\/.*$/, "").trim()).filter(Boolean)) {
                must(typings.includes(" " + line.replace(/^new RangeAllocator\(/, "constructor(") + ";\n"), "D04",
                    where + " has a line that is no signature of the typings: " + line);
            }
        } else if (language === "bash" || language === "sh") {
            for (const line of code.split("\n").map((l) => l.replace(/\s*#.*$/, "").trim()).filter(Boolean)) {
                const script = /^npm (?:run ([\w:-]+)|(test))$/.exec(line);
                must(line === "npm install @zakkster/lite-tlsf" ||
                    (script !== null && Object.hasOwn(scripts, script[1] ?? script[2])), "D04",
                    where + " has a command that the package does not offer: " + line);
            }
        } else {
            must(false, "D04", where + " is in a language that nothing runs");
        }
    }
    must(ran > 0, "D04", "README.md has no JavaScript block");
    for (const [what, rx] of WANTED) {
        must(blocks.some(([l, code]) => l === "js" && rx.test(code)), "D04", "README.md has no example for " + what);
    }
}

test("D04 every code block of the README runs as printed", async () => {
    const readme = doc("D04", "README.md");
    const typings = doc("D04", "Tlsf.d.ts", ROOT);
    const scripts = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts;
    checkExamples(readme, typings, scripts);
    const first = fences(readme).find(([l]) => l === "js")[1];
    assert.match(first, /\.alloc\(/, "D04: the self-test wants an alloc call in the first block");
    const broken = "```js\n" + first.replace(".alloc(", ".allocate(") + "```\n";
    refuses("D04", "a renamed method", () => checkExamples(broken, typings, scripts),
        /^D04: .*does not run: TypeError/);
    const shared = fences(readme).find(([l, code]) => l === "js" && /^export class SharedBuffer /m.test(code))[1];
    const loops = shared.split("of this.contents)");
    assert.equal(loops.length, 3, "D04: the self-test wants two loops over this.contents, in grow() and in restore()");
    for (const [k, when] of [[1, "after a growth"], [2, "after restore\\(\\)"]]) {
        const left = loops.slice(0, k).join("of this.contents)") + "of [...this.contents].slice(1))" +
            loops.slice(k).join("of this.contents)");
        refuses("D04", "an upload that leaves one block out", () => checkExamples("```js\n" + left + "```\n", typings,
            scripts), new RegExp("^D04: .*does not run: Error: block 0 is not in the buffer " + when));
    }
    const growing = fences(readme).find(([l, code]) => l === "js" && GROWS.test(code))[1];
    const line = (rx) => { // the one line of the example that has it
        const hits = growing.split("\n").filter((l) => rx.test(l));
        assert.equal(hits.length, 1, "D04: the self-test wants exactly one line with " + rx);
        return hits[0] + "\n";
    };
    const grow = line(/^ +ranges\.grow\(/), check = line(/^ +if \(lost /), submit = line(/\.submit\(/);
    const destroy = line(/^ +old\.destroy\(/), scopes = line(/popErrorScope/), asks = line(/device\.lost/);
    const copy = line(/createCommandEncoder/) + line(/copyBufferToBuffer/) + submit;
    const edit = (from, to) => {
        assert.equal(growing.split(from).length, 2, "D04: the self-test wants exactly one '" + from + "'");
        return growing.replace(from, () => to);
    };
    const noWait = "  const errors = [null, null];\n  device.popErrorScope();\n  device.popErrorScope();\n";
    for (const [what, code, message] of [
        ["no wait for the error scopes", edit(scopes, noWait), "refused by validation: the answer is not null"],
        ["a scope that is not asked", edit(" || errors[0] !== null", ""),
            "refused by out-of-memory: the answer is not null"],
        ["ranges.grow before the check", edit(grow, "").replace(check, () => grow + check),
            "refused by validation: ranges has changed"],
        ["the old buffer destroyed before the submit", edit(submit + destroy, destroy + submit),
            "a good growth: wanted submitted, old destroyed; got old destroyed, copy with a destroyed buffer"],
        ["device.lost not asked", edit("lost !== null || ", ""), "a lost device: the answer is not null"],
        ["device.lost asked before the wait", edit(asks, "").replace(scopes, () => asks + scopes),
            "a lost device: the answer is not null"],
        ["no check of the length", edit(line(/bad length/), ""),
            "a shorter length: wanted a RangeError, got TypeError"],
        ["a copy longer than the old buffer", edit("0, old.size)", "0, next.size)"),
            "a good growth: wanted submitted, old destroyed; got copy out of range"],
        ["the copy submitted before the wait", edit(copy, "").replace(scopes, () => copy + scopes),
            "a good growth: bytes of the old buffer are not in the new one"],
        ["a copy in the wrong direction", edit("(old, 0, next, 0, old.size)", "(next, 0, old, 0, old.size)"),
            "a good growth: bytes of the old buffer are not in the new one"],
    ]) {
        refuses("D04", what, () => checkExamples("```js\n" + code + "```\n", typings, scripts),
            new RegExp("^D04: .*does not run: Error: growBuffer, " + message));
    }
    refuses("D04", "a signature that the typings do not have", () => checkExamples(
        "```ts\nresize(handle: RangeHandle): void\n```\n", typings, scripts), /^D04: .*no signature of the typings/);
});
