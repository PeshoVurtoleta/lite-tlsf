// All planted faults, by part. test/teeth.test.mjs runs each one: the test of its row has to fail on it.
// An entry: { row, name, edits, rx, on?, flags?, env?, cmd? }
//   edits  [[old, new], ...], applied in turn; each old text occurs exactly once in the file that it changes
//   rx     what the row's own message has to match; the message also has to start with "<row>: "
//   on     the changed file: the build if left out, "walk" (test/lib/walk.mjs), "package" (package.json) or "ci"
//   flags  node flags for the test file; env: more environment for it
//   cmd    a script of this package that judges in place of the test: [path, ...arguments]
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import walk from "./mutants/walk.mjs";
import contract from "./mutants/contract.mjs";
import limit from "./mutants/limit.mjs";
import grow from "./mutants/grow.mjs";
import fuzz from "./mutants/fuzz.mjs";
import pkg from "./mutants/package.mjs";
import cut from "./mutants/cut.mjs";
import cost from "./mutants/cost.mjs";

export const PARTS = { walk, contract, limit, grow, fuzz, package: pkg, cut, cost };
