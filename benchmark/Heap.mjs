/**
 * Heap.mjs -- the measured part of B-4: bytes that a module keeps in JS objects per live block.
 *
 *   node <flags> Heap.mjs --job=heap/<table>/<contestant>/<process>     run by Matrix.mjs, five times each
 *
 * The flags are HEAP_FLAGS in Matrix.mjs: --expose-gc, and no compiler, so that machine code is not counted.
 *
 * For every trace of the table: replay seed 1 to its first refusal, collect twice, read heapUsed; drop the instance and
 * the handles, collect twice, read again. The difference is what the module held. Buffers of typed arrays are not in
 * heapUsed; they are the column "typed arrays". Prints one line of JSON with the raw bytes; Matrix.mjs takes the
 * median.
 * The first trace is replayed once before anything is read, so that type feedback exists on both sides.
 *
 * The instance is only ever reached through `box`, never as an argument of a call made here: V8 keeps an argument in
 * the caller's frame, and one stray reference holds everything a linked module has. A WeakRef proves that the
 * instance is really gone at the second reading; if it is not, the job fails.
 */
import { FILL_TABLES, HEAP_CONTROLS, viewOf } from "./Matrix.mjs";
import { REFUSED, checkSize } from "./Oracle.mjs";
import { TRACES, loadTrace } from "./Traces.mjs";

/** Known answers: one plain object of four small integers per live block, or nothing at all. Refuse when full. */
class Control {
    constructor(length, objects) {
        this.room = length;
        this.objects = objects;
    }
    alloc(n) {
        if (n > this.room) return REFUSED;
        this.room -= n;
        return this.objects ? { n, a: 1, b: 2, c: 3 } : n;
    }
    free(h) { this.room += this.objects ? h.n : h; }
}

/** Live blocks at the first refusal. The handles go into an array that was made before. */
function replay(box, ops, handles) {
    const inst = box.inst;
    let id = 0, live = 0;
    for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (o < 0) {
            inst.free(handles[-o - 1]);
            handles[-o - 1] = null;
            live--;
            continue;
        }
        const resize = o === 0, k = resize ? ops[i + 1] : id++, n = checkSize(resize ? ops[i + 2] : o);
        const h = inst.alloc(n);
        if (h === REFUSED) return live;
        if (resize) {
            i += 2;
            inst.free(handles[k]);
            live--;
        }
        handles[k] = h;
        live++;
    }
    return live;
}

const watch = (box) => new WeakRef(box.inst);
const turn = () => new Promise((done) => setImmediate(done)); // a WeakRef holds its target until the turn ends
const settled = () => {
    globalThis.gc();
    globalThis.gc();
    return process.memoryUsage().heapUsed;
};

const m = /^--job=heap\/([^/]+)\/([^/]+)\/\d+$/.exec(process.argv[2] ?? "");
if (m === null) throw new Error("usage: node --expose-gc Heap.mjs --job=heap/<table>/<contestant>/<process>");
if (typeof globalThis.gc !== "function") throw new Error("run with --expose-gc");
const table = FILL_TABLES[m[1]], name = m[2];
const adapter = table.contestants.find((a) => a.name === name);
if (adapter === undefined && !HEAP_CONTROLS.includes(name)) throw new Error("unknown contestant " + name);
const make = adapter === undefined ? (length) => new Control(length, name === "objectPerBlock")
    : viewOf(adapter, table).create;

const traces = TRACES.filter((t) => t.use !== "speed" && t.groups.includes(table.group));
const box = { inst: null };
const out = [];
for (const t of [traces[0], ...traces]) {
    const trace = loadTrace(t.name, { unitBytes: table.unitBytes });
    const { ids, ops } = trace.seeds[0];
    const handles = new Array(ids).fill(null);
    box.inst = make(trace.length, trace.plannedLive);
    const liveBlocks = replay(box, ops, handles);
    const ref = watch(box);
    await turn();
    const held = settled();
    box.inst = null;
    handles.fill(null);
    const bytes = held - settled();
    if (ref.deref() !== undefined) throw new Error("heap: the instance outlived its last reference, " + t.name);
    if (trace.seeds[0].ops !== ops) throw new Error("heap: unreachable"); // keeps the trace alive on both sides
    out.push({ trace: t.name, liveBlocks, bytes });
}
process.stdout.write(JSON.stringify(out.slice(1)));
