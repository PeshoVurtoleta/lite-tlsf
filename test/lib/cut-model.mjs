// For the tests of cut calls and of the bytecode: child processes, a snapshot that works beside a stack at its limit,
// a shadow model that goes on with valid calls after a cut one, and what must hold after a reset() cut half way.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { execFile } from "node:child_process";
import { BAD, DEAD, must, mustThrow, outcome, rng, same as sameAs, show, snap, walk } from "./walk.mjs";

// The verdict rests on the public interface. These two read the tables and add: no unit lost by the lists, no node
// lost, no list that never ends, and the proof that the shape "alloc-walk" really needs the walk.
export const INTERNALS = {
    /** Sizes of the free ranges, list by list from the lowest class up, or null if a list does not end. */
    freeLists(t) {
        const out = [], N = t._off.length;
        let k = 0;
        for (let i = 0; i < t._heads.length; i++) {
            if (t._heads[i] === 0) continue;
            const sizes = [];
            for (let b = t._heads[i]; b !== 0; b = t._fnext[b]) {
                if (++k > N || !(b > 0 && b < N)) return null;
                sizes.push(t._off[t._next[b]] - t._off[b]);
            }
            out.push(sizes);
        }
        return out;
    },
    /** Nodes that are no block, not spare and not worn out; -1 if the chain or the spare list does not end. */
    lostNodes(t) {
        const N = t._off.length, seen = new Uint8Array(N);
        let k = 0, lost = 0;
        for (let b = t._next[0]; b !== 0; b = t._next[b]) { if (++k > N || !(b > 0 && b < N)) return -1; seen[b] = 1; }
        k = 0;
        for (let n = t._spare; n !== 0; n = t._fnext[n]) { if (++k > N || !(n > 0 && n < N)) return -1; seen[n] = 1; }
        for (let n = 1; n < N; n++) if (seen[n] === 0 && t._tag[n] !== DEAD) lost++;
        return lost;
    },
};
/** Typed arrays that an instance must show to the snapshot. Fewer (private ones) = the snapshot is blind = red. */
export const MIN_TABLES = 8;
/** The same for own numbers. */
export const MIN_NUMBERS = 10;
/** Text of a stack overflow. Any other error out of a call at the limit comes from the module itself. */
export const OVERFLOW = "Maximum call stack size exceeded";

// ---- child processes ----
/** The environment without anything that changes node or the build under test behind its back. */
export function cleanEnv() {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^(NODE_|TLSF_)/.test(k)) delete env[k];
    return env;
}
/** At most `cap` jobs at a time. */
export function limiter(cap) {
    let busy = 0;
    const wait = [];
    const next = () => { if (busy < cap && wait.length > 0) { busy++; wait.shift()(); } };
    return (job) => new Promise((ok, no) => {
        wait.push(() => job().then(ok, no).finally(() => { busy--; next(); }));
        next();
    });
}
/** stdout of a node child. Any exit code but 0, a signal or a timeout rejects: never a verdict on half an output. */
export function runNode(args, seconds) {
    return new Promise((ok, no) => {
        const o = { env: cleanEnv(), timeout: seconds * 1000, killSignal: "SIGKILL", maxBuffer: 1 << 28 };
        const p = execFile(process.execPath, args, o, (e, out, err) => {
            if (e) no(new Error("child failed (" + (e.signal || e.code) + "): " + args.join(" ") + "\n"
                + String(err).slice(-2000)));
            else ok(out);
        });
        p.stdin.end();
    });
}

