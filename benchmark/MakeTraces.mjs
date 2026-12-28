/**
 * MakeTraces.mjs -- freezes the traces into traces/ and checks them (bench2a/SPEC.md, section T).
 *
 * node MakeTraces.mjs --from=<dir>   <dir> holds the 16 original JSON files of the sessions R3 and N2. Packs them,
 *                                    makes audio, larson and phong, writes traces/MANIFEST.json. Repeatable.
 * node MakeTraces.mjs --check        makes the three again in memory, unpacks every file, compares every sha.
 *                                    One line per trace, exit 1 on any difference. Does not write.
 *
 * traces/audio-sizes.csv must be there in both cases: sizes of the SuperSonic sample set, read from file headers.
 * The brotli bytes can depend on the Node version, so --check never packs again; it compares what is inside.
 */
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompressSync, constants as Z } from "node:zlib";
import { createHash } from "node:crypto";
import { makeRng, selfCheckRng } from "./Oracle.mjs";

const DIR = new URL("./traces/", import.meta.url);
const MANIFEST = new URL("MANIFEST.json", DIR);
const CSV = "audio-sizes.csv";
const CSV_SHA = "b83cf9e70e4da087dcb5f03df55182cea3481ec79b9dfd91c1d2ba2913afb21d";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const MEASURED = "sizes measured, order assumed", SYNTHETIC = "synthetic";
/** name, use, label, sha256 of the original JSON (null = made here). The order is that of the tables. */
const LIST = [
    ["khronos-real", "golden", MEASURED, "437700a6f4bb371c01007da8703ff78a11bd8e2329dbecec4a541b2a413b4e03"],
    ["tiles-dingo", "golden", MEASURED, "c4caf44d476b7c1f09b54dd82a2ed32a0dd0576e2f460b27ca8a7646b25be53a"],
    ["nodeperf", "golden", MEASURED, "af2bd87a8b084e53e2ec8cf95bdca1e16b5186187df42207dec54c5e382e7dbf"],
    ["phase-6M", "golden", SYNTHETIC, "6981e80c8539d452e2db68072f5ae89c9e04621724a761fdd581b29cef45647a"],
    ["mesh-32M", "golden", SYNTHETIC, "b7a5e14f4ed80a0fc5be02228b9105a9ef1b6e794292a9eeac69c2bb761fd2a2"],
    ["msg", "golden", SYNTHETIC, "1bcb65199df06a72b7948a969f6e9def2bb3988624c40881d1582bfaf5524bb1"],
    ["repeat-prim", "golden", SYNTHETIC, "b411c0f2002a2b9de7844b6dfce6eafe239330edf987c97b2dc151349d7f9394"],
    ["repeat-near", "golden", SYNTHETIC, "9e00fe6c2a12a100ee4b6efdce4043aa862553d47ed738e0846362e1752ccbbe"],
    ["grow", "golden", SYNTHETIC, "568e0f49b09a968d0a47b7e9802bd5594754b2628b885f79068d971501781f03"],
    ["khronos-156", "fill", MEASURED, "05082701f711e794d2bba420c3adcc619f0bab314700f96039257dc3048f221a"],
    ["tiles-legion", "fill", MEASURED, "91bbd1d69245488cfcee15682a176a5fe560b244eadf84a56697899260564ad4"],
    ["tiles-m20", "fill", MEASURED, "4be7bfe288c058482eedd8d8de9ebe7edc7d3c317a2c444ae1fda06f8425620c"],
    ["tiles-schiphol", "fill", MEASURED, "e76b1329048b7bcf03a757e6e8cac8c90b08d8381d43b3161c6a807c8cc2e941"],
    ["audio", "fill", MEASURED, null],
    ["building", "overhead", MEASURED, "c2cb05cd7bcba48128c88277c56b6b19248314a748a44ab966f8743046176a1d"],
    ["mesh", "overhead", SYNTHETIC, "5e8d3c632f6022ab73d485bf20827b2aac14935d45628df4bb170d722526592f"],
    ["phase", "overhead", SYNTHETIC, "eafa608793650a5562b1db5ef64991ce98bda0665700ac4530c799fb61c65544"],
    ["larson", "speed", SYNTHETIC, null],
    ["phong", "speed", SYNTHETIC, null],
].map(([name, use, label, original]) => ({ name, use, label, original, groups: name === "audio" ? "B" : "RB" }));

