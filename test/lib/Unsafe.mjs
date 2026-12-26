// A control for the tests, not the engine: the same interface, but its methods call helpers after their first store.
// A stack overflow or a timeout in such a helper leaves it half changed. The tests of cut calls must find that here.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
export const NO_SPACE = -1;
export const NO_BLOCKS = -2;
const HANDLE_BITS = 30;
export const MAX_LENGTH = 1073741823;
const MIN_REST = 1; // smallest rest that is split off, in units
const ROWS = 27; // class rows for sizes up to 2^30: the table never has to grow

function mapClass(size) {
    if (size < 32) return size;
    const f = 31 - Math.clz32(size);
    return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);
}
function throwStale(op, h) { throw new RangeError("lite-tlsf control: " + op + ": not a live handle: " + String(h)); }
function throwArg(what, v) { throw new RangeError("lite-tlsf control: bad " + what + ": " + String(v)); }
function throwBusy() { throw new Error("lite-tlsf control: busy"); }
function isCount(v) { return typeof v === "number" && (v | 0) === v && v >= 1 && v <= 1073741823; }

export class RangeAllocator {
    constructor(length, maxBlocks) {
        if (length !== 0 && !isCount(length)) throwArg("length", length);
        if (!isCount(maxBlocks) || maxBlocks > 524287) throwArg("maxBlocks", maxBlocks);
        const nodes = 2 * maxBlocks + 2;
        this._maxBlocks = maxBlocks;
        this._length = length;
        this._nodes = nodes;
        const ib = 32 - Math.clz32(nodes - 1);
        this._ib = ib;
        this._mask = (1 << ib) - 1;
        this._genBits = HANDLE_BITS - ib;
        this._maxGen = (1 << this._genBits) - 1;
        this._retire = true;
        this._fifo = false;
        this._busy = false;

        this._off = new Int32Array(nodes);
        this._prev = new Int32Array(nodes);
        this._next = new Int32Array(nodes);
        this._fprev = new Int32Array(nodes); // free-list link; the alignment of a live block
        this._fnext = new Int32Array(nodes); // free-list link of a free block, or spare-list link
        this._tag = new Int32Array(nodes);
        for (let i = 1; i < nodes; i++) this._tag[i] = ~((1 << ib) | i);

        this._heads = new Int32Array(ROWS * 32);
        this._sl = new Int32Array(ROWS);
        this.reset();
    }

    /** O(nodes), cold. Keeps the current length. Every live handle dies as in free(). */
    reset() {
        if (this._busy) throwBusy();
        const N = this._nodes;
        this._heads.fill(0);
        this._sl.fill(0);
        this._fl = 0;
        this._liveBlocks = 0;
        this._freeBlocks = 0;
        this._freeUnits = 0;
        this._spare = 0;
        this._spareTail = 0;
        this._spares = 0;
        this._worn = 0;
        for (let i = 1; i < N; i++) if (this._tag[i] >= 0) this._kill(i);
        for (let i = N - 1; i > 1; i--) this._give(i);
        this._off[0] = this._length;
        if (this._length === 0) {
            this._prev[0] = 0;
            this._next[0] = 0;
            this._give(1);
            return;
        }
        this._prev[0] = 1;
        this._next[0] = 1;
        this._off[1] = 0;
        this._prev[1] = 0;
        this._next[1] = 0;
        this._insert(1, this._length);
    }

    /** Size of block n. Read it BEFORE off[] or pnext[] around n changes. */
    _size(n) { return this._off[this._next[n]] - this._off[n]; }

    // --- nodes -------------------------------------------------------------------------------
    /** Take a spare node. The caller has checked spares > 0. */
    _take() {
        const n = this._spare;
        const next = this._fnext[n];
        this._spare = next;
        if (next === 0) this._spareTail = 0;
        this._spares--;
        return n;
    }

    _give(n) {
        if (this._tag[n] === -2147483648) { this._worn++; return; }
        if (this._fifo) {
            this._fnext[n] = 0;
            if (this._spareTail !== 0) this._fnext[this._spareTail] = n;
            else this._spare = n;
            this._spareTail = n;
        } else {
            this._fnext[n] = this._spare;
            if (this._spare === 0) this._spareTail = n;
            this._spare = n;
        }
        this._spares++;
    }

