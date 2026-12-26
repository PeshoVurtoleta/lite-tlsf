// One lane in one d8 process: warm-up, then a window between two MARK lines. scripts/d8-gc.mjs counts the --trace-gc
// lines between them. No Node API here.
// d8 <flags> --module d8-child.mjs -- <absolute path of the build> <lane> <steps in the window> <warm-up steps>
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { LANES, drive } from "../test/lib/lanes.mjs";

const [path, name, n, warm] = [arguments[0], arguments[1], Number(arguments[2]), Number(arguments[3])];
const lane = LANES.find((l) => l.name === name);
if (lane === undefined || !(n > 0) || !(warm > 0)) throw new Error("bad arguments: " + Array.from(arguments).join(" "));
const made = lane.make(await import(path));
drive(made.step, warm);
print("MARK begin " + name);
drive(made.step, n);
print("MARK end " + name);
print("CHECK " + name + " steps=" + made.steps() + " " + (made.check(n + warm) || "ok"));