/** The [unitBytes, stride] pairs that get a sha of their own. */
function streamsOf(t) {
    if (t.name === "audio") return [[1, 0]];
    if (t.original === null) return [[1, 0], [4, 0]];
    const all = [[1, 0], [4, 0], [4, 3], [4, 6], [4, 12]];
    if (t.name === "mesh-32M") all.push([32, 0]);
    return all;
}

// --- the three new traces ------------------------------------------------------------------------
const SEEDS = 40;
const seedOf = (k) => (12345 + k * 2654435761) >>> 0; // k = 1 .. 40, as in R3 and N2
const unit = (rng) => rng.u32() / 4294967296; // [0, 1)

/** Writes down what a program asks for. Never refuses, so the stream does not depend on any allocator. */
class Recorder {
    constructor() { this.ops = []; this.sizes = []; this.live = 0; this.peak = 0; }
    add(d) { this.live += d; if (this.live > this.peak) this.peak = this.live; }
    alloc(n) { this.ops.push(n); this.add(n); return this.sizes.push(n) - 1; }
    free(id) { this.ops.push(-id - 1); this.live -= this.sizes[id]; }
    resize(id, n) { this.ops.push(0, id, n); this.add(n - this.sizes[id]); this.sizes[id] = n; }
}

function audioSizes() {
    const bytes = readFileSync(new URL(CSV, DIR));
    if (sha256(bytes) !== CSV_SHA) throw new Error(CSV + " is not the file this script was written for");
    const rows = bytes.toString("utf8").split("\n").filter((l) => l !== "" && !l.startsWith("#"));
    const col = rows[0].split(",").indexOf("bytes48k");
    const sizes = rows.slice(1).map((l) => Number(l.split(",")[col]));
    if (sizes.length === 0 || !sizes.every((n) => Number.isInteger(n) && n > 0)) throw new Error(CSV + ": bad size");
    return sizes;
}

const AUDIO_HEAP = 128 << 20, AUDIO_STEPS = 4000, AUDIO_NUMBERS = 1024;
/**
 * Numbered sample buffers. The number itself never reaches the op stream, so only the used ones are kept, as ids.
 * The target climbs from 0.70 to 1.25 x heap as in R3. Ends when live bytes pass 1.25 x heap.
 */
function audio(rng, sizes) {
    const r = new Recorder(), used = [], over = 1.25 * AUDIO_HEAP;
    const load = () => r.alloc(sizes[rng.below(sizes.length)]);
    for (let t = 0; t < AUDIO_STEPS && r.live <= over; t++) {
        if (r.live < AUDIO_HEAP * (0.70 + 0.55 * t / AUDIO_STEPS)) {
            if (used.length === AUDIO_NUMBERS) throw new Error("audio: all " + AUDIO_NUMBERS + " numbers are used");
            used.push(load());
            continue;
        }
        const k = rng.below(used.length);
        r.free(used[k]);
        if (rng.below(2) === 0) {
            used[k] = used[used.length - 1];
            used.pop();
        } else {
            used[k] = load();
        }
    }
    r.over = r.live > over;
    return r;
}

const SLOTS = 1024;
/** Free a random slot, refill it at once. Sizes log-uniform, 16 .. 1,024 B. */
function larson(rng) {
    const r = new Recorder();
    const load = () => r.alloc(Math.round(16 * 2 ** (6 * unit(rng))));
    const slot = Array.from({ length: SLOTS }, load);
    for (let i = 0; i < 20000; i++) {
        const k = rng.below(SLOTS);
        r.free(slot[k]);
        slot[k] = load();
    }
    return r;
}

