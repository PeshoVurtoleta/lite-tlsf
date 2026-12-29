// Mutants for the rows of test/package.test.mjs: of the build, and three of the files that the self-tests in that file
// leave out. The documents have their broken copies inside test/docs.test.mjs. An entry is described in ../mutants.mjs.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { within } from "../make.mjs";

const ANCHOR = "const MAX_BLOCKS = 524287;\n";
const m = (row, name, rx, from, to, on) => ({ row, name, edits: [[from, to]], rx, ...(on ? { on } : {}) });

export default [
    m("D03", "method-renamed", /^D03: methods/, "    offsetOf(handle) {", "    offsetAt(handle) {"),
    m("D07", "version-changed", /^D07: VERSION is 9\./, 'export const VERSION = "', 'export const VERSION = "9.'),
    m("D11", "global-written", /^D11: import-audit ended with 1/, ANCHOR, ANCHOR + "globalThis.tlsfSide = 1;\n"),
    m("X03", "newer-built-in", /^X03: the shipped source has a newer built-in/, ANCHOR,
        ANCHOR + "void globalThis.Float16Array;\n"),
    ...["_carve", "_carveAligned"].map((way) => m("O05", "one-more-statement-in" + way,
        new RegExp("^O05: the budget ended with 1.*" + way + " \\d"), ...within(way,
            "        const handle = ~tag[x];\n",
            "        const handle = ~tag[x];\n        if (handle <= 0) throwTorn(\"alloc\");\n"))),
    m("D01", "optional-dependencies", /^D01: .*optionalDependencies/, '"devDependencies": {',
        '"optionalDependencies": { "x": "1.0.0" },\n  "devDependencies": {', "package"),
    m("X03", "test-step-off", /^X03: the test job leaves/, "      - name: npm test\n        run: npm test",
        "      - if: false\n        run: npm test", "ci"),
    m("O05", "verify-step-off", /^O05: ci\.yml has no job verify/,
        "      - name: npm run verify\n        run: npm run verify",
        "      - if: false\n        run: npm run verify", "ci"),
];
