/**
 * Traces.mjs -- loads the frozen traces of traces/ and hands them out in units (bench2a/SPEC.md, section T).
 *
 * Use: import { TRACES, loadTrace } from "./Traces.mjs". Not a program. MakeTraces.mjs writes and checks the files.
 * No allocator is imported here and nothing is replayed: a trace does not depend on any contestant.
 *
 * ops: n > 0 = alloc n (ids count up from 0); n < 0 = free id -n - 1; 0, id, n = resize id to n.
 * Every size is rounded up to whole units once, here, before any contestant sees it.
 * Any difference from the manifest and any op stream that is not well formed throws; nothing is repaired.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import { checkSize } from "./Oracle.mjs";

const DIR = new URL("./traces/", import.meta.url);
if (new Uint8Array(new Int32Array([1]).buffer)[0] !== 1) throw new Error("Traces.mjs needs a little-endian host");

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function deepFreeze(x) {
    if (x !== null && typeof x === "object") Object.values(Object.freeze(x)).forEach(deepFreeze);
    return x;
}

/** One entry per trace, as in traces/MANIFEST.json, in the order of the tables. */
export const TRACES = deepFreeze(JSON.parse(readFileSync(new URL("MANIFEST.json", DIR), "utf8")).traces);

/** Key of a stream in the manifest: "4" = unit 4 B, "4a3" = unit 4 B with every fourth request on a stride of 3. */
export const streamKey = (unitBytes, stride) => unitBytes + (stride === 0 ? "" : "a" + stride);

/** sha256 over all seeds in order: the bytes of ops, then (stride > 0) the bytes of aligns, as handed out. */
export function streamSha(trace) {
    const h = createHash("sha256");
    for (const s of trace.seeds) {
        h.update(new Uint8Array(s.ops.buffer, s.ops.byteOffset, s.ops.byteLength));
        if (s.aligns !== null) h.update(s.aligns);
    }
    return h.digest("hex");
}

/** One seed, bytes -> units. Checks rule T2: an id is freed at most once and never freed or resized after that. */
function convert(rec, unitBytes, stride, where) {
    const bad = (i, text) => { throw new Error(where + ", op " + i + ": " + text); };
    const src = rec.ops;
    if (!Array.isArray(src)) throw new Error(where + ": no op list");
    const ops = new Int32Array(src.length);
    const byteSize = [], unitSize = []; // per id; 0 = freed
    let bytes = 0, peakBytes = 0, live = 0, peakLive = 0, blocks = 0, peakBlocks = 0;
    const owned = (i, id, what) => {
        if (!Number.isInteger(id) || id < 0 || id >= unitSize.length) bad(i, what + " of unknown id " + id);
        if (unitSize[id] === 0) bad(i, what + " of id " + id + " after its free");
    };
    for (let i = 0; i < src.length; i++) {
        const v = src[i];
        if (!Number.isInteger(v)) bad(i, "no integer: " + v);
        if (v < 0) {
            const id = -v - 1;
            owned(i, id, "free");
            bytes -= byteSize[id];
            live -= unitSize[id];
            byteSize[id] = unitSize[id] = 0;
            blocks--;
            ops[i] = v;
            continue;
        }
        let id = unitSize.length, n = v;
        if (v === 0) {
            if (i + 2 >= src.length) bad(i, "resize without id and size");
            id = src[i + 1];
            n = src[i + 2];
            owned(i, id, "resize");
            // alloc, copy, free: for a moment both blocks are live
            if (blocks + 1 > peakBlocks) peakBlocks = blocks + 1;
            bytes -= byteSize[id];
            live -= unitSize[id];
            ops[i + 1] = id;
            i += 2;
        } else {
            blocks++;
            if (blocks > peakBlocks) peakBlocks = blocks;
        }
        const units = Math.ceil(checkSize(n) / unitBytes);
        ops[i] = units;
        byteSize[id] = n;
        unitSize[id] = units;
        bytes += n;
        live += units;
        if (bytes > peakBytes) peakBytes = bytes;
        if (live > peakLive) peakLive = live;
    }
    const ids = unitSize.length;
    if (ids !== rec.ids) throw new Error(where + ": " + ids + " ids, the file says " + rec.ids);
    if (peakBytes !== rec.peak) throw new Error(where + ": peak " + peakBytes + " B, the file says " + rec.peak);
    let aligns = null;
    if (stride !== 0) {
        aligns = new Uint8Array(ids).fill(1);
        for (let id = 3; id < ids; id += 4) aligns[id] = stride;
    }
    return { seed: rec.seed, ids, ops, aligns, peakLive, peakBlocks };
}

/**
 * -> { name, label, use, unitBytes, stride, length, plannedLive, seeds: [{ seed, ids, ops: Int32Array,
 *      aligns: Uint8Array | null, peakLive, peakBlocks }] }. length, peakLive and all sizes are units.
 * stride (units, 0 = none): aligns[id] = stride if id % 4 === 3, else 1.
 * peakBlocks and plannedLive (its maximum over the seeds) count both blocks of a resize; peakLive counts after it.
 */
export function loadTrace(name, options = {}) {
    for (const k of Object.keys(options)) {
        if (k !== "unitBytes" && k !== "stride") throw new Error("loadTrace: unknown option " + k);
    }
    const { unitBytes = 4, stride = 0 } = options;
    if (!Number.isInteger(unitBytes) || unitBytes < 1) throw new RangeError("loadTrace: bad unitBytes " + unitBytes);
    if (!Number.isInteger(stride) || stride < 0 || stride > 255) {
        throw new RangeError("loadTrace: bad stride " + stride);
    }
    const t = TRACES.find((e) => e.name === name);
    if (t === undefined) throw new Error("loadTrace: no trace " + name + "; there are " + TRACES.map((e) => e.name));

    const packed = readFileSync(new URL(name + ".json.br", DIR));
    if (sha256(packed) !== t.packedSha256) throw new Error(name + ": the packed file is not the one in the manifest");
    const json = brotliDecompressSync(packed);
    if (sha256(json) !== t.jsonSha256) throw new Error(name + ": the unpacked bytes are not those in the manifest");
    const raw = JSON.parse(json.toString("utf8"));
    if (raw.name !== name || raw.heap !== t.heap || raw.seeds.length !== t.seeds) {
        throw new Error(name + ": name, heap or number of seeds is not that of the manifest");
    }
    if (!Number.isInteger(t.heap) || t.heap < 8 || t.heap % 8 !== 0) throw new Error(name + ": bad heap " + t.heap);

    const seeds = raw.seeds.map((rec) => convert(rec, unitBytes, stride, name + ", seed " + rec.seed));
    const out = {
        name, label: t.label, use: t.use, unitBytes, stride, length: Math.floor(t.heap / unitBytes),
        plannedLive: Math.max(...seeds.map((s) => s.peakBlocks)), seeds,
    };
    const key = streamKey(unitBytes, stride);
    if (Object.hasOwn(t.streams, key) && streamSha(out) !== t.streams[key]) {
        throw new Error(name + ": the op stream " + key + " is not the one in the manifest");
    }
    return out;
}