    /** End the life of node n's current handle and store the next one. */
    _kill(n) {
        const h = this._tag[n];
        if ((h >>> this._ib) !== this._maxGen) this._tag[n] = ~(h + this._mask + 1);
        else this._tag[n] = this._retire ? -2147483648 : ~((this._mask + 1) | n);
    }

    // --- free lists --------------------------------------------------------------------------
    _insert(n, size) {
        const i = mapClass(size);
        const fl = i >>> 5;
        const next = this._heads[i];
        this._fnext[n] = next;
        this._fprev[n] = 0;
        if (next !== 0) this._fprev[next] = n;
        this._heads[i] = n;
        this._sl[fl] |= 1 << i;
        this._fl |= 1 << fl;
        this._freeBlocks++;
        this._freeUnits += size;
    }

    _remove(n, size) {
        const next = this._fnext[n];
        const prev = this._fprev[n];
        if (next !== 0) this._fprev[next] = prev;
        if (prev !== 0) {
            this._fnext[prev] = next;
        } else {
            const i = mapClass(size);
            this._heads[i] = next;
            if (next === 0) {
                const fl = i >>> 5;
                if ((this._sl[fl] &= ~(1 << i)) === 0) this._fl &= ~(1 << fl);
            }
        }
        this._freeBlocks--;
        this._freeUnits -= size;
    }

    /** A free block >= size, or 0. The head of the own class, then the next class that is not empty. */
    _find(size) {
        if (size > this._length) return 0;
        const idx = mapClass(size);
        const head = this._heads[idx];
        if (head !== 0 && this._size(head) >= size) return head;
        const next = idx + 1;
        let fl = next >>> 5;
        if (fl >= ROWS) return 0;
        let sl = this._sl[fl] & (-1 << next);
        if (sl === 0) {
            const fm = this._fl & (-1 << (fl + 1));
            if (fm === 0) return 0;
            fl = 31 - Math.clz32(fm & -fm);
            sl = this._sl[fl];
        }
        return this._heads[(fl << 5) + (31 - Math.clz32(sl & -sl))];
    }

    /** Head of the highest non-empty class, or 0. */
    _top() {
        if (this._fl === 0) return 0;
        const fl = 31 - Math.clz32(this._fl);
        return this._heads[(fl << 5) + (31 - Math.clz32(this._sl[fl]))];
    }

    // --- allocation --------------------------------------------------------------------------
    /** Cut [gap][size][rest] out of free block f. Checks the node budget BEFORE it changes anything. */
    _carve(f, gap, size, align) {
        const o = this._off[f];
        const fs = this._size(f);
        let rest = fs - gap - size;
        if (rest < MIN_REST) { size += rest; rest = 0; }
        let need = 0;
        if (gap !== 0) need++;
        if (rest !== 0) need++;
        if (need === 0 && this._tag[f] === -2147483648) need = 1; // a retired node cannot carry a live block
        if (need > this._spares) return -2;

        this._remove(f, fs);
        let x = f;
        if (need !== 0) {
            x = this._take();
            let left = this._prev[f];
            let right = this._next[f];
            if (rest !== 0) {
                if (gap !== 0) {
                    const g = this._take();
                    this._off[g] = o;
                    this._prev[g] = left;
                    this._next[g] = x;
                    this._next[left] = g;
                    this._insert(g, gap);
                    left = g;
                } else {
                    this._next[left] = x;
                }
                this._off[f] = o + gap + size;
                this._prev[f] = x;
                this._insert(f, rest);
                right = f;
            } else {
                if (gap !== 0) {
                    this._next[f] = x;
                    this._insert(f, gap);
                    left = f;
                } else {
                    this._next[left] = x;
                    this._give(f); // counts it as retired
                }
                this._prev[right] = x;
            }
            this._prev[x] = left;
            this._next[x] = right;
        }
        this._off[x] = o + gap;
        this._fprev[x] = align;
        this._liveBlocks++;
        return (this._tag[x] = ~this._tag[x]);
    }