// ---- generic snapshot of an instance ----
/** Every own typed array and every own number or boolean. Throws if something of the instance could hide from it. */
export function snapshot(t) {
    const s = { ak: [], ar: [], ac: [], vk: [], vv: [] };
    for (const k of Reflect.ownKeys(t)) {
        const v = t[k];
        if (ArrayBuffer.isView(v)) { s.ak.push(k); s.ar.push(v); s.ac.push(v.slice()); }
        else if (typeof v === "number" || typeof v === "boolean") { s.vk.push(k); s.vv.push(v); }
        else throw new Error("SNAPSHOT cannot see into the own property " + String(k) + " (" + typeof v + ")");
    }
    if (s.ar.length < MIN_TABLES) {
        throw new Error("SNAPSHOT sees " + s.ar.length + " typed arrays, expected at least " + MIN_TABLES
            + ": it is blind");
    }
    const numbers = s.vv.filter((v) => typeof v === "number").length;
    if (numbers < MIN_NUMBERS) {
        throw new Error("SNAPSHOT sees " + numbers + " numbers, expected at least " + MIN_NUMBERS + ": it is blind");
    }
    return s;
}
/** Not for use at the stack limit (it is a call): stack-child.mjs has the same loops inline there. */
export function changedSince(t, s) {
    for (let k = 0; k < s.ar.length; k++) {
        if (t[s.ak[k]] !== s.ar[k]) return true;
        for (let i = 0; i < s.ac[k].length; i++) if (s.ar[k][i] !== s.ac[k][i]) return true;
    }
    for (let k = 0; k < s.vk.length; k++) if (!Object.is(t[s.vk[k]], s.vv[k])) return true;
    return false;
}

// ---- shadow model: valid calls only; offset, size and bytes of every live block are compared ----
// One unit = one byte of the driver's own buffer. Shares no code with the module and reads only the public interface.
let serial = 0;
export function stamp(u8, p, n) {
    const id = (++serial * 37) & 255;
    for (let i = 0; i < n; i++) u8[p + i] = id + i;
    return id;
}
function same(u8, m) {
    for (let i = 0; i < m.n; i++) if (u8[m.p + i] !== ((m.id + i) & 255)) return false;
    return true;
}
/** Free ranges between the live blocks of the model: how many, and the largest. */
function gaps(live, len) {
    let at = 0, count = 0, max = 0;
    for (const m of [...live.values()].sort((a, b) => a.p - b.p)) {
        if (m.p > at) { count++; if (m.p - at > max) max = m.p - at; }
        at = m.p + m.n;
    }
    if (len > at) { count++; if (len - at > max) max = len - at; }
    return { count, max };
}
/** The public numbers against the model; "" = they agree. */
function numbers(t, live, len, maxBlocks) {
    let used = 0;
    for (const m of live.values()) used += m.n;
    const want = { length: len, usedUnits: used, freeUnits: len - used, liveBlocks: live.size,
        freeBlocks: gaps(live, len).count, maxBlocks };
    for (const k of Object.keys(want)) if (t[k] !== want[k]) return k + " reads " + t[k] + ", the model has " + want[k];
    return "";
}
/**
 * c: { len, maxBlocks, live: Map handle -> { p, n, a, id }, first: handles to free first, seed, whole }.
 * whole = the last call was not cut, or it changed nothing: then the numbers and every refusal must be exact too.
 * Not whole: only what hands out a range in use, or loses what a live block holds, counts as damage.
 * Returns { bad: "" | wrong | overlap | throw | hang | refusal | number, eg, lost, lostNodes }.
 */
