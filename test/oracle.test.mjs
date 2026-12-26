// Most other tests rely on the structure check walk(), so each of its complaints is shown to fire here: a healthy
// instance, one kind of damage written straight into its fields, and the complaint that must follow.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { RangeAllocator, walk } from "./lib/subject.mjs";
import { DEAD, must, nodeOf, outcome, rng } from "./lib/walk.mjs";

/**
 * Blocks of 64 units: a (free), b, c (free), d, e, then one free range to the end. The list of their class is c -> a.
 * limit 12, so 26 nodes. s1, s2 are the first two spare nodes, sLast the last one.
 */
function five() {
    const t = new RangeAllocator(4096, 12);
    const h = [t.alloc(64), t.alloc(64), t.alloc(64), t.alloc(64), t.alloc(64)];
    const [a, b, c, d, e] = h.map((x) => nodeOf(t, x));
    t.free(h[0]); t.free(h[2]);
    let sLast = t._spare;
    for (let k = 0; t._fnext[sLast] !== 0 && k < 26; k++) sLast = t._fnext[sLast];
    return { t, a, b, c, d, e, tail: t._prev[0], s1: t._spare, s2: t._fnext[t._spare], sLast };
}

/** Puts node n at the head of list i, tables and bits only. Sizes 10, 64 and 100 belong in lists 10, 64 and 82. */
function list(t, n, i) {
    const next = t._heads[i];
    t._fprev[n] = 0; t._fnext[n] = next;
    if (next !== 0) t._fprev[next] = n;
    t._heads[i] = n; t._sl[i >>> 5] |= 1 << i; t._fl |= 1 << (i >>> 5);
}

/** The healthy instance, then the damage; walk() must name it. `want` is matched against its own message. */
function fires(id, title, want, damage) {
    const s = five();
    clean(id, s.t, "the set-up");
    damage(s);
    complains(id, s.t, title, want);
}
function clean(id, t, what) {
    const { err } = outcome(() => walk(t));
    must(err === null, id, what + " is not clean: " + err?.message);
}
function complains(id, t, title, want) {
    const { err } = outcome(() => walk(t));
    must(err !== null, id, "the check accepts " + title);
    must(err.name === "Found", id, "the check crashed on " + title + ": " + err.stack);
    must(want.test(err.message), id, "the check reports " + title + " as '" + err.message + "', want " + want);
}

test("W01 the check reports a sentinel that looks live or free", () => {
    for (const tag of [-5, 5, DEAD]) {
        fires("W01", "a sentinel with the tag " + tag, /sentinel tag/, ({ t }) => { t._tag[0] = tag; });
    }
});

test("W02 the check reports a length that is not the end of the last block", () => {
    fires("W02", "a wrong length", /sentinel offset/, ({ t }) => { t._length += 5; });
});

test("W03 the check reports a spare list that leaves the table or runs in a circle", () => {
    fires("W03", "a spare list that leaves the table", /spare list broken/, ({ t, sLast }) => {
        t._fnext[sLast] = 999;
    });
    fires("W03", "a spare list in a circle", /spare list broken/, ({ t, sLast, s1 }) => { t._fnext[sLast] = s1; });
});

test("W04 the check reports a spare node with a live handle", () => {
    fires("W04", "a live spare node", /spare node \d+ has a live handle/, ({ t, s1 }) => { t._tag[s1] = ~t._tag[s1]; });
});

test("W07 the check reports a node that is both a block and a spare", () => {
    // 10 units are cut off d and given to a node that stays in the spare list; everything else is made to fit.
    fires("W07", "a spare node in the block chain", /block chain broken/, ({ t, d, e, sLast: s }) => {
        t._off[s] = t._off[e] - 10;
        t._next[d] = s; t._prev[s] = d; t._next[s] = e; t._prev[e] = s;
        list(t, s, 10); t._freeBlocks++; t._freeUnits += 10;
    });
});

test("W08 the check reports a wrong back link between blocks", () => {
    fires("W08", "a wrong back link", /block back link wrong/, ({ t, d }) => { t._prev[d] = 0; });
});

test("W09 the check reports a loss of units before the first block", () => {
    fires("W09", "a first block at 3", /first block starts at 3/, ({ t, a }) => { t._off[a] = 3; });
});

