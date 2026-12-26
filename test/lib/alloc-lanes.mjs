// The lanes of lanes.mjs as a bench file for lite-utils' alloc-per-op (bytes on the heap per step):
//   node --expose-gc node_modules/@zakkster/lite-utils/alloc-per-op.mjs --max 1 --lane alloc-split <this file>
// test/alloc.test.mjs runs every lane. The lane `must-fail` stores one object per step and has to read FAIL.
// The tool repeats a disturbed window, so the number of steps is not fixed; at exit each lane that ran reports on
// stderr whether it took its exit on every step.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { LANES } from "./lanes.mjs";
import { MODULE } from "./subject.mjs";

const made = LANES.map((l) => ({ name: l.name, ...l.make(MODULE) }));
const sink = { last: null };
export const lanes = Object.fromEntries(made.map((l) => [l.name, l.step]));
lanes["must-fail"] = (i) => { sink.last = { i }; };

process.on("exit", () => {
    for (const l of made) {
        const steps = l.steps();
        if (steps === 0) continue; // not measured in this run
        process.stderr.write("LANE-PROOF " + l.name + " steps=" + steps + " " + (l.check(1) || "ok") + "\n");
    }
});