/** Runs of 64 slots: refill the empty ones, free 32 of them, resize 8 of the other 32 to double or a quarter. */
function phong(rng) {
    const r = new Recorder(), RUN = 64;
    const load = () => {
        const u = unit(rng);
        return r.alloc(Math.round(16 * 2 ** (8 * u * u)));
    };
    const slot = Array.from({ length: SLOTS }, load);
    for (let round = 0; round < 400; round++) {
        const first = rng.below(SLOTS);
        const run = Array.from({ length: RUN }, (_, i) => (first + i) % SLOTS);
        for (const s of run) if (slot[s] === -1) slot[s] = load();
        for (let i = 0; i < 40; i++) { // the first 40 places of a shuffle: 32 to free, then 8 to resize
            const j = i + rng.below(RUN - i);
            [run[i], run[j]] = [run[j], run[i]];
        }
        for (let i = 0; i < 32; i++) {
            r.free(slot[run[i]]);
            slot[run[i]] = -1;
        }
        for (let i = 32; i < 40; i++) {
            const id = slot[run[i]], n = r.sizes[id];
            r.resize(id, rng.below(2) === 0 ? Math.min(65536, 2 * n) : Math.max(16, n >>> 2));
        }
    }
    return r;
}

/** -> { text, summary }. text is the JSON, in the format of the originals. */
function make(name) {
    const sizes = name === "audio" ? audioSizes() : null;
    const runs = [];
    for (let k = 1; k <= SEEDS; k++) {
        const rng = makeRng(seedOf(k));
        runs.push(name === "audio" ? audio(rng, sizes) : name === "larson" ? larson(rng) : phong(rng));
    }
    const peak = Math.max(...runs.map((r) => r.peak));
    // larson, phong: twice the largest peak, rounded up to 64 KiB. At unit 4 B PlayCanvas never refused, first fit
    // never on larson but on one seed of phong (3041725023), where the free space is in pieces too small for a resize
    const heap = name === "audio" ? AUDIO_HEAP : Math.ceil(2 * peak / 65536) * 65536;
    const seeds = runs.map((r, i) => ({ seed: seedOf(i + 1), ids: r.sizes.length, peak: r.peak, ops: r.ops }));
    const label = name === "audio" ? "SIZES MEASURED; ORDER AND LIFETIME ASSUMED" : "SYNTHETIC";
    const ids = runs.map((r) => r.sizes.length);
    const summary = "heap " + heap + ", allocs per seed " + Math.min(...ids) + " .. " + Math.max(...ids) + " (mean "
        + (ids.reduce((a, b) => a + b) / SEEDS).toFixed(1) + "), largest peak " + peak + " B"
        + (name === "audio" ? ", ended by the 1.25 rule " + runs.filter((r) => r.over).length + "/" + SEEDS : "");
    return { text: JSON.stringify({ name, heap, label, seeds }), summary };
}

// --- manifest ------------------------------------------------------------------------------------
/** JSON with the keys of every object in sorted order (JSON.stringify would put "32" behind "4"). */
function sortedJson(v, pad = "") {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    const more = pad + "  ", list = Array.isArray(v);
    const items = list ? v.map((x) => sortedJson(x, more))
        : Object.keys(v).sort().map((k) => JSON.stringify(k) + ": " + sortedJson(v[k], more));
    const [open, close] = list ? "[]" : "{}";
    return items.length === 0 ? open + close
        : open + "\n" + more + items.join(",\n" + more) + "\n" + pad + close;
}
const manifestText = (entries) =>
    sortedJson({ audioSizes: { file: CSV, sha256: CSV_SHA }, traces: entries }) + "\n";

const pack = promisify(brotliCompress);

async function freeze(from) {
    const entries = await Promise.all(LIST.map(async (t) => {
        let json;
        if (t.original === null) {
            const made = make(t.name);
            console.log(t.name + ": " + made.summary);
            json = Buffer.from(made.text);
        } else {
            json = readFileSync(join(from, t.name + ".json"));
            if (sha256(json) !== t.original) throw new Error(t.name + ".json is not the original file");
        }
        const packed = await pack(json, { params: {
            [Z.BROTLI_PARAM_QUALITY]: 11, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: json.length,
        } });
        const { heap, seeds } = JSON.parse(json.toString("utf8"));
        return { packed, entry: {
            name: t.name, label: t.label, use: t.use, groups: t.groups, heap, seeds: seeds.length,
            packedBytes: packed.length, packedSha256: sha256(packed), jsonBytes: json.length, jsonSha256: sha256(json),
            streams: {},
        } };
    }));
    // The stream shas are taken from what the loader hands out, and the loader reads the manifest when it is imported.
    // So the manifest is written twice; without its second half it does not stay.
    rmSync(MANIFEST, { force: true });
    for (const { packed, entry } of entries) writeFileSync(new URL(entry.name + ".json.br", DIR), packed);
    writeFileSync(MANIFEST, manifestText(entries.map((e) => e.entry)));
    try {
        const { loadTrace, streamKey, streamSha } = await import("./Traces.mjs");
        for (const [i, t] of LIST.entries()) {
            for (const [unitBytes, stride] of streamsOf(t)) {
                entries[i].entry.streams[streamKey(unitBytes, stride)] =
                    streamSha(loadTrace(t.name, { unitBytes, stride }));
            }
        }
        writeFileSync(MANIFEST, manifestText(entries.map((e) => e.entry)));
    } catch (e) {
        rmSync(MANIFEST, { force: true });
        throw e;
    }
    const total = entries.reduce((a, e) => a + e.packed.length, 0);
    console.log("frozen: " + entries.length + " traces, " + total + " B packed");
}