test("W10 the check reports a block of size 0", () => {
    fires("W10", "a block of size 0", /has size 0/, ({ t, d, e }) => { t._off[e] = t._off[d]; });
});

test("W11 the check reports a live handle that names another node", () => {
    fires("W11", "the handle of another node", /handle of live block/, ({ t, d, e }) => { t._tag[d] = t._tag[e]; });
});

test("W13 the check reports two free blocks side by side", () => {
    fires("W13", "two free blocks side by side", /two free blocks side by side/, ({ t, d }) => {
        t._tag[d] = ~t._tag[d]; t._liveBlocks--;
        list(t, d, 64); t._freeBlocks++; t._freeUnits += 64;
    });
});

test("W14 the check reports a sentinel that misses the last block", () => {
    fires("W14", "a sentinel that names another last block", /as the last block/, ({ t, d }) => { t._prev[0] = d; });
});

test("W15 the check reports a wrong live count", () => {
    fires("W15", "one live block too many", /live blocks, the counter/, ({ t }) => { t._liveBlocks++; });
});

test("W16 the check reports a wrong free-block count", () => {
    fires("W16", "one free block too many", /free blocks, the counter/, ({ t }) => { t._freeBlocks++; });
});

test("W17 the check reports a wrong free-unit count", () => {
    fires("W17", "one free unit too many", /free units, the counter/, ({ t }) => { t._freeUnits++; });
});

test("W18 the check reports a row bit above the last row", () => {
    fires("W18", "a row bit above the last row", /_fl has a bit above row/, ({ t }) => { t._fl |= 1 << t._sl.length; });
});

test("W19 the check reports a list bit without a list", () => {
    fires("W19", "a list bit without a list", /_sl is wrong at class 5/, ({ t }) => {
        t._sl[0] |= 1 << 5; t._fl |= 1;
    });
});

test("W20 the check reports a row bit without a list bit", () => {
    fires("W20", "a row bit without a list bit", /_fl is wrong at row 4/, ({ t }) => { t._fl |= 1 << 4; });
});

test("W21 the check reports a live block in a free list", () => {
    fires("W21", "a live block in a free list", /not an unlisted free block/, ({ t, c, d }) => {
        t._fnext[c] = d; t._fnext[d] = 0; t._fprev[d] = c;
    });
});

test("W22 the check reports a wrong back link in a free list", () => {
    fires("W22", "a wrong back link in a list", /free list back link wrong/, ({ t, a }) => { t._fprev[a] = 0; });
});

test("W23 the check reports a free block in the list of another size", () => {
    fires("W23", "3,776 units in the list of 100", /3776 units is in the list of class 82/, ({ t, tail }) => {
        const i = t._heads.indexOf(tail); // it is alone in its list, and the list alone in its row
        t._heads[i] = 0; t._sl[i >>> 5] = 0; t._fl &= ~(1 << (i >>> 5));
        list(t, tail, 82);
    });
});

test("W24 the check reports a free block in no list", () => {
    fires("W24", "a free block in no list", /2 of 3 free blocks/, ({ t, c }) => { t._fnext[c] = 0; });
});

test("W25 the check reports a node in no list and no block", () => {
    fires("W25", "a lost node", /is lost/, ({ t, s2 }) => { t._spare = s2; });
    const { t, s1, s2 } = five(); // a worn-out node may be nowhere
    t._spare = s2; t._tag[s1] = DEAD; t._worn = 1; t._maxBlocks = 11;
    clean("W25", t, "a worn-out node in no list");
});

test("W26 the check reports a stored next handle that names another node", () => {
    fires("W26", "a next handle of another node", /next handle of node/, ({ t, s1, s2 }) => {
        t._tag[s1] = t._tag[s2];
    });
});

test("W27 the check reports a _worn that is not the number of all DEAD tags", () => {
    fires("W27", "a worn-out node too many", /0 worn-out nodes, the counter says 1/, ({ t }) => { t._worn++; });
    const { t, a, s1, s2 } = five(); // one that still carries a free range counts too, beside one that is nowhere
    t._tag[a] = DEAD; t._spare = s2; t._tag[s1] = DEAD; t._worn = 2; t._maxBlocks = 11;
    clean("W27", t, "a worn-out node with a free range");
    t._worn = 1;
    complains("W27", t, "a worn-out node with a free range that is not counted",
        /2 worn-out nodes, the counter says 1/);
});

