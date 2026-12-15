// draft-check.mjs -- the ONLY check the draft has. node draft-check.mjs [seed]
// Oracle is independent of the allocator's geometry: it tracks live [offset, offset + n) payload
// ranges itself, stamps each payload with a byte pattern, and verifies the pattern on free. Any
// overlap (two live blocks sharing bytes) corrupts a stamp and fails. _walk() checks structure.
import { TlsfDraft } from './Tlsf.draft.js';

let seed = Number(process.argv[2] || 12345) >>> 0;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

const BYTES = 1 << 20;
const t = new TlsfDraft(BYTES);
const u8 = new Uint8Array(t.buffer);
const live = [];                 // { p, n, stamp }
let ops = 0, fails = 0, nils = 0;
const fail = (m) => { fails++; if (fails < 5) console.log('FAIL ' + m); };

for (let round = 0; round < 200000; round++) {
    if (live.length === 0 || rnd() < 0.55) {
        // Mixed sizes: mostly small, sometimes large (exercises both mapping branches + splitting).
        const n = rnd() < 0.9 ? 1 + ((rnd() * 200) | 0) : 1 + ((rnd() * 40000) | 0);
        const p = t.alloc(n);
        if (p === -1) { nils++; continue; }
        if ((p & 7) !== 0) fail('unaligned ' + p);
        if (p < 8 || p + n > BYTES) fail('out of heap ' + p + '+' + n);
        if (t.usableSize(p) < n) fail('usableSize ' + t.usableSize(p) + ' < ' + n);
        const stamp = (round * 31 + 7) & 255;
        u8.fill(stamp, p, p + n);
        live.push({ p, n, stamp });
    } else {
        const k = (rnd() * live.length) | 0;
        const { p, n, stamp } = live[k];
        for (let i = p; i < p + n; i++) if (u8[i] !== stamp) { fail('stamp overwritten at ' + i + ' (overlap)'); break; }
        t.free(p);
        live[k] = live[live.length - 1]; live.pop();
    }
    ops++;
    if ((round & 1023) === 0) { try { t._walk(); } catch (e) { fail(e.message); } }
}
// Double free must throw.
const q = t.alloc(64); t.free(q);
let threw = false; try { t.free(q); } catch { threw = true; }
if (!threw) fail('double free not detected');
// Free everything: coalescing must give back ONE block spanning the heap.
for (const { p } of live) t.free(p);
const w = t._walk();
if (w.blocks !== 1 || w.free !== 1 || w.freeBytes !== BYTES) fail('after free-all: ' + JSON.stringify(w));
// Exhaustion fails closed: -1, never a throw.
if (t.alloc(BYTES) !== -1) fail('alloc(BYTES) should be -1 (header does not fit)');
console.log('ops ' + ops + ', alloc -1 (heap full) ' + nils + ', final ' + JSON.stringify(w));
console.log(fails ? 'draft-check: ' + fails + ' FAILED' : 'draft-check: ok');
process.exitCode = fails ? 1 : 0;