export function follow(t, u8, c) {
    const { len, maxBlocks, live, whole } = c;
    const r = rng(c.seed), out = { bad: "", eg: "", lost: 0, lostNodes: 0 };
    const fail = (bad, eg) => { out.bad = bad; out.eg = eg.slice(0, 160); return false; };
    const verify = (when) => {
        for (const [h, m] of live) {
            const p = t.offsetOf(h), n = t.sizeOf(h);
            if (p !== m.p || n !== m.n) return fail("wrong",
                when + ": handle at " + m.p + "+" + m.n + " now reads " + p + "+" + n);
            if (t.isLive(h) !== true) return fail("wrong", when + ": isLive denies the live block at " + m.p);
            if (!same(u8, m)) return fail("wrong", when + ": bytes of live block " + m.p + " changed");
        }
        if (whole) { const e = numbers(t, live, len, maxBlocks); if (e !== "") return fail("number", when + ": " + e); }
        return true;
    };
    const put = (h, n, a, when) => {
        if (h === -1 || h === -2) {
            if (!whole) return true;
            const g = gaps(live, len).max;
            if (h === -2 && live.size < maxBlocks) return fail("refusal",
                when + " -> -2 with " + live.size + " live blocks");
            if (h === -1 && (a === 1 ? g >= n : g >= 2 * (n + a))) return fail("refusal",
                when + " -> -1 with a free range of " + g);
            return true;
        }
        if (!(h > 0)) return fail("overlap", when + " -> odd handle " + h);
        if (live.has(h)) return fail("overlap", when + " -> a handle that is already live");
        const p = t.offsetOf(h), s = t.sizeOf(h);
        if (!(p >= 0) || p + n > len || p % a !== 0) return fail("overlap", when + " -> bad offset " + p);
        if (s !== n) return fail("overlap", when + " -> size " + s + " for " + n);
        for (const m of live.values()) {
            if (p < m.p + m.n && m.p < p + n) return fail("overlap",
                when + " -> " + p + "+" + n + " overlaps live " + m.p + "+" + m.n);
        }
        live.set(h, { p, n, a, id: stamp(u8, p, n) });
        return true;
    };
    // A damaged list can be a ring, and the walk in alloc would then never return.
    const ends = () => whole || INTERNALS.freeLists(t) !== null || fail("hang", "a free list does not end");
    try {
        if (!verify("right after")) return out;
        for (const h of c.first) if (live.has(h)) { live.delete(h); t.free(h); if (!verify("after free")) return out; }
        for (let i = 0; i < 160; i++) {
            const x = r(), keys = [...live.keys()], n = 1 + ((r() * (x < 0.2 ? 240 : 96)) | 0);
            if (x < 0.50 || keys.length === 0) {
                if (!ends() || !put(t.alloc(n), n, 1, "alloc(" + n + ")")) return out;
            } else if (x < 0.62) {
                const a = 1 + (r() * 60 | 0);
                if (!put(t.allocAligned(n, a), n, a, "allocAligned")) return out;
            } else { const h = keys[(r() * keys.length) | 0]; live.delete(h); t.free(h); }
            if ((i & 7) === 7 && !verify("fuzz step " + i)) return out;
        }
        if (!verify("fuzz end")) return out;
        for (const h of [...live.keys()]) { live.delete(h); t.free(h); }
        const e = numbers(t, live, len, maxBlocks);
        if (whole && e !== "") { fail("number", "all freed: " + e); return out; }
        if (whole) { // by the public interface alone: one range again, nothing lost
            const h = t.alloc(len);
            if (!(h > 0) || t.offsetOf(h) !== 0 || t.sizeOf(h) !== len) {
                fail("refusal", "all freed: alloc(length) -> " + h);
                return out;
            }
            t.free(h);
        }
        const lists = INTERNALS.freeLists(t), nodes = INTERNALS.lostNodes(t);
        if (lists === null || nodes < 0) { fail("hang", "a list or the block chain does not end"); return out; }
        out.lost = len - lists.flat().reduce((a, b) => a + b, 0);
        out.lostNodes = nodes;
    } catch (e) {
        fail("throw", e.constructor.name + ": " + e.message);
    }
    return out;
}