test("W28 the check reports a wrong _maxBlocks, and more live blocks than that", () => {
    fires("W28", "a limit too low", /_maxBlocks is 11, want 12/, ({ t }) => { t._maxBlocks--; });
    // rounded up: 1, 2, 3 worn-out nodes cost 1, 1, 2 blocks
    for (const [dead, limit] of [[1, 11], [2, 11], [3, 10]]) {
        const { t, a, c, tail } = five();
        for (const n of [a, c, tail].slice(0, dead)) t._tag[n] = DEAD;
        t._worn = dead; t._maxBlocks = limit;
        clean("W28", t, dead + " worn-out nodes with the limit " + limit);
        t._maxBlocks = limit + 1;
        complains("W28", t, "the limit " + (limit + 1) + " with " + dead + " worn-out nodes", /_maxBlocks is/);
    }
    const t = new RangeAllocator(100, 3); // 3 live blocks at the limit 3; then a spare node is worn out
    t.alloc(1); t.alloc(1); t.alloc(1);
    clean("W28", t, "an instance at its limit");
    const s = t._spare;
    t._spare = t._fnext[s]; t._tag[s] = DEAD; t._worn = 1; t._maxBlocks = 2;
    complains("W28", t, "3 live blocks at the limit 2", /3 live blocks are more than the limit 2/);
});

test("W29 the check reports a DEAD node in the spare list", () => {
    fires("W29", "a worn-out spare node", /spare node \d+ is worn out/, ({ t, s1 }) => {
        t._tag[s1] = DEAD; t._worn = 1; t._maxBlocks = 11;
    });
});

// The other side of all rows above: no complaint without damage.
test("W00 the check is silent after each of 6,000 random valid calls", () => {
    const seen = { alloc: 0, aligned: 0, refused: 0, free: 0, grow: 0, reset: 0 };
    for (let seed = 1; seed <= 20; seed++) {
        const r = rng(seed), limit = 1 + r(20), t = new RangeAllocator(seed % 5 === 0 ? 0 : 1 + r(3000), limit);
        let live = [], last = "constructor";
        for (let k = 0; k <= 300; k++) {
            const { err } = outcome(() => walk(t));
            must(err === null, "W00", "seed " + seed + ", call " + k + ", after " + last + ": " + err?.message);
            const w = r(100);
            if (w < 50 || live.length === 0) {
                const size = 1 + r(r(4) === 0 ? 400 : 40), align = 1 + r(60);
                last = w < 25 ? "alloc(" + size + ")" : "allocAligned(" + size + ", " + align + ")";
                const h = w < 25 ? t.alloc(size) : t.allocAligned(size, align);
                if (h > 0) { live.push(h); seen[w < 25 ? "alloc" : "aligned"]++; } else seen.refused++;
            } else if (w < 96) {
                last = "free"; t.free(live.splice(r(live.length), 1)[0]); seen.free++;
            } else if (w < 99) {
                const to = t.length + 1 + r(200);
                last = "grow(" + to + ")"; t.grow(to); seen.grow++;
            } else {
                last = "reset"; t.reset(); live = []; seen.reset++;
            }
        }
    }
    for (const k of Object.keys(seen)) must(seen[k] >= 20, "W00", "too few calls of the kind " + k + ": " + seen[k]);
});

test("W30 the check reports a wrong _ib or _mask, and tables of the wrong length", () => {
    const wrong = [["_ib one less", (t) => { t._ib--; }], ["a shorter _mask", (t) => { t._mask >>= 1; }]];
    for (const [what, damage] of wrong) {
        fires("W30", what, /_ib or _mask is wrong/, ({ t }) => damage(t));
    }
    for (const name of ["_prev", "_next", "_fprev", "_fnext", "_tag", "_heads", "_sl"]) {
        fires("W30", "a longer " + name, /table lengths differ/, ({ t }) => {
            const longer = new Int32Array(t[name].length + 1);
            longer.set(t[name]);
            t[name] = longer;
        });
    }
});