    /** Rest of the own class, behind the head that _find looked at. Runs only after _find failed. */
    _late(n) {
        if (n <= this._freeUnits) {
            const head = this._heads[mapClass(n)];
            for (let b = head === 0 ? 0 : this._fnext[head]; b !== 0; b = this._fnext[b]) {
                if (this._size(b) >= n) return this._carve(b, 0, n, 1);
            }
        }
        return -1;
    }

    alloc(n) {
        if (this._busy) throwBusy();
        if (!isCount(n)) throwArg("size", n);
        if (this._liveBlocks >= this._maxBlocks) return -2;
        const f = this._find(n);
        if (f === 0) return this._late(n);
        return this._carve(f, 0, n, 1);
    }

    /** align: any whole number of units, 1 .. MAX_LENGTH. */
    allocAligned(n, align) {
        if (this._busy) throwBusy();
        if (!isCount(n)) throwArg("size", n);
        if (!isCount(align)) throwArg("align", align);
        if (this._liveBlocks >= this._maxBlocks) return -2;
        let f = this._find(n + align - 1); // the gap is at most align - 1
        if (f === 0) f = this._top();
        if (f === 0) return -1;
        const over = this._off[f] % align;
        const gap = over === 0 ? 0 : align - over;
        if (this._size(f) < n + gap) return -1;
        return this._carve(f, gap, n, align);
    }

    /** Node index of a live handle; throws otherwise. */
    _node(op, h) {
        if (typeof h !== "number" || h <= 0) throwStale(op, h);
        const x = h & this._mask;
        if (this._tag[x] !== h) throwStale(op, h);
        return x;
    }

    free(h) {
        if (this._busy) throwBusy();
        const x = this._node("free", h);
        this._kill(x);
        this._liveBlocks--;
        const size = this._size(x);
        const pv = this._prev[x];
        const nx = this._next[x];
        const prevFree = this._tag[pv] < 0;
        const nextFree = this._tag[nx] < 0;
        if (prevFree) {
            const ps = this._size(pv);
            let total = ps + size;
            let after = nx;
            this._remove(pv, ps);
            if (nextFree) {
                const ns = this._size(nx);
                total += ns;
                after = this._next[nx];
                this._remove(nx, ns);
                this._give(nx);
            }
            this._give(x);
            this._next[pv] = after;
            this._prev[after] = pv;
            this._insert(pv, total);
        } else if (nextFree) {
            const ns = this._size(nx);
            this._remove(nx, ns);
            this._off[nx] = this._off[x];
            this._prev[nx] = pv;
            this._next[pv] = nx;
            this._give(x);
            this._insert(nx, ns + size);
        } else {
            this._insert(x, size);
        }
    }

    // --- the range ---------------------------------------------------------------------------
    /** Extend the range. Moves nothing. */
    grow(newLength) {
        if (this._busy) throwBusy();
        if (!isCount(newLength) || newLength < this._length) throwArg("length", newLength);
        const d = newLength - this._length;
        if (d === 0) return;
        const last = this._prev[0];
        if (this._tag[last] < 0) {
            const s = this._size(last);
            this._remove(last, s);
            this._off[0] = newLength;
            this._insert(last, s + d);
        } else {
            if (this._spares === 0) return -2;
            const r = this._take();
            this._off[r] = this._length;
            this._prev[r] = last;
            this._next[r] = 0;
            this._next[last] = r;
            this._prev[0] = r;
            this._off[0] = newLength;
            this._insert(r, d);
        }
        this._length = newLength;
        return;
    }

    get length() { return this._length; }
    get freeUnits() { return this._freeUnits; }
    get liveBlocks() { return this._liveBlocks; }
    get freeBlocks() { return this._freeBlocks; }
    get maxBlocks() { return this._maxBlocks; }
    get usedUnits() { return this._length - this._freeUnits; }

    isLive(h) { return typeof h === "number" && (h | 0) === h && h > 0 && this._tag[h & this._mask] === h; }

    offsetOf(h) { return this._off[this._node("offsetOf", h)]; }
    sizeOf(h) { return this._size(this._node("sizeOf", h)); }
}