// ---- after a reset() that was cut half way: _mask is 0 ----
/** Every call that must be refused then: [text, function]. hs: handles, live and ended. */
function* refused(t, hs) {
    const len = t._length;
    yield ["alloc(1)", () => t.alloc(1)];
    yield ["alloc(length)", () => t.alloc(len)];
    yield ["allocAligned(1, 1)", () => t.allocAligned(1, 1)];
    yield ["allocAligned(8, 64)", () => t.allocAligned(8, 64)];
    for (const n of [len, len + 300, len - 1]) yield ["grow(" + n + ")", () => t.grow(n)];
    for (const m of ["free", "offsetOf", "sizeOf"]) for (const h of hs) yield [m + "(" + h + ")", () => t[m](h)];
    for (const { name, value: v } of BAD) {
        for (const m of ["alloc", "free", "offsetOf", "sizeOf", "grow"]) yield [m + "(" + name + ")", () => t[m](v)];
        yield ["allocAligned(" + name + ", 8)", () => t.allocAligned(v, 8)];
        yield ["allocAligned(8, " + name + ")", () => t.allocAligned(8, v)];
    }
}
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
/** same() of walk.mjs, but a table of 40,000 nodes is first compared in one piece; only a difference is looked up. */
function kept(t, before, id, what) {
    let equal = Reflect.ownKeys(t).length === before.size;
    for (const [k, a] of before) {
        const b = t[k], view = ArrayBuffer.isView(a);
        if (view ? !(b instanceof a.constructor) || !bytes(a).equals(bytes(b)) : !Object.is(a, b)) equal = false;
    }
    if (!equal) sameAs(t, before, id, what);
    must(equal, id, what + " changed something");
}
/**
 * Row id for instance a, whose reset() was cut half way: every call names reset() and changes nothing, isLive() and the
 * six numbers answer, and the next reset() repairs it. hs: some of its handles, live and ended. maxBlocks: its limit.
 */
export function afterCutReset(a, id, hs, maxBlocks) {
    const cut = snap(a), len = a._length;
    let calls = 0;
    for (const [what, fn] of refused(a, hs)) {
        const e = mustThrow(fn, Error, id, what + " after a cut reset()");
        must(e.message.includes("reset()"), id, what + " after a cut reset() does not name reset(): " + e.message);
        kept(a, cut, id, what + " after a cut reset()");
        calls++;
    }
    must(calls > 200, id, "only " + calls + " calls were tried");
    for (const [name, v] of [...hs.map((h) => [h, h]), ...BAD.map((b) => [b.name, b.value])]) {
        const { value, err } = outcome(() => a.isLive(v));
        must(err === null && value === false, id, "isLive(" + name + ") after a cut reset() gave " + (err ?
            err.name + ": " + err.message : show(value)) + ", want false");
    }
    const want = { length: len, usedUnits: len, freeUnits: 0, liveBlocks: 0, freeBlocks: 0, maxBlocks: 0 };
    for (const k of Object.keys(want)) {
        const { value, err } = outcome(() => a[k]);
        must(err === null && value === want[k], id, k + " after a cut reset() gave " + (err ? err.name + ": " +
            err.message : show(value)) + ", want " + want[k]);
    }

    const { err } = outcome(() => a.reset());
    must(err === null, id, "the next reset() threw " + err?.message);
    const s = walk(a, id);
    must(s.live === 0 && s.free === 1 && s.units === len && a.maxBlocks === maxBlocks, id, "the next reset() left " +
        s.live + " live blocks, " + s.free + " free ranges, " + s.units + " units, maxBlocks " + a.maxBlocks);
    for (const h of hs) must(a.isLive(h) === false, id, "handle " + h + " from before is live after the reset()");
    serves(a, id, new Set(hs), len);
}
/** 300 random valid calls, with the structure check after each. No handle of `old` may come back. */
function serves(a, id, old, len) {
    const seed = 505, r = rng(seed), live = [];
    let made = 0;
    for (let i = 0; i < 300; i++) {
        const when = "seed " + seed + ", call " + i + " after the repair";
        if (live.length === 0 || (live.length < 12 && r() < 0.6)) {
            const n = 1 + r(300), h = r() < 0.3 ? a.allocAligned(n, 1 + r(64)) : a.alloc(n);
            must(h > 0 || h === -1, id, when + ": answer " + show(h));
            must(!old.has(h), id, when + ": handle " + h + " from before the reset() came back");
            if (h > 0) {
                must(a.sizeOf(h) === n, id, when + ": size " + a.sizeOf(h) + ", want " + n);
                live.push(h);
                made++;
            }
        } else a.free(live.splice(r(live.length), 1)[0]);
        walk(a, id);
    }
    must(made > 50, id, "only " + made + " blocks were made after the repair");
    for (const h of live) a.free(h);
    const h = a.alloc(len);
    must(h > 0 && a.offsetOf(h) === 0, id, "the whole range is not free after the repair: alloc(" + len + ") is " +
        show(h));
}