async function check() {
    const { TRACES, loadTrace, streamKey, streamSha } = await import("./Traces.mjs");
    const general = [];
    if (readFileSync(MANIFEST, "utf8") !== manifestText(TRACES)) general.push("MANIFEST.json is not as written here");
    if (sha256(readFileSync(new URL(CSV, DIR))) !== CSV_SHA) general.push(CSV + " differs");
    if (TRACES.map((t) => t.name).join() !== LIST.map((t) => t.name).join()) general.push("other list of traces");
    const known = new Set(["MANIFEST.json", CSV, ...LIST.map((t) => t.name + ".json.br")]);
    for (const f of readdirSync(DIR)) if (!known.has(f) && f !== ".DS_Store") general.push("unknown file " + f);

    let failed = general.length;
    for (const t of LIST) {
        const bad = [];
        const same = (what, a, b) => { if (a !== b) bad.push(what + ": " + a + ", expected " + b); };
        try {
            const m = TRACES.find((e) => e.name === t.name);
            if (m === undefined) throw new Error("not in the manifest");
            const packed = readFileSync(new URL(t.name + ".json.br", DIR));
            same("packed bytes", packed.length, m.packedBytes);
            same("packed sha", sha256(packed), m.packedSha256);
            const json = brotliDecompressSync(packed);
            same("json bytes", json.length, m.jsonBytes);
            same("json sha", sha256(json), m.jsonSha256);
            same("json sha against its source", sha256(json), t.original ?? sha256(make(t.name).text));
            for (const k of ["label", "use", "groups"]) same(k, m[k], t[k]);
            same("seeds", m.seeds, SEEDS);
            const pairs = streamsOf(t);
            same("streams", Object.keys(m.streams).sort().join(), pairs.map((p) => streamKey(...p)).sort().join());
            for (const [unitBytes, stride] of pairs) {
                const key = streamKey(unitBytes, stride);
                same("stream " + key, streamSha(loadTrace(t.name, { unitBytes, stride })), m.streams[key]);
            }
            if (bad.length === 0) {
                console.log("ok    " + t.name.padEnd(15) + " json " + m.jsonSha256.slice(0, 8) + "  packed "
                    + m.packedSha256.slice(0, 8) + "  " + String(m.packedBytes).padStart(8) + " B  streams "
                    + pairs.map((p) => streamKey(...p)).join(" ") + (t.original === null ? "  made again" : ""));
            }
        } catch (e) {
            bad.push(e.message);
        }
        if (bad.length !== 0) {
            failed++;
            console.log("WRONG " + t.name.padEnd(15) + " " + bad.join("; "));
        }
    }
    for (const g of general) console.log("WRONG " + g);
    console.log(failed === 0 ? "all " + LIST.length + " traces as frozen" : failed + " wrong");
    if (failed !== 0) process.exitCode = 1;
}

const args = process.argv.slice(2);
selfCheckRng();
if (args.length === 1 && args[0] === "--check") {
    await check();
} else if (args.length === 1 && args[0].startsWith("--from=") && args[0].length > 7) {
    await freeze(args[0].slice(7));
} else {
    console.error("usage: node MakeTraces.mjs --from=<dir> | --check");
    process.exitCode = 2;
}
