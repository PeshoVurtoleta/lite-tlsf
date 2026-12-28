/**
 * kernels.mjs -- one seeded stream of requests, and the step that plays it on the real allocator (or on first fit).
 * The stream never looks at an answer, so two allocators with the same seed get the same requests.
 * nextOp, applyOp and step allocate nothing; growWorld makes the larger buffer and is the caller's cold path.
 * MIT (c) Zahary Shinikchiev
 */
import { PER_VERTEX, upload } from "./meshes.mjs";

export const ALLOC = 1, ALIGNED = 2, FREE = 3;
/** Fields of stream.op. */
export const KIND = 0, SLOT = 1, SIZE = 2, ALIGN = 3;
const STRIDES = new Int32Array([2, 3, 4, 6, 12, 16, 24, 100]);

/**
 * slots = things the program may own at one time; sizes are least + 1 .. least + 2^sizeBits, small ones more often.
 * plain = true: no aligned requests. The places where they would be ask for the same size without an alignment, so the
 * slots, the sizes and the order of taking and freeing are those of the stream with the same seed.
 */
export function createStream(seed, slots, sizeBits, least = 0, plain = false) {
    if (!Number.isInteger(seed) || seed < 1) throw new RangeError("[demo] seed must be a whole number above 0");
    return { rng: new Int32Array([seed]), owned: new Uint8Array(slots), sizeBits, least, plain, op: new Int32Array(4),
        hash: new Int32Array(1) };
}

/** 0 .. 2^30 - 1 (xorshift32). */
function rand(st) {
    let x = st.rng[0];
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    st.rng[0] = x;
    return x >>> 2;
}

export function nextOp(st) {
    const op = st.op;
    const slot = rand(st) % st.owned.length;
    op[SLOT] = slot;
    op[SIZE] = 0;
    op[ALIGN] = 0;
    if (st.owned[slot] === 1) {
        st.owned[slot] = 0;
        op[KIND] = FREE;
    } else {
        st.owned[slot] = 1;
        op[KIND] = ALLOC;
        op[SIZE] = st.least + 1 + rand(st) % (2 << (rand(st) % st.sizeBits));
        if ((rand(st) & 7) === 0) {
            const align = STRIDES[rand(st) & 7]; // drawn in a plain stream too: every later draw depends on it
            if (!st.plain) {
                op[KIND] = ALIGNED;
                op[ALIGN] = align;
            }
        }
    }
    const seen = Math.imul(st.hash[0] ^ (op[KIND] + 4 * slot), 0x01000193);
    st.hash[0] = seen ^ Math.imul(op[SIZE] + 1, 0x9E3779B1) ^ op[ALIGN];
}

/** withData: also keep the bytes of the range, as a graphics buffer would, and upload a mesh into every new block. */
export function createWorld(pool, stream, withData) {
    const slots = stream.owned.length;
    return {
        pool, stream,
        handles: new Int32Array(slots), // 0: the request was refused, or nothing is owned
        meshes: new Int32Array(slots), // seed of the mesh in the slot
        counts: new Int32Array(3), // steps, answers -1, answers -2
        answer: new Int32Array(1), // of the last alloc
        data: withData ? new Int16Array(pool.length * PER_VERTEX) : null,
    };
}

export function applyOp(w) {
    const op = w.stream.op, slot = op[SLOT], pool = w.pool;
    w.counts[0]++;
    if (op[KIND] === FREE) {
        const old = w.handles[slot];
        w.handles[slot] = 0;
        if (old !== 0) pool.free(old);
        return;
    }
    const h = op[KIND] === ALLOC ? pool.alloc(op[SIZE]) : pool.allocAligned(op[SIZE], op[ALIGN]);
    w.answer[0] = h;
    if (h > 0) {
        w.handles[slot] = h;
        w.meshes[slot] = w.counts[0];
        if (w.data !== null) upload(w.data, pool.offsetOf(h), op[SIZE], w.counts[0]);
    } else if (h === -1) {
        w.counts[1]++;
    } else if (h === -2) {
        w.counts[2]++;
    } else {
        throw new Error("[demo] alloc answered " + String(h));
    }
}

export function step(w) {
    nextOp(w.stream);
    applyOp(w);
}

/** Longer range: first the larger buffer and the copy, then grow(). Nothing moves inside the range. */
export function growWorld(w, newLength) {
    if (w.data !== null) {
        const larger = new Int16Array(newLength * PER_VERTEX);
        larger.set(w.data);
        w.data = larger;
    }
    w.pool.grow(newLength);
}
