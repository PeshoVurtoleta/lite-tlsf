/**
 * checks.mjs -- T1 to T4 and S1 to S6: what must be true of the demo. Demo.test.mjs runs them on the files
 * as they are and on copies with one planted fault each. Every check takes the modules `d` it is to judge and throws a
 * Red with its own name.
 *
 * The Book is the independent side. It sees the requests and the public answers, and works out the rest. It shares no
 * code with the decoder, the renderers or the allocator. It takes two things on trust:
 *   - the layout of a handle: its low bits are the number of its row, the rest is the number of the owner;
 *   - the order in which ../Tlsf.js 1.0.0 keeps its lists and its spare rows, written down again in put(), take(),
 *     free() and grow() from the text of that file. recount() leans on it. The library does not promise this order.
 * MIT (c) Zahary Shinikchiev
 */
/** 12345 -> "12,345", written apart from the renderers' own. */
function num(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ","); }

export class Red extends Error {
    constructor(check, message) { super(check + ": " + message); this.name = "Red"; this.check = check; }
}

const LINES = 26, LISTS = 32 * LINES;

// --- the book ------------------------------------------------------------------------------------
class Book {
    constructor(length, limit) {
        this.length = length;
        this.limit = limit;
        this.live = new Map(); // handle -> { off, size, mesh, row }
        this.noSpace = 0;
        this.noBlocks = 0;
        this.owners = new Map(); // row -> how many blocks it has carried
        this.wornRows = 0;
        this.unit = 2 ** (Math.floor(Math.log2(2 * limit + 1)) + 1); // a handle is owner * unit + row
        this.uses = 2 ** 30 / this.unit - 1;
        this.lists = new Map(); // list -> its free ranges { off, size, row }, the first one first
        this.back = []; // rows given back, the last one is used first
        this.fresh = 1; // rows from here on were never used
        if (length > 0) this.put(0, length, this.spare());
    }
    /** Blocks and holes in the order of the range: [off, size, handle or 0]. Only from the live blocks. */
    pieces() {
        const out = [];
        let at = 0;
        for (const [h, b] of [...this.live].sort((p, q) => p[1].off - q[1].off)) {
            if (b.off > at) out.push([at, b.off - at, 0]);
            out.push([b.off, b.size, h]);
            at = b.off + b.size;
        }
        if (at < this.length) out.push([at, this.length - at, 0]);
        return out;
    }
    get used() { let n = 0; for (const b of this.live.values()) n += b.size; return n; }
    get most() { return this.limit - Math.ceil(this.wornRows / 2); }
    worn(row) { return this.owners.get(row) === this.uses; }

    // the order of the lists: a free range always goes to the front of its list
    put(off, size, row) {
        const k = bookList(size);
        if (!this.lists.has(k)) this.lists.set(k, []);
        this.lists.get(k).unshift({ off, size, row });
    }
    /** Takes the first free range that `is` accepts out of its list and returns it, or null. */
    out(is) {
        for (const [k, list] of this.lists) {
            const i = list.findIndex(is);
            if (i < 0) continue;
            const [hole] = list.splice(i, 1);
            if (list.length === 0) this.lists.delete(k);
            return hole;
        }
        return null;
    }
    nextSpare() { return this.back.length > 0 ? this.back[this.back.length - 1] : this.fresh; }
    spare() { return this.back.length > 0 ? this.back.pop() : this.fresh++; }

    /** A block of `size` units now lies at `off`. */
    take(handle, off, size, mesh) {
        const hole = this.out((x) => x.off <= off && off + size <= x.off + x.size);
        if (hole === null) throw new Red("T1", "the new block at " + off + " lies where nothing was free");
        const gap = off - hole.off, rest = hole.size - gap - size;
        let row = hole.row, gapRow = hole.row;
        if (gap > 0 || rest > 0 || this.worn(row)) { // a worn row can carry a free range, never a block
            row = this.spare();
            if (gap > 0 && rest > 0) gapRow = this.spare();
        }
        if (gap > 0) this.put(hole.off, gap, gapRow);
        if (rest > 0) this.put(off + size, rest, hole.row);
        same("T3", "recount: row of the new block", handle % this.unit, row);
        this.live.set(handle, { off, size, mesh, row });
        this.owners.set(row, (this.owners.get(row) || 0) + 1);
    }
    /** The left free neighbour carries the joined range, else the right one, else the block's own row. */
    free(handle) {
        const { off, size, row } = this.live.get(handle);
        this.live.delete(handle);
        if (this.worn(row)) this.wornRows++;
        const l = this.out((x) => x.off + x.size === off), r = this.out((x) => x.off === off + size);
        if (l !== null && r !== null && !this.worn(r.row)) this.back.push(r.row);
        if ((l !== null || r !== null) && !this.worn(row)) this.back.push(row);
        this.put(l === null ? off : l.off, (l === null ? 0 : l.size) + size + (r === null ? 0 : r.size),
            l !== null ? l.row : r !== null ? r.row : row);
    }
    grow(length) {
        const last = this.out((x) => x.off + x.size === this.length);
        if (last !== null) this.put(last.off, length - last.off, last.row);
        else this.put(this.length, length - this.length, this.spare());
        this.length = length;
    }
}

/** The list of a size from its definition: a line per power of two, 32 equal parts; below 32 one list per size. */
function bookList(size) {
    if (size < 32) return size;
    const power = Math.floor(Math.log2(size) + 1e-12);
    return (power - 4) * 32 + Math.floor((size - 2 ** power) / 2 ** (power - 5));
}

function same(check, what, got, want) {
    if (got !== want) throw new Red(check, what + " is " + String(got) + ", should be " + String(want));
}

/**
 * What the next request does, worked out a second time: from the text of alloc, allocAligned, _find, _late and _top in
 * Tlsf.js, over the book's own lists. No code and no number comes from path() or from a run.
 * seen = places of the free blocks looked at, fits = is each of them large enough, words = words of bits read, hole =
 * the free block that is cut, place and answer = of the new block, walked = how many of the looks were spent behind the
 * head of the own list. cov is told which ways were gone.
 */
function recount(book, size, align, cov = {}) {
    const seen = [], fits = [], free = book.length - book.used, lists = book.lists;
    const did = (k) => { cov[k] = (cov[k] || 0) + 1; };
    let words = 0, hole = null, walked = 0;
    if (book.live.size >= book.most) return { seen, fits, words, hole, walked, place: -1, answer: -2, searched: false };
    /** The lowest list with a hole among from .. to - 1, or -1. */
    const lowest = (from, to) => {
        const some = [...lists.keys()].filter((k) => k >= from && k < to);
        return some.length === 0 ? -1 : Math.min(...some);
    };
    /** Looks at a free block: does it hold so many units? */
    const look = (x, units) => { seen.push(x.off); fits.push(x.size >= units); return x.size >= units; };

    const want = align === 0 ? size : size + align - 1, own = bookList(want), mine = lists.get(own) || [];
    const searched = align === 0 || want <= book.length; // only allocAligned tests the length first
    if (searched) {
        if (mine.length > 0 && look(mine[0], want)) hole = mine[0];
        else {
            const line = Math.floor(own / 32), end = 32 * (line + 1);
            words++; // the lists behind the own one in its line
            if (own + 1 === end) did("lastList");
            let k = lowest(own + 1, end);
            if (k < 0) {
                words++; // the lines behind the own one
                if (lists.size === 0) did("noLists");
                k = lowest(end, LISTS);
                if (k >= 0) { words++; did("second"); } // the lists of the line found
            }
            if (k >= 0) {
                hole = lists.get(k)[0]; // taken without a test: every size of a higher list is large enough
                look(hole, want);
            }
        }
    } else did("tooLong");
    if (hole === null && align === 0) {
        if (size > free) did("walkOff");
        else {
            for (let i = 1; i < mine.length && hole === null; i++) {
                walked++;
                if (look(mine[i], size)) hole = mine[i];
            }
            if (hole !== null) did("walkHit"); else if (mine.length > 1) did("walkMiss");
        }
    }
    if (hole === null && align !== 0) {
        words++; // the lines
        if (lists.size > 0) {
            words++; // the lists of the highest line
            const top = lists.get(Math.max(...lists.keys()))[0];
            if (look(top, size + (align - top.off % align) % align)) hole = top;
        }
        did(hole === null ? "topMiss" : "topHit");
    }
    if (hole === null) return { seen, fits, words, hole, walked, place: -1, answer: -1, searched };
    if (hole.size === size) did("exact");
    const gap = align === 0 ? 0 : (align - hole.off % align) % align;
    const row = gap === 0 && hole.size === size && !book.worn(hole.row) ? hole.row : book.nextSpare();
    const answer = ((book.owners.get(row) || 0) + 1) * book.unit + row;
    return { seen, fits, words, hole, walked, place: hole.off + gap, answer, searched };
}

// --- T1 ------------------------------------------------------------------------------------------
/** Every renderer's model of `snap` against the book. usesPerRow and rows follow from the block limit alone. */
export function compare(d, snap, book) {
    const { strip, table, lists, panel } = d.renderers, pieces = book.pieces(), n = pieces.length;
    const s = strip.model(snap), t = table.model(snap), l = lists.model(snap), p = panel.model(snap);

    same("T1", "strip: length", s.length, book.length);
    same("T1", "strip: blocks", s.off.length, n);
    same("T1", "table: blocks", t.row.length, n);
    const rows = 2 * book.limit + 1;
    const seen = new Set();
    for (let i = 0; i < n; i++) {
        const [off, size, handle] = pieces[i], at = " of block " + i;
        same("T1", "strip: offset" + at, s.off[i], off);
        same("T1", "strip: size" + at, s.size[i], size);
        same("T1", "strip: live" + at, s.live[i], handle === 0 ? 0 : 1);
        same("T1", "table: offset" + at, t.off[i], off);
        same("T1", "table: size" + at, t.size[i], size);
        same("T1", "table: live" + at, t.live[i], handle === 0 ? 0 : 1);
        const row = t.row[i];
        if (!(row >= 1 && row <= rows) || seen.has(row)) throw new Red("T1",
            "table: row" + at + " is " + row + ", used twice or not a row");
        seen.add(row);
        if (handle !== 0) same("T1", "table: row in the handle" + at, row, handle % book.unit);
        same("T1", "table: row before" + at, t.before[i], i === 0 ? 0 : t.row[i - 1]);
        same("T1", "table: row after" + at, t.after[i], i === n - 1 ? 0 : t.row[i + 1]);
        const had = book.owners.get(row) || 0, worn = handle === 0 && had === t.usesPerRow;
        same("T1", "table: owner number" + at, t.uses[i], handle !== 0 ? had : worn ? 0 : had + 1);
        if (handle !== 0) same("T1", "table: handle" + at, t.handle[i], handle);
        else if (worn) same("T1", "table: handle of worn row" + at, t.handle[i], 0);
        else if (!(t.handle[i] < 0) || book.live.has(-t.handle[i])) throw new Red("T1",
            "table: next handle" + at + " is " + t.handle[i]);
    }
    same("T1", "table: owners per row", t.usesPerRow, book.uses);

    const want = new Int32Array(l.heads.length);
    for (const [, size, handle] of pieces) if (handle === 0) want[bookList(size)]++;
    let held;
    try { held = lists.held(l); } catch (e) {
        if (!/^\[demo\]/.test(e.message)) throw e;
        throw new Red("T1", "lists: " + e.message);
    }
    for (let k = 0; k < want.length; k++) {
        same("T1", "lists: holes in list " + k, held[k], want[k]);
        same("T1", "lists: bit of list " + k, l.columnBits[k >> 5] >>> (k & 31) & 1, want[k] > 0 ? 1 : 0);
    }
    for (let k = 0; k < 32; k++) {
        const some = want.subarray(32 * k, 32 * k + 32).some((c) => c > 0);
        same("T1", "lists: bit of line " + k, l.lineBits >>> k & 1, some ? 1 : 0);
    }
    // in each list, every member really has a size of that list: the counts alone would not see two that changed places
    for (let k = 0; k < want.length; k++) {
        for (let r = l.heads[k], g = 0; r !== 0 && g <= n; g++) {
            const i = l.row.indexOf(r);
            same("T1", "lists: list of row " + r, i < 0 ? -1 : bookList(pieces[i][1]), k);
            r = l.nextFree[i];
        }
    }

    same("T1", "panel: length", p.length, book.length);
    same("T1", "panel: units used", p.usedUnits, book.used);
    same("T1", "panel: units free", p.freeUnits, book.length - book.used);
    same("T1", "panel: live blocks", p.liveBlocks, book.live.size);
    same("T1", "panel: free blocks", p.freeBlocks, n - book.live.size);
    same("T1", "panel: most blocks", p.maxBlocks, book.most);
    same("T1", "panel: rows in use", p.row.length, n);
    same("T1", "panel: rows", p.rows, rows);
    same("T1", "panel: worn rows", p.rowsWorn, book.wornRows);
    same("T1", "panel: answers -1", p.noSpace, book.noSpace);
    same("T1", "panel: answers -2", p.noBlocks, book.noBlocks);
    same("T1", "panel: bytes", p.typedBytes, tableBytes(rows));
}

/** What the renderers put out for `snap`, read back and held against the book. Colder than compare(). */
export function pictures(d, snap, book) {
    const { strip, table, lists, panel } = d.renderers, pieces = book.pieces(), n = pieces.length;
    const plain = (x) => x.replace(/(\d),(?=\d{3})/g, "$1"), t = table.model(snap);
    const holes = pieces.filter((p) => p[2] === 0), used = book.used, live = n - holes.length;
    same("T1", "strip: text", plain(strip.text(strip.model(snap))), book.length + " units: " + used + " used by " + live
        + (live === 1 ? " block, " : " blocks, ") + (book.length - used) + " free in " + holes.length
        + (holes.length === 1 ? " piece" : " pieces")
        + (holes.length > 0 ? ", the largest has " + Math.max(...holes.map((p) => p[1])) : "") + ".");
    const some = new Set(holes.map((p) => bookList(p[1]))).size;
    same("T1", "lists: text", plain(lists.text(lists.model(snap))), holes.length
        + (holes.length === 1 ? " free block in " : " free blocks in ") + some + (some === 1 ? " list." : " lists.")
        + " Every other list is empty.");
    const cells = table.cells(t), rows = 2 * book.limit + 1;
    pieces.forEach(([off, size, h], i) => {
        const got = Object.fromEntries(table.head.map((k, c) => [k, plain(cells[i][c])]));
        const had = book.owners.get(t.row[i]) || 0;
        const worn = h === 0 && had === t.usesPerRow;
        const want = { "Entry": t.row[i], "Starts at": off, "Size": size, "State": h === 0 ? "free" : "used",
            "Entry before": i === 0 ? "none" : t.row[i - 1], "Entry after": i === n - 1 ? "none" : t.row[i + 1],
            "Owner no.": worn ? "worn out" : (h === 0 ? "next: " + (had + 1) : had) + " of " + t.usesPerRow,
            "Handle": h !== 0 ? h : worn ? "none" : "next: " + ((had + 1) * book.unit + t.row[i]) };
        for (const k in want) same("T1", "table: cell " + k + " of block " + i, got[k], String(want[k]));
    });
    const p = Object.fromEntries(panel.cells(panel.model(snap)).map(([k, v]) => [k, plain(v)]));
    const say = { "Length": book.length + " units", "Units used": used, "Units free": book.length - used,
        "Blocks in use": live + " of at most " + book.most, "Free pieces": holes.length,
        "Entries worn out": book.wornRows, "Answers -1, no space": book.noSpace, "Answers -2, no blocks": book.noBlocks,
        "Table entries in use": n + " of " + rows, "Size of the table": tableBytes(rows) + " bytes" };
    for (const k in say) same("T1", "panel: cell " + k, p[k], String(say[k]));
    stripPicture(strip, strip.model(snap), pieces, book.length, plain);
    listsPicture(lists, lists.model(snap), holes, plain);
}
/** Six numbers of 4 bytes for each row and for the closing one, one number per list, one per line. */
function tableBytes(rows) { return 24 * (rows + 1) + 4 * LISTS + 4 * LINES; }
/** The arguments of the calls that pass, as one string. */
function told(calls, name, is = () => true) {
    return calls.filter((c) => c.name === name && is(c)).map((c) => c.args.join()).join(" ");
}
/** A text can be read: it has its own colour, and nothing is painted there later. ground = the colour under it. */
function readable(calls, i, color, ground) {
    const { args: [label, x, y], fill } = calls[i], what = "colour of the text " + label + " at " + x + ", " + y;
    same("T1", what, fill, color);
    const over = (c) => c.name === "fillRect" && c.args[0] <= x && x <= c.args[0] + c.args[2]
        && c.args[1] <= y && y <= c.args[1] + c.args[3];
    const on = calls.findLastIndex(over);
    if (on > i) throw new Red("T1", "the text " + label + " at " + x + ", " + y + " is painted over");
    if (ground !== null) same("T1", "ground of the text " + label + " at " + x + ", " + y, calls[on].fill, ground);
}
/** The strip at 8 pixels per unit: boxes, frames, numbers, dot, with their edges, heights and colours. */
function stripPicture(strip, m, pieces, length, plain) {
    const n = pieces.length, wide = length === 0 ? 96 : 8 * length, last = pieces[n - 1];
    let g = recorder();
    strip.draw(g, m, { x: 0, y: 0, w: wide, h: 40, colors: COLORS, changed: n - 1, seen: n === 0 ? [] : [n - 1] });
    let c = g.calls;
    const fill = (k) => (x) => x.fill === k, stroke = (k) => (x) => x.stroke === k;
    const boxes = (list) => list.map(([off, size]) => [8 * off, 0, 8 * size, 40].join()).join(" ");
    same("T1", "strip: ground", c[0].name + " " + c[0].fill + " " + c[0].args, "fillRect hole 0,0," + wide + ",40");
    same("T1", "strip: filled boxes", told(c, "fillRect", fill("used")), boxes(pieces.filter((x) => x[2] !== 0)));
    same("T1", "strip: hatched boxes", told(c, "rect"), boxes(pieces.filter((x) => x[2] === 0)));
    same("T1", "strip: colour of the hatching", c.filter((x) => x.name === "stroke" && x.stroke !== "hatch").length, 0);
    same("T1", "strip: edges", told(c, "strokeRect", stroke("edge")),
        [...pieces.map(([off, size]) => [8 * off + 0.5, 0.5, 8 * size - 1, 39].join()),
            [0.5, 0.5, wide - 1, 39].join()].join(" "));
    same("T1", "strip: frame", told(c, "strokeRect", stroke("changed")),
        n === 0 ? "" : [8 * last[0] + 1.5, 1.5, 8 * last[1] - 3, 37].join());
    same("T1", "strip: dot", told(c, "arc"), n === 0 ? "" : [8 * last[0] + 4 * last[1], 34, 3, 0, 7].join());
    if (n > 0) same("T1", "strip: colour of the dot", c.find((x) => x.name === "fill").fill, "seen");
    const labels = pieces.filter((x) => 8 * x[1] > 8 * num(x[1]).length + 6);
    same("T1", "strip: labels", c.filter((x) => x.name === "fillText")
        .map(({ args: [label, x, y] }) => [plain(label), x, y].join()).join(" "),
    labels.map(([off, size]) => [size, 8 * off + 4 * size, 20].join()).join(" "));
    let k = 0;
    c.forEach((x, i) => {
        if (x.name !== "fillText") return;
        const live = labels[k++][2] !== 0;
        readable(c, i, live ? "onUsed" : "ink", live ? "used" : "hole");
    });
    same("T1", "strip: note beside a full picture", strip.note(m, wide), "");
    if (n === 0) return;
    // too many blocks for the width: the height of a column is the part of it that is used
    g = recorder();
    const px = 3 * n, per = length / px, tall = new Float64Array(px);
    strip.draw(g, m, { x: 0, y: 0, w: px, h: 40, colors: COLORS });
    for (const { args: [x, top, w, h] } of g.calls.filter((x) => x.name === "fillRect" && x.fill === "used")) {
        same("T1", "strip: width of a column", w, 1);
        if (!(Math.abs(top + h - 40) <= 1e-6)) throw new Red("T1", "strip: a column hangs in the air");
        tall[x] = h / 40 * per;
    }
    for (let c = 0; c < px; c++) {
        let part = 0;
        for (const [off, size, h] of pieces) {
            if (h !== 0) part += Math.max(0, Math.min(off + size, (c + 1) * per) - Math.max(off, c * per));
        }
        if (!(Math.abs(part - tall[c]) <= 1e-6)) {
            throw new Red("T1", "strip: column " + c + " shows " + tall[c] + ", not " + part);
        }
    }
    same("T1", "strip: note", plain(strip.note(m, px + 0.5)), " Too many to draw one by one, " + n + " blocks on " + px
        + " pixels: the height of a column shows how much of it is used.");
}
/** The lists with cells of 10 x 10 pixels: bits, numbers, one framed list, the marks of a search and the keyboard's. */
function listsPicture(lists, m, holes, plain) {
    const g = recorder(), x0 = lists.gutter, target = 37;
    const geom = { x: 0, y: 0, w: x0 + 320, h: 10 * LINES, lines: LINES, colors: COLORS, target, cursor: 40,
        steps: [{ kind: "columns", line: 1, from: 5 }, { kind: "lines", from: 2 }, { kind: "list", list: 70 },
            { kind: "columns", line: 3, from: 32 }, { kind: "lines", from: LINES }] };
    lists.draw(g, m, geom);
    const c = g.calls, count = new Map(), lines = new Set();
    for (const [, size] of holes) {
        const k = bookList(size);
        count.set(k, (count.get(k) || 0) + 1);
        lines.add(k >> 5);
    }
    const lit = new Map(), on = new Map();
    for (const { args: [x, y, w, h], fill } of c.filter((q) => q.name === "fillRect" && q.args[3] === 10)) {
        same("T1", "lists: width of a cell", w, h);
        if (x < x0) on.set(y / 10, fill); else lit.set(Math.round(3.2 * y + (x - x0) / 10), fill);
    }
    for (let k = 0; k < LISTS; k++) same("T1", "lists: cell " + k, lit.get(k), count.has(k) ? "used" : "hole");
    for (let l = 0; l < LINES; l++) same("T1", "lists: filled line " + l, on.get(l), lines.has(l) ? "used" : "hole");
    const written = new Map();
    c.forEach((q, i) => {
        if (q.name !== "fillText") return;
        const [label, x, y] = q.args, line = (y - 5) / 10;
        if (x < x0) {
            same("T1", "lists: first size of line " + line, plain(label), String(line === 0 ? 0 : 2 ** (line + 4)));
            readable(c, i, "ink", null);
        } else {
            written.set(32 * line + (x - x0 - 5) / 10, Number(plain(label)));
            readable(c, i, "onUsed", "used");
        }
    });
    const sorted = (map) => [...map].map(([k, v]) => k + ":" + v).sort().join();
    same("T1", "lists: numbers in the cells", sorted(written), sorted(count));
    const seen = (q) => q.fill === "seen";
    same("T1", "lists: bars of the bits read", told(c, "fillRect", seen), [[x0 + 50, 17, 270, 3],
        [x0 - 4, 20, 3, 10 * LINES - 20], [x0 + 317, 37, 3, 3], [x0 - 4, 10 * LINES - 3, 3, 3]].join(" "));
    for (const [what, color, box] of [["the list looked at", "seen", [x0 + 60, 20, 10, 10]],
        ["the keyboard's place", "ink", [x0 + 80, 10, 10, 10]],
        ["the framed list", "changed", [x0 + 10 * (target % 32) + 0.5, 10.5, 9, 9]]]) {
        same("T1", "lists: box of " + what, told(c, "strokeRect", (q) => q.stroke === color), box.join());
    }
    for (const k of count.keys()) {
        same("T1", "lists: cell under a point", lists.hit(x0 + 10 * (k % 32) + 5, 10 * (k >> 5) + 5, geom), k);
    }
    for (const [where, x, y] of [["above", x0 + 5, -1], ["below", x0 + 5, 10 * LINES + 1], ["left of", x0 - 1, 15],
        ["right of", x0 + 321, 5]]) {
        same("T1", "lists: cell under a point " + where + " the cells", lists.hit(x, y, geom), -1);
    }
}
/** The upper picture of step 1: one box per mesh, in order, as wide as the mesh is large, and nothing outside. */
export function checkBuffers(d) {
    for (const [w, h, meshes] of [[800, 80, 5], [800, 80, 200], [330, 56, 200]]) {
        const sizes = d.meshes.meshSizes(7, meshes), g = recorder();
        d.renderers.drawBuffers(g, sizes, { x: 0, y: 0, w, h, colors: COLORS });
        const boxes = g.calls.filter((c) => c.name === "fillRect"), at = " of " + meshes + " buffers";
        same("T1", "buffers: boxes" + at, boxes.length, sizes.length);
        const edges = g.calls.filter((c) => c.name === "strokeRect" && c.stroke === "edge");
        same("T1", "buffers: edges" + at, edges.length, sizes.length);
        const big = sizes.indexOf(Math.max(...sizes)), scale = boxes[big].args[2] / sizes[big];
        let x = 0, y = 0;
        boxes.forEach(({ args: [a, top, wide, tall], fill }, i) => {
            const what = "buffers: box " + i + at;
            same("T1", what + ", colour", fill, "used");
            if (a === 0 && i > 0) { // a new line
                if (!(top > y)) throw new Red("T1", what + " lies on others");
                y = top;
            } else if (!(Math.abs(a - x) <= 1e-6)) throw new Red("T1", what + " starts at " + a + ", not " + x);
            same("T1", what + ", top edge", top, y);
            if (!(Math.abs(wide - Math.max(scale * sizes[i], 2)) <= 1e-6)) throw new Red("T1", what + " is " + wide
                + " wide, should be " + scale * sizes[i]);
            const inside = a + wide <= w + 1e-6 && tall > 0 && top + tall <= h;
            if (!inside) throw new Red("T1", what + " leaves the picture");
            x = a + wide + 3;
        });
    }
}

/** The drawn steps of path(): every list, every block, and where the reading of the bits begins. */
function checkSteps(s, way, size, align, count) {
    let list = -1, line = -1, own = -1, words = 0, last = -1;
    const seen = [], fits = [];
    for (const x of way.steps) {
        if (x.kind === "columns" || x.kind === "lines") words++;
        if (x.kind === "columns" && line >= 0) {
            let next = line + 1;
            while (next < LINES && (s.lineBits >>> next & 1) === 0) next++;
            same("T3", "path: second line read", x.line + ", " + x.from, next + ", 0");
        }
        if (x.kind === "list") { last = list = x.list; if (own < 0) own = list; }
        if (x.kind === "block") {
            seen.push(s.off[x.index]);
            fits.push(x.fits);
            if (list >= 0) same("T3", "path: head of list " + list, s.heads[list], s.row[x.index]);
            // also of a last try that fails: its block has no other sign
            same("T3", "path: last list drawn", last, bookList(s.size[x.index]));
            list = -1;
        }
        // from = 32 in the last list of a line: read, and nothing in it counts
        if (x.kind === "columns" && line < 0) {
            same("T3", "path: first bit read", x.line + ", " + x.from, (own >> 5) + ", " + (own % 32 + 1));
        }
        if (x.kind === "lines") same("T3", "path: first line read", x.from, line + 1);
        if (x.kind === "columns") { line = x.line; list = -1; }
    }
    if (count.searched) same("T3", "path: first list drawn", own, bookList(size + Math.max(align, 1) - 1));
    same("T3", "path: blocks drawn", seen.join(), count.seen.join());
    same("T3", "path: which of them fit", fits.join(), count.fits.join());
    // only the last try of an aligned search reads words that are not drawn: the lines, and the highest line if there
    // is one. It comes after a search that found nothing, which reads two words, or none if so many units cannot be.
    const tries = align !== 0 && way.answer !== -2 && words === (count.searched ? 2 : 0);
    same("T3", "path: words read that are not drawn", way.words - words, !tries ? 0 : s.lineBits === 0 ? 1 : 2);
}
/** One request: path() and recount() against each other, against the answer and against the counting build. */
function judge(way, count, before, size, align, pool, h, reads, at) {
    same("T3", "path: answer" + at, way.answer, h);
    if (h > 0) same("T3", "path: place" + at, way.off, pool.offsetOf(h));
    if (reads !== null) {
        same("T3", "path: blocks looked at" + at, way.visited, reads.blocks);
        same("T3", "path: words of bits read" + at, way.words, reads.words);
        same("T3", "recount: blocks looked at" + at, count.seen.length, reads.blocks);
        same("T3", "recount: words of bits read" + at, count.words, reads.words);
    }
    same("T3", "recount: answer" + at, count.answer, h);
    if (h > 0) same("T3", "recount: place" + at, count.place, pool.offsetOf(h));
    same("T3", "path: blocks looked at, recounted" + at, way.visited, count.seen.length);
    same("T3", "path: words of bits read, recounted" + at, way.words, count.words);
    same("T3", "path: block taken" + at, way.index < 0 ? "none" : before.off[way.index] + "+" + before.size[way.index],
        count.hole === null ? "none" : count.hole.off + "+" + count.hole.size);
    checkSteps(before, way, size, align, count);
}
/** Runs `call` and returns what the counting build counted meanwhile; null without such a build. */
function counted(visits, call) {
    const blocks = visits === null ? 0 : visits.blocks, words = visits === null ? 0 : visits.words;
    call();
    return visits === null ? null : { blocks: visits.blocks - blocks, words: visits.words - words };
}

/** Tells the book what one request answered. */
function note(book, handle, pool, size, mesh, snap, before) {
    if (handle === -1) book.noSpace++;
    else if (handle === -2) book.noBlocks++;
    else {
        if (pool.sizeOf(handle) !== size) throw new Red("T1", "sizeOf is not the size asked for");
        const i = snap.handle.indexOf(handle);
        if (i < 0) throw new Red("T1", "no block shows the new handle " + handle);
        const row = snap.row[i], was = before.row.indexOf(row); // what the picture before had promised for this row
        const promised = was >= 0 && before.live[was] === 0 ? -before.handle[was] : row === before.spareRow
            ? before.spareHandle : NaN;
        same("T1", "the handle promised for row " + row, promised, handle);
        book.take(handle, pool.offsetOf(handle), size, mesh);
    }
}

/**
 * The seeded run. checks: which of "T1", "T3", "T4", "S1" to judge. visits: { blocks, words } of a counting build,
 * or null.
 * Returns the coverage: how often each kind of thing happened.
 */
export function run(d, { seed, steps, length, limit, slots, sizeBits, least, growTo, checks, visits }) {
    const { kernels: K, decoder: D } = d;
    const pool = new D.RangeAllocator(length, limit), stream = K.createStream(seed, slots, sizeBits, least);
    const w = K.createWorld(pool, stream, checks.includes("T4")), book = new Book(length, limit);
    const slotHandle = new Int32Array(slots), cov = Object.fromEntries(MUST_MEET.map((k) => [k, 0]));
    const did = (k) => { cov[k] = (cov[k] || 0) + 1; };
    let snap = D.snapshot(pool, 0, 0);
    if (checks.includes("T1")) compare(d, snap, book);
    for (let i = 0; i < steps; i++) {
        const before = snap;
        K.nextOp(stream);
        const kind = stream.op[K.KIND], slot = stream.op[K.SLOT], size = stream.op[K.SIZE], align = stream.op[K.ALIGN];
        const way = kind === K.FREE ? null : D.path(before, size, align);
        const count = kind === K.FREE ? null : recount(book, size, align, cov);
        const looks = kind === K.FREE || !checks.includes("S1") ? -1
            : checkLooks(d, pool, book, before, size, align, visits, " in step " + i, cov);
        const reads = counted(visits, () => K.applyOp(w));
        if (looks >= 0 && reads !== null) same("S1", "visits() in step " + i + ", by the counting build", looks,
            reads.blocks);
        snap = D.snapshot(pool, w.counts[1], w.counts[2]);
        if (kind === K.FREE) {
            const h = slotHandle[slot];
            slotHandle[slot] = 0;
            if (h !== 0) {
                const j = before.handle.indexOf(h), l = j > 0 && before.live[j - 1] === 0;
                const r = j + 1 < before.live.length && before.live[j + 1] === 0;
                did("join" + (Number(l) + Number(r)));
                did("free");
                book.free(h);
            }
        } else {
            const h = w.answer[0];
            if (checks.includes("T3")) judge(way, count, before, size, align, pool, h, reads, " in step " + i);
            note(book, h, pool, size, w.meshes[slot], snap, before);
            slotHandle[slot] = h > 0 ? h : 0;
            if (align !== 0 && h > 0 && pool.offsetOf(h) % align !== 0) throw new Red("T1",
                "a place is no multiple of " + align);
            did(h === -1 ? "noSpace" : h === -2 ? "noBlocks" : align === 0 ? "alloc" : "aligned");
        }
        if (checks.includes("T1")) { compare(d, snap, book); if (i % 100 === 0) pictures(d, snap, book); }
        if (checks.includes("T4")) checkData(d, w, book);
        if (checks.includes("S1")) checkOthers(d, pool, book, snap, visits, i, cov);
        if (kind !== K.FREE && w.answer[0] === -1 && pool.length < growTo) {
            const longer = Math.min(growTo, Math.ceil(pool.length * 1.25));
            K.growWorld(w, longer);
            book.grow(longer);
            did("grow");
            snap = D.snapshot(pool, w.counts[1], w.counts[2]);
            if (checks.includes("T1")) compare(d, snap, book);
            if (checks.includes("T4")) checkData(d, w, book);
        }
    }
    return { cov, hash: stream.hash[0], snap };
}
/**
 * Everything that the runs of T1, and of T3, must have met. The search: a walk behind the first block of the own list
 * with success and without, the walk left out because fewer units are free, a request in the last list of a line, the
 * second level of bits used, no list with a block at all, the last try of an aligned search with success and without,
 * and that try alone, because so many units cannot be there.
 */
const MUST_MEET = ["alloc", "aligned", "free", "noSpace", "noBlocks", "grow", "join0", "join1", "join2", "exact",
    "walkHit", "walkMiss", "walkOff", "lastList", "second", "noLists", "topHit", "topMiss", "tooLong"];
function covered(sum, must = MUST_MEET) {
    for (const k of must) if (!(sum[k] > 0)) throw new Error("coverage: no " + k + " in the whole run");
    for (const k in sum) if (!must.includes(k)) throw new Error("coverage: " + k + " is not in the list");
    return sum;
}
function addTo(sum, cov) { for (const k in cov) sum[k] = (sum[k] || 0) + cov[k]; }

/** A range of length 0: every picture of it, requests, and then its first units. visits as in run(). */
export function emptyLane(d, visits = null) {
    const D = d.decoder, pool = new D.RangeAllocator(0, 3), book = new Book(0, 3), answers = [];
    let snap = D.snapshot(pool, 0, 0);
    const look = () => {
        snap = D.snapshot(pool, book.noSpace, book.noBlocks);
        compare(d, snap, book);
        pictures(d, snap, book);
        for (const name in RENDERERS) output(d.renderers, name, snap, -1, []);
    };
    const ask = (size, align) => {
        const before = snap, way = D.path(before, size, align), count = recount(book, size, align);
        let h = 0;
        const reads = counted(visits, () => { h = align === 0 ? pool.alloc(size) : pool.allocAligned(size, align); });
        judge(way, count, before, size, align, pool, h, reads, " for " + size + ", " + align + " at length "
            + pool.length);
        snap = D.snapshot(pool, 0, 0);
        note(book, h, pool, size, 0, snap, before);
        look();
        answers.push(h > 0 ? pool.offsetOf(h) : h);
    };
    look();
    ask(1, 0);
    ask(40, 0);
    ask(1, 1);
    ask(5, 4);
    pool.grow(20);
    book.grow(20);
    look();
    ask(7, 0);
    ask(4, 8);
    return answers;
}

/** T1, second lane: in a full range one block is replaced until its row is used up, and then the next two rows. */
export function wearLane(d) {
    const D = d.decoder, limit = 524287, small = 40;
    // a long table (few owners per row), a short range, so that the pictures stay small
    const pool = new D.RangeAllocator(small, limit), book = new Book(small, limit);
    let snap = D.snapshot(pool, 0, 0);
    const take = (size) => {
        const before = snap, count = recount(book, size, 0), h = pool.alloc(size);
        same("T3", "recount: answer", count.answer, h);
        snap = D.snapshot(pool, 0, 0);
        note(book, h, pool, size, 0, snap, before);
        return h;
    };
    take(10);
    let h = take(5);
    take(25);
    const uses = snap.usesPerRow, limits = [];
    compare(d, snap, book);
    for (let round = 1; round <= 3; round++) {
        const first = h, row = snap.row[1];
        for (let owner = 1; owner <= uses; owner++) {
            pool.free(h);
            book.free(h);
            snap = D.snapshot(pool, 0, 0);
            if (owner < 3 || owner > uses - 3) compare(d, snap, book);
            if (owner === uses) break;
            h = take(5);
            same("T1", "the row that is used again", snap.row[1], row);
            if (owner < 3 || owner > uses - 3) compare(d, snap, book);
        }
        same("T1", "worn rows of the book", book.wornRows, round);
        pictures(d, snap, book);
        const way = D.path(snap, 5);
        h = take(5);
        same("T3", "path: answer after the row is worn out", way.answer, h);
        compare(d, snap, book);
        pictures(d, snap, book);
        if (snap.row[1] === row) throw new Red("T1", "a worn row carries a block again");
        if (pool.isLive(first)) throw new Red("T1", "the first handle is valid again");
        limits.push(pool.maxBlocks);
    }
    return { owners: uses, limits };
}

// --- T2 ------------------------------------------------------------------------------------------
const METHODS = new Set(["save", "restore", "beginPath", "rect", "clip", "moveTo", "lineTo", "stroke", "fill", "arc",
    "strokeRect", "fillRect", "fillText", "clearRect", "setTransform", "setLineDash"]);
const STYLES = new Set(["fillStyle", "strokeStyle", "lineWidth", "font", "textAlign", "textBaseline"]);
/**
 * A canvas that only writes down what it is told: log = every line of it, calls = { name, args, fill, stroke }, with
 * the colours of that moment. It knows what the renderers use; anything else throws, and so does a number that is none.
 * setLineDash takes one list of lengths, and a copy of it is kept.
 */
export function recorder() {
    const log = [], calls = [], stack = [];
    let style = {};
    return new Proxy({}, {
        get(_, k) {
            if (k === "log") return log;
            if (k === "calls") return calls;
            if (!METHODS.has(k)) throw new TypeError("the recorder has no " + String(k));
            return (...a) => {
                const dash = k === "setLineDash", list = dash && Array.isArray(a[0]) ? [...a[0]] : a;
                const bad = dash ? a.length !== 1 || list === a || list.some((x) => !(Number.isFinite(x) && x >= 0))
                    : a.some((x) => (typeof x === "number" ? !Number.isFinite(x) : k !== "fillText"));
                if (bad) throw new Red("T1", "a picture calls " + k + "(" + a.join(", ") + ")");
                if (k === "save") stack.push({ ...style });
                if (k === "restore") style = stack.pop();
                calls.push({ name: k, args: dash ? [list] : a, fill: style.fillStyle, stroke: style.strokeStyle });
                log.push(k + "(" + a.join(",") + ")");
            };
        },
        set(_, k, v) {
            if (!STYLES.has(k)) throw new TypeError("the recorder has no " + String(k));
            style[k] = v;
            log.push(k + "=" + String(v));
            return true;
        },
    });
}
export const COLORS = { ink: "ink", used: "used", onUsed: "onUsed", hole: "hole", hatch: "hatch", edge: "edge",
    grid: "grid", changed: "changed", seen: "seen" };
/** Everything a renderer puts out for a snapshot, as one string per kind of output. */
export function output(r, name, snap, changed = 1, seen = [0]) {
    const m = r[name].model(snap), out = {};
    const geom = { x: 0, y: 0, w: 800, h: 200, colors: COLORS, lines: LINES, changed, seen };
    if (r[name].draw) { const g = recorder(); r[name].draw(g, m, geom); out.draw = g.log.join("\n"); }
    if (r[name].text) out.text = r[name].text(m);
    if (r[name].cells) out.cells = JSON.stringify(r[name].cells(m));
    return out;
}
/** One changed value of one field, still a snapshot of a possible kind. */
function changedCopy(snap, field, name) {
    const v = snap[field];
    // the panel only counts the rows
    if (name === "panel" && field === "row") return { ...snap, row: Int32Array.of(...v, 99) };
    if (typeof v === "number") return { ...snap, [field]: field === "lineBits" ? v ^ 1 : v + 1 };
    const copy = v.slice();
    let i = name === "lists" ? 1 : 2; // sample(): block 1 is free, block 2 is used
    if (field === "live") copy[i] ^= 1;
    else if (field === "nextFree") { i = copy.findIndex((x) => x !== 0); copy[i] = 0; } // a list that ends too early
    else if (field === "heads") { i = copy.findIndex((x) => x !== 0); copy[i] = 0; }
    else if (field === "columnBits") copy[0] ^= 1;
    else copy[i] += 1;
    return { ...snap, [field]: copy };
}
/** A snapshot with used blocks, free ones, two of them in one list, worked out by the library. */
export function sample(d) {
    const pool = new d.decoder.RangeAllocator(400, 8), hs = [30, 20, 40, 20, 50].map((n) => pool.alloc(n));
    pool.free(hs[1]);
    pool.free(hs[3]);
    return d.decoder.snapshot(pool, 3, 4);
}
export function checkT2(d, only) {
    const base = sample(d), names = only === undefined ? Object.keys(RENDERERS) : [only];
    let fields = 0;
    for (const name of names) {
        const r = d.renderers[name];
        if (r.fields.join() !== RENDERERS[name].join()) throw new Red("T2",
            name + " declares other fields than the test knows");
        const before = output(d.renderers, name, base);
        const again = output(d.renderers, name, { ...base });
        if (JSON.stringify(before) !== JSON.stringify(again)) throw new Red("T2",
            name + ": two pictures of one snapshot differ");
        for (const f of r.fields) {
            let after;
            try { after = output(d.renderers, name, changedCopy(base, f, name)); } catch (e) {
                if (!/^\[demo\]/.test(e.message)) throw e;
                after = { refused: e.message }; // the renderer noticed that the snapshot contradicts itself
            }
            if (JSON.stringify(before) === JSON.stringify(after)) throw new Red("T2", name + " ignores " + f);
            fields++;
        }
    }
    return fields;
}
/** Declared fields as the test knows them, so that a field cannot vanish from a declaration unseen. */
export const RENDERERS = {
    strip: ["length", "off", "size", "live"],
    table: ["row", "off", "size", "live", "handle", "uses", "before", "after", "usesPerRow"],
    lists: ["lineBits", "columnBits", "heads", "row", "nextFree"],
    panel: ["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks", "row", "rows", "rowsWorn",
        "noSpace", "noBlocks",
        "typedBytes"],
};

// --- T3 ------------------------------------------------------------------------------------------
const RUN = { steps: 3000, length: 500, limit: 40, slots: 90, sizeBits: 6, least: 0, growTo: 1400, visits: null };
/** The runs of T1 and T3: few blocks and a long range, then many blocks. */
export const SETUPS = [
    { ...RUN, seed: 1 },
    { ...RUN, seed: 2, length: 3000, limit: 60, slots: 100, sizeBits: 8, growTo: 6000 },
    { ...RUN, seed: 3, length: 5000, limit: 100, slots: 90, sizeBits: 4, growTo: 5000 },
    { ...RUN, seed: 4, length: 6000, limit: 200, slots: 60, sizeBits: 9, growTo: 6000 },
    // sizes 129 .. 132: nearly all in one list, so that a hole is often hidden behind a smaller one. The range is about
    // as long as all of them together: with room to spare the large hole at the end is taken, and no list is walked
    { ...RUN, seed: 5, length: 3000, limit: 60, slots: 45, sizeBits: 2, least: 128, growTo: 3000 },
    // a range shorter than many requests
    { ...RUN, seed: 6, length: 60, limit: 12, slots: 20, sizeBits: 6, growTo: 60 },
    // no free unit at all, again and again: one unit fits into any hole, more is asked for than there is, and the 20
    // units are used up long before the 30 blocks
    { ...RUN, seed: 7, length: 20, limit: 30, slots: 40, sizeBits: 1, growTo: 20 },
];

export function checkT1(d) {
    const sum = {};
    for (const s of SETUPS) {
        addTo(sum, run(d, { ...s, checks: ["T1"] }).cov);
    }
    checkBuffers(d);
    return covered(sum);
}

function snapshotText(s) { return JSON.stringify(s, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)); }

/** What the stream of each seed must come to after its 3,000 requests: the same on every machine and every day. */
export const STREAMS = [-1071024496, 1149663591, -1624678321, 1058736718, 1412097095, -1361140261,
    -1962763890];

export function checkT3(d, visits) {
    const { kernels: K, firstFit: F } = d, sum = {};
    for (const [i, s] of SETUPS.entries()) {
        const a = run(d, { ...s, checks: ["T3"], visits }), b = run(d, { ...s, checks: ["T3"], visits });
        addTo(sum, a.cov);
        same("T3", "stream of seed " + s.seed, a.hash, STREAMS[i]);
        same("T3", "stream of seed " + s.seed + ", second run", b.hash, a.hash);
        same("T3", "layout of seed " + s.seed + ", second run", snapshotText(b.snap), snapshotText(a.snap));
        const other = run(d, { ...s, seed: s.seed + 100, checks: [], visits: null });
        if (other.hash === a.hash) throw new Red("T3", "another seed gives the same stream");

        // first fit on the same requests: other places and refusals, the same stream; its path against the foil's own
        // counter
        const ends = [];
        for (let k = 0; k < 2; k++) {
            const ff = new F.FirstFit(s.length, s.limit), st = K.createStream(s.seed, s.slots, s.sizeBits, s.least),
                w = K.createWorld(ff, st, false);
            const own = new Int32Array(s.slots);
            for (let i = 0; i < s.steps; i++) {
                const seen = ff.visited, full = ff.liveBlocks >= ff.maxBlocks, snap = F.firstFitSnapshot(ff);
                K.nextOp(st);
                const free = st.op[K.KIND] === K.FREE, size = st.op[K.SIZE] + Math.max(st.op[K.ALIGN] - 1, 0);
                const way = free || full ? { visited: 0, index: -1 } : F.firstFitPath(snap, size);
                K.applyOp(w);
                same("T3", "first fit: blocks looked at in step " + i, way.visited, ff.visited - seen);
                if (free) { own[st.op[K.SLOT]] = 0; continue; }
                const h = w.answer[0];
                same("T3", "first fit: found in step " + i, way.index >= 0, h > 0);
                if (h > 0) {
                    own[st.op[K.SLOT]] = h;
                    same("T3", "first fit: place in step " + i, snap.off[way.index], ff.offsetOf(h));
                }
            }
            const end = F.firstFitSnapshot(ff);
            const want = Array.from(own).filter((h) => h > 0).map((h) => [ff.offsetOf(h), ff.sizeOf(h)]);
            want.sort((p, q) => p[0] - q[0]);
            const drawn = Array.from(end.off).map((o, i) => [o, end.size[i], end.live[i]]);
            const used = drawn.filter((x) => x[2] === 1).map((x) => x.slice(0, 2));
            same("T3", "first fit: used blocks drawn", JSON.stringify(used), JSON.stringify(want));
            let at = 0;
            for (const x of drawn) { same("T3", "first fit: a block starts", x[0], at); at += x[1]; }
            same("T3", "first fit: the blocks end", at, ff.length);
            ends.push(snapshotText(end));
            const alone = K.createStream(s.seed, s.slots, s.sizeBits, s.least);
            for (let i = 0; i < s.steps; i++) K.nextOp(alone);
            same("T3", "stream beside first fit", st.hash[0], alone.hash[0]);
        }
        same("T3", "first fit: layout, second run", ends[1], ends[0]);
        const alone = K.createStream(s.seed, s.slots, s.sizeBits, s.least);
        for (let i = 0; i < s.steps; i++) K.nextOp(alone);
        same("T3", "stream beside the allocator", a.hash, alone.hash[0]);
    }
    return covered(sum);
}

// --- T4 ------------------------------------------------------------------------------------------
function checkData(d, w, book) {
    const { vertex, PER_VERTEX } = d.meshes;
    same("T4", "values in the buffer", w.data.length, book.length * PER_VERTEX);
    for (const [h, b] of book.live) {
        const off = w.pool.offsetOf(h);
        same("T4", "place of handle " + h, off, b.off);
        for (let i = 0; i < b.size; i++) {
            for (let k = 0; k < PER_VERTEX; k++) {
                if (w.data[(off + i) * PER_VERTEX + k] !== vertex(b.mesh, i, k)) {
                    throw new Red("T4", "vertex " + i + " of handle " + h + " is not its mesh's");
                }
            }
        }
    }
}
export function checkT4(d) {
    let grown = 0;
    for (const s of SETUPS.slice(0, 2)) grown += run(d, { ...s, steps: 1200, checks: ["T4"] }).cov.grow;
    if (!(grown > 0)) throw new Error("coverage: the range never grew");
}

// --- S1: visits(), walks(), chain() ----------------------------------------------------------------
/** visits() and walks() before a call: against the recount, against path(), and they start no search themselves. */
function checkLooks(d, pool, book, snap, size, align, visits, at, cov) {
    const D = d.decoder, call = "(" + size + ", " + align + ")" + at, own = recount(book, size, align);
    const blocks = visits === null ? 0 : visits.blocks, words = visits === null ? 0 : visits.words;
    const looks = D.visits(pool, size, align), walked = D.walks(pool, size);
    if (visits !== null) same("S1", "searches of the allocator that visits" + call + " starts",
        (visits.blocks - blocks) + ", " + (visits.words - words), "0, 0");
    same("S1", "recount: visits" + call, looks, own.seen.length);
    same("S1", "recount: walks" + call, walked, align === 0 ? own.walked : recount(book, size, 0).walked);
    same("S1", "path: visits" + call, looks, D.path(snap, size, align).visited);
    if (align === 0) same("S1", "visits() without an alignment" + at, D.visits(pool, size), looks);
    const [a, b] = own.seen.slice(-2);
    if (align !== 0 && own.seen.length > 1 && a === b) cov.sameTwice = (cov.sameTwice || 0) + 1;
    if (own.walked > 1) cov.longWalk = (cov.longWalk || 0) + 1;
    return looks;
}
const ALIGNS = [1, 2, 3, 7, 8, 64, 100, 2 ** 30 - 1];
/** Calls that are not made, and the chain of blocks, after step i. */
function checkOthers(d, pool, book, snap, visits, i, cov) {
    const at = " after step " + i, align = ALIGNS[i % ALIGNS.length], holes = [...book.lists.values()].flat();
    // one unit less than a hole has, as many, or one more: there the answers part
    const near = holes.length === 0 ? 1 : Math.max(1, holes[i % holes.length].size + i % 3 - 1);
    checkLooks(d, pool, book, snap, near, 0, visits, at, cov);
    checkLooks(d, pool, book, snap, near, align, visits, at, cov);
    const any = i % 50 === 0 ? 2 ** 30 - 1 : 1 + i * 7919 % (book.length + 5);
    checkLooks(d, pool, book, snap, any, i % 2 === 0 ? 0 : align, visits, at, cov);
    const c = d.decoder.chain(pool), drawn = Array.from(c.off, (o, k) => o + "+" + c.size[k] + (c.live[k] ? "*" : ""));
    same("S1", "chain: length" + at, c.length, book.length);
    same("S1", "chain: blocks" + at, drawn.join(" "), book.pieces().map(([o, n, h]) => o + "+" + n + (h ? "*" : ""))
        .join(" "));
    if (i % 100 === 0) same("S1", "the instance after all these questions" + at,
        snapshotText(d.decoder.snapshot(pool, snap.noSpace, snap.noBlocks)), snapshotText(snap));
}
/**
 * Cases worked out by hand from the text of Tlsf.js. [size, align, visits, walks, answer as a place or -1].
 * 261 = 131 + 1 + 128 + 1. The sizes 128 to 131 are one list. Its head is the block that was freed last, the 128: it is
 * too small for 130, no other list has a block, so alloc reads on and finds the 131 at 0. An aligned search does not
 * read on: it tries the head of the highest list, which is the 128 again.
 */
const HAND_LOOKS = [
    { length: 261, sizes: [131, 1, 128, 1], free: [0, 2], ask: [130, 0, 2, 1, 0] },
    { length: 261, sizes: [131, 1, 128, 1], free: [0, 2], ask: [130, 1, 2, 1, -1] },
    { length: 261, sizes: [131, 1, 128, 1], free: [0, 2], ask: [128, 0, 1, 0, 132] },
    { length: 261, sizes: [131, 1, 128, 1], free: [0, 2], ask: [100, 0, 1, 0, 132] },
    // 1,000 and 1,005 are in one list (992 to 1,007). alloc tests no length: it looks at the head and says no
    { length: 1000, sizes: [], free: [], ask: [1005, 0, 1, 0, -1] },
    // 1,000 + 2 - 1 units cannot be there, so only the last try is left. It finds the place 0, which is a multiple of 2
    { length: 1000, sizes: [], free: [], ask: [1000, 2, 1, 0, 0] },
    // 999 is just what can be there with an alignment of 2, so 1,000 units are looked for. The 995 at 5 are in that
    // list (992 to 1,007) and too few, no list is above, and the last try looks at them again: 1 + 999 units do not
    // fit. walks: the 995 are alone in the list, so there is nothing behind the head
    { length: 1000, sizes: [5], free: [], ask: [999, 2, 2, 0, -1] },
];
/** byHand = false leaves out the cases above, so that a fault must be found by the seeded runs. */
export function checkS1(d, visits, byHand = true) {
    const sum = {};
    if (byHand) checkLooksByHand(d.decoder);
    for (const s of SETUPS) addTo(sum, run(d, { ...s, checks: ["S1"], visits }).cov);
    return covered(sum, [...MUST_MEET, "sameTwice", "longWalk"]);
}
function checkLooksByHand(D) {
    for (const { length, sizes, free, ask: [size, align, looks, walked, place] } of HAND_LOOKS) {
        const pool = new D.RangeAllocator(length, 8), hs = sizes.map((n) => pool.alloc(n));
        for (const i of free) pool.free(hs[i]);
        const what = "by hand: length " + length + ", (" + size + ", " + align + "): ";
        same("S1", what + "visits", D.visits(pool, size, align), looks);
        same("S1", what + "walks", D.walks(pool, size), walked);
        const h = align === 0 ? pool.alloc(size) : pool.allocAligned(size, align);
        same("S1", what + "the answer", h > 0 ? pool.offsetOf(h) : h, place);
    }
    // the same two holes, and two units more that two blocks of 1 take: 4 of 4 blocks are live, so nothing is looked at
    const full = new D.RangeAllocator(263, 4), hs = [131, 1, 128, 1].map((n) => full.alloc(n));
    for (const h of [hs[0], hs[2]]) full.free(h);
    for (let i = 0; i < 2; i++) full.alloc(1);
    same("S1", "by hand: the blocks of the full table", layout(D.snapshot(full)),
        "0+131 131+1* 132+128 260+1* 261+1* 262+1*");
    same("S1", "by hand: no block left", [D.visits(full, 130), D.visits(full, 130, 4), D.walks(full, 130)].join(),
        "0,0,0");
}

// --- S2: two allocators, one stream --------------------------------------------------------------
/** [slots, seed, steps]: every step is recounted. In the last one alloc reads on behind the head of its own list. */
const PAIRS = [[16, 1, 3000], [16, 2, 1000], [256, 1, 2000], [256, 2, 1000], [128, 235, 400]];
export function checkS2(d) {
    const { pair: P, kernels: K, decoder: D, firstFit: F } = d;
    same("S2", "what the page offers", P.SLOTS.join() + " x " + P.PER_SLOT + ", sizes to 2^" + P.SIZE_BITS,
        "16,256,4096,16384 x 10, sizes to 2^7");
    let aligned = 0, walks = 0, apart = 0;
    for (const s of SETUPS) { // a stream without aligned requests is otherwise the same stream
        const a = K.createStream(s.seed, s.slots, s.sizeBits, s.least);
        const b = K.createStream(s.seed, s.slots, s.sizeBits, s.least, true);
        for (let i = 0; i < 3000; i++) {
            K.nextOp(a);
            K.nextOp(b);
            const x = Array.from(a.op);
            if (x[K.KIND] === K.ALIGNED) { aligned++; x[K.KIND] = K.ALLOC; x[K.ALIGN] = 0; }
            same("S2", "the plain stream of seed " + s.seed + " in step " + i, Array.from(b.op).join(), x.join());
        }
    }
    if (aligned === 0) throw new Error("coverage: no aligned request in the default streams");
    const counts = () => ({ requests: 0, last: 0, most: 0, sum: 0, refused: 0, overTwo: 0, walked: 0 });
    const told = (c) => ({ requests: c[P.REQUESTS], last: c[P.LAST], most: c[P.MOST], sum: c[P.SUM],
        refused: c[P.REFUSED], overTwo: c[P.OVER_TWO], walked: c[P.WALKED] });
    const note = (c, looks, granted, walked) => {
        c.requests++;
        c.last = looks;
        c.most = Math.max(c.most, looks);
        c.sum += looks;
        c.refused += granted ? 0 : 1;
        c.overTwo += looks > 2 ? 1 : 0;
        c.walked += walked ? 1 : 0;
    };
    const plain = JSON.stringify;
    for (const [slots, seed, steps] of PAIRS) {
        const pair = P.createPair(seed, slots), mine = K.createStream(seed, slots, 7, 0, true), T = pair.tlsf.pool;
        const FF = pair.first.pool, ours = counts(), theirs = counts(), at0 = slots + " slots, seed " + seed;
        same("S2", at0 + ": length and limit", [T.length, T.maxBlocks, FF.length, FF.maxBlocks].join(),
            [10 * slots, slots, 10 * slots, slots].join());
        const heldT = new Int32Array(slots), heldF = new Int32Array(slots); // units per slot, 0 = nothing
        let oneSide = 0;
        for (let i = 1; i <= steps; i++) {
            const at = at0 + ", step " + i + ": ", s = D.snapshot(T), f = F.firstFitSnapshot(FF);
            P.stepPair(pair);
            K.nextOp(mine);
            const op = mine.op, slot = op[K.SLOT], size = op[K.SIZE];
            same("S2", at + "the request", Array.from(pair.stream.op).join(), Array.from(op).join());
            if (op[K.KIND] === K.FREE) heldT[slot] = heldF[slot] = 0;
            else {
                const a = D.path(s, size), b = F.firstFitPath(f, size), okT = a.answer > 0, okF = b.index >= 0;
                const lists = a.steps.filter((x) => x.kind === "list").length; // one list only: it read on in there
                note(ours, a.visited, okT, lists === 1 && a.visited > 1);
                note(theirs, b.visited, okF, false);
                heldT[slot] = okT ? size : 0;
                heldF[slot] = okF ? size : 0;
                if (okT !== okF) oneSide++;
            }
            same("S2", at + "lite-tlsf", plain(told(pair.tlsfCounts)), plain(ours));
            same("S2", at + "first fit", plain(told(pair.firstCounts)), plain(theirs));
            // each side holds what this request asked for
            for (const [who, w, held] of [["lite-tlsf", pair.tlsf, heldT], ["first fit", pair.first, heldF]]) {
                const h = w.handles[slot];
                same("S2", at + who + " holds in slot " + slot, h === 0 ? 0 : w.pool.sizeOf(h), held[slot]);
            }
            const alone = heldT.reduce((n, x, k) => n + ((x !== 0) !== (heldF[k] !== 0) ? 1 : 0), 0);
            same("S2", at + "steps, granted by one side, held by one side", Array.from([P.STEPS, P.ONE_SIDE,
                P.HELD_APART], (k) => pair.bothCounts[k]).join(), [i, oneSide, alone].join());
            apart += alone;
        }
        walks += ours.walked;
    }
    if (walks === 0 || apart === 0) throw new Error("coverage: " + walks + " walks, " + apart + " blocks held apart");
    const ends = {};
    for (const slots of [4096, 16384]) { // the large ones: totals only, against the foil's own counter
        const pair = P.createPair(1, slots), mine = K.createStream(1, slots, 7, 0, true), at = slots + " slots: ";
        let requests = 0, refusedT = 0, refusedF = 0;
        for (let i = 0; i < 20000; i++) {
            P.stepPair(pair);
            K.nextOp(mine);
            if (mine.op[K.KIND] === K.FREE) continue;
            requests++;
            if (pair.tlsf.handles[mine.op[K.SLOT]] === 0) refusedT++;
            if (pair.first.handles[mine.op[K.SLOT]] === 0) refusedF++;
        }
        const t = told(pair.tlsfCounts), f = told(pair.firstCounts);
        same("S2", at + "requests", [t.requests, f.requests].join(), [requests, requests].join());
        same("S2", at + "refusals", [t.refused, f.refused].join(), [refusedT, refusedF].join());
        same("S2", at + "looks of first fit, by its own counter", f.sum, pair.first.pool.visited);
        const apart = pair.tlsf.handles.filter((h, k) => (h !== 0) !== (pair.first.handles[k] !== 0)).length;
        same("S2", at + "held by one side", pair.bothCounts[P.HELD_APART], apart);
        ends[slots] = { most: [t.most, f.most], sum: [t.sum, f.sum] };
    }
    return { aligned, walks, ends };
}

// --- S3, S4: the frozen traces -------------------------------------------------------------------
/**
 * What another program counted on the same traces: runFixed of benchmark/Matrix.mjs, with its own books and checks,
 * written down in .handoff/m/out/fill1/<name>.json. Per build: first = [number of the refused request, live units then]
 * in the seeds 0 to 3; requests, units = the sums of both numbers over all 40 seeds. points = HalfFit less lite-tlsf in
 * points of the range: the mean of the 40 differences and its standard error. label: benchmark/traces/MANIFEST.json.
 */
export const RECORD = {
    "phase-6M": { label: "synthetic", length: 1572864, plannedLive: 5494, points: "-3.97 +- 0.258",
        engine: { first: [[8890, 1568188], [8654, 1569617], [9322, 1568559], [9188, 1568250]], requests: 360350,
            units: 62730150 },
        half: { first: [[8641, 1477712], [8340, 1480620], [9140, 1510410], [9028, 1528497]], requests: 353066,
            units: 60235182 } },
    nodeperf: { label: "sizes measured, order assumed", length: 524288, plannedLive: 2106, points: "-9.83 +- 0.116",
        engine: { first: [[4775, 509247], [4780, 509475], [4829, 511640], [4647, 504999]], requests: 189635,
            units: 20333364 },
        half: { first: [[3017, 449479], [3174, 455024], [3256, 457799], [3169, 454915]], requests: 129160,
            units: 18272672 } },
    msg: { label: "synthetic", length: 262144, plannedLive: 1290, points: "-1.83 +- 0.150",
        engine: { first: [[4390, 256588], [4647, 258556], [4744, 257195], [4272, 256068]], requests: 183606,
            units: 10298475 },
        half: { first: [[4292, 254436], [4614, 256111], [4702, 255334], [4229, 246205]], requests: 179523,
            units: 10106118 } },
    grow: { label: "synthetic", length: 1048576, plannedLive: 1898, points: "0.13 +- 0.139",
        engine: { first: [[5110, 974784], [5138, 979520], [5023, 983744], [4204, 962688]], requests: 194625,
            units: 38530752 },
        half: { first: [[5110, 974784], [5138, 979520], [4956, 961024], [4204, 962688]], requests: 194983,
            units: 38585984 } },
};
const add = (list) => list.reduce((a, b) => a + b, 0);

/** HalfFit less lite-tlsf over the seeds of one entry of fills.json, in points of the range. */
export function difference(t) {
    const each = t.half.map((x, i) => (x - t.engine[i]) / t.length * 100), n = each.length, mean = add(each) / n;
    const error = Math.sqrt(add(each.map((x) => (x - mean) ** 2)) / (n - 1) / n);
    return { mean, error, clear: Math.abs(mean) >= 3 * error };
}
function fillsOf(d) { return JSON.parse(d.text("fills.json")); }

/** The requests of an op list: units asked for, live units before and after. Summed here, without fill.mjs. */
function requestsOf(ops) {
    const units = [], asked = [], before = [], after = [];
    let live = 0;
    for (let i = 0; i < ops.length; i++) {
        if (ops[i] < 0) { live -= units[-ops[i] - 1]; continue; }
        const id = ops[i] === 0 ? ops[i + 1] : units.length, size = ops[i] === 0 ? ops[i + 2] : ops[i];
        if (ops[i] === 0) i += 2;
        before.push(live);
        live += size - (units[id] || 0);
        units[id] = size;
        asked.push(size);
        after.push(live);
    }
    return { asked, before, after };
}
/** why(), against the free ranges as the live handles leave them, and against the lists as they are defined. */
function checkWhy(d, run, half, at) {
    const w = d.fill.why(run), used = [];
    run.handles.forEach((h, id) => { if (h !== 0) used.push([run.pool.offsetOf(h), run.sizes[id]]); });
    used.sort((a, b) => a[0] - b[0]).push([run.pool.length, 0]);
    const free = [];
    let end = 0;
    for (const [off, size] of used) { if (off > end) free.push(off - end); end = off + size; }
    const list = (n) => (half ? Math.floor(Math.log2(n)) : bookList(n)), largest = Math.max(0, ...free);
    same("S3", at + "why: size, free units, free ranges, the largest", [w.size, w.freeUnits, w.freeRanges, w.largest]
        .join(), [run.refused, add(free), free.length, largest].join());
    if (!(largest < run.refused)) throw new Red("S3", at + "refused, and " + largest + " units are free in one piece");
    const [lo, hi] = w.list, own = list(run.refused);
    same("S3", at + "why: the sizes of the list, " + lo + " to " + hi, [lo - 1, lo, hi, hi + 1].map((n) => n > 0
        && list(n) === own).join(), "false,true,true,false");
}
function played(d, Class, trace) {
    const r = d.fill.createFill(Class, trace);
    for (let i = 0; d.fill.stepFill(r); i++) if (i > r.ops.length) throw new Red("S3", "stepFill never ends");
    return r;
}
/** stepFill() on op lists that can be followed by hand. */
function checkFillByHand(d, Class) {
    const ends = (what, trace, want) => {
        const r = played(d, Class, trace), w = d.fill.why(r);
        same("S3", "by hand: " + what, [r.refused, r.count, r.live, r.at, Array.from(r.curve).join(" ")].join(), want);
        same("S3", "by hand: " + what + ": why() without a refusal", w === null, r.refused === 0);
        const end = [r.at, r.count, r.live].join();
        const again = d.fill.createFill(Class, trace);
        d.fill.rewindFill(again);
        same("S3", "by hand: " + what + ": done after a rewind", again.done, trace.ops.length === 0);
        same("S3", "by hand: " + what + ": a step after the end", d.fill.stepFill(r) + " " + [r.at, r.count, r.live],
            "false " + end);
    };
    // a resize asks for the new block first: 5 units do not fit beside the 6, although the 6 would become free
    ends("a resize that is refused", { length: 10, plannedLive: 2, ops: [6, 0, 0, 5] }, "5,1,6,4,6 6");
    // 6 -> 3 beside it, then the 6 are free: 3 live, 7 free as 6 + 1, so 7 units are refused
    ends("a resize", { length: 10, plannedLive: 3, ops: [6, 0, 0, 3, 7] }, "7,2,3,5,6 3 3");
    ends("no refusal", { length: 10, plannedLive: 2, ops: [4, 5, -1] }, "0,2,5,3,4 9");
    ends("no op", { length: 10, plannedLive: 2, ops: [] }, "0,0,0,0,");
    // -2 is no end of a trace: it says how many blocks it needs
    let said = "nothing";
    try { played(d, Class, { length: 10, plannedLive: 1, ops: [1, 1] }); } catch (e) { said = e.message; }
    same("S3", "by hand: a block too many", /answered -2 at request 2$/.test(said), true);
    for (const ops of [[1, -1, -1], [-1], [1, 0, 0], [1, 0, 1, 5], [1.5], [1, 0, 0, 0]]) {
        said = "nothing";
        try { played(d, Class, { length: 10, plannedLive: 2, ops }); } catch (e) { said = e.message; }
        same("S3", "by hand: the bad op list " + ops + " is refused", /^\[demo\] fill: /.test(said), true);
    }
}
/** fills.json and fill.mjs, without benchmark/traces: the table against RECORD, then seed 0 played on both builds. */
export async function checkS3(d) {
    const { decoder: D, fill: F } = d, half = await d.halfFit.loadHalfFit(d.text("../Tlsf.js")), met = {};
    checkFillByHand(d, D.RangeAllocator);
    checkFillByHand(d, half);
    const fills = fillsOf(d);
    same("S3", "the traces", fills.traces.map((t) => t.name).join(), Object.keys(RECORD).join());
    same("S3", "bytes of a unit", fills.unitBytes, 4);
    for (const t of fills.traces) {
        const want = RECORD[t.name], at = t.name + ": ";
        same("S3", at + "label, length, blocks, seeds, seed", [t.label, t.length, t.plannedLive, t.seeds, t.seed]
            .join(), [want.label, want.length, want.plannedLive, 40, 0].join());
        const need = requestsOf(t.ops);
        let last = 0;
        for (const [who, Class] of [["engine", D.RangeAllocator], ["half", half]]) {
            const table = t[who], rec = want[who], to = at + who + ", ";
            same("S3", to + "seeds in the table", table.length, 40);
            same("S3", to + "live units in the seeds 0 to 3", table.slice(0, 4).join(),
                rec.first.map((x) => x[1]).join());
            same("S3", to + "live units, sum of 40 seeds", add(table), rec.units);
            const r = played(d, Class, t);
            same("S3", to + "number of the refused request, live units", [r.refused > 0, r.count + 1, r.live].join(),
                [true, ...rec.first[0]].join());
            same("S3", to + "size that was refused", r.refused, need.asked[r.count]);
            for (let k = 0; k < r.count; k++) if (r.curve[k] !== need.after[k]) same("S3", to + "curve at " + k,
                r.curve[k], need.after[k]);
            same("S3", to + "end of the curve", r.curve[r.count], need.before[r.count]);
            checkWhy(d, r, who === "half", to);
            last = Math.max(last, r.at);
            // a hundred times back to the start: the instance is as new, and the same run follows
            const curve = r.curve.join();
            for (let k = 0; k < 100; k++) {
                F.rewindFill(r);
                for (let i = 0; i < 50 * k; i++) F.stepFill(r);
            }
            F.rewindFill(r);
            same("S3", to + "after the rewinds", [r.pool.liveBlocks, r.pool.freeBlocks, r.pool.freeUnits, r.count,
                r.live, r.at, r.done, r.refused, add(r.curve), add(r.handles), add(r.sizes)].join(),
            [0, 1, t.length, 0, 0, 0, false, 0, 0, 0, 0].join());
            while (F.stepFill(r));
            same("S3", to + "the run after the rewinds is the same", r.curve.join() === curve, true);
        }
        same("S3", at + "ops up to the later refusal", t.ops.length, last);
        const { mean, error } = difference(t);
        same("S3", at + "HalfFit less lite-tlsf", mean.toFixed(2) + " +- " + error.toFixed(3), want.points);
        met[t.name] = mean.toFixed(2) + " +- " + error.toFixed(3);
    }
    return met;
}
/**
 * The traces themselves: the first `seeds` seeds of each on both builds against RECORD and fills.json, and what
 * make-fills.mjs makes of them. d.makeFills: that file. loadTrace: of benchmark/Traces.mjs, which checks its files.
 */
export async function checkMade(d, loadTrace, seeds = 40) {
    const engine = d.decoder.RangeAllocator, half = await d.halfFit.loadHalfFit(d.text("../Tlsf.js"));
    const some = (name, o) => { const t = loadTrace(name, o); return { ...t, seeds: t.seeds.slice(0, seeds) }; };
    const have = fillsOf(d), made = d.makeFills.makeFills({ engine, half }, some);
    same("S3", "the traces made", made.traces.map((t) => t.name).join(), Object.keys(RECORD).join());
    made.traces.forEach((t, k) => {
        const want = have.traces[k], at = t.name + ", made: ";
        for (const who of ["engine", "half"]) {
            const first = RECORD[t.name][who].first;
            same("S3", at + who + ", seeds 0 to 3", t[who].slice(0, 4).join(), first.map((x) => x[1]).join());
            same("S3", at + who + ", as in the table", t[who].join(), want[who].slice(0, seeds).join());
        }
        same("S3", at + "number of ops", t.ops.length, want.ops.length);
        for (const f of ["label", "length", "plannedLive", "seed"]) same("S3", at + f, t[f], want[f]);
        same("S3", at + "ops", t.ops.join() === want.ops.join(), true);
    });
    if (seeds < 40) return 0;
    same("S3", "the text of fills.json is what make-fills.mjs prints", d.makeFills.printFills(made)
        === d.text("fills.json"), true);
    let runs = 0;
    for (const name in RECORD) {
        const t = loadTrace(name, { unitBytes: 4, stride: 0 });
        for (const [who, Class] of [["engine", engine], ["half", half]]) {
            let requests = 0;
            t.seeds.forEach((s, k) => {
                const at = name + ", seed " + k + ", " + who + ": ";
                const r = played(d, Class, { length: t.length, plannedLive: t.plannedLive, ops: s.ops });
                if (k < 4) same("S3", at + "request, live units", [r.count + 1, r.live].join(),
                    RECORD[name][who].first[k].join());
                checkWhy(d, r, who === "half", at);
                requests += r.count + 1;
                runs++;
            });
            same("S3", name + ", " + who + ": numbers of the refused requests, sum", requests,
                RECORD[name][who].requests);
        }
    }
    return runs;
}
/**
 * The page says of grow that HalfFit is not clearly worse there, and shows the other three because it is. Clearly = by
 * three standard errors or more. If the numbers move across that line, in either direction, the words are wrong.
 */
export function checkS4(d) {
    const said = {};
    for (const t of fillsOf(d).traces) {
        const { mean, error, clear } = difference(t);
        same("S4", t.name + ": HalfFit " + (t.name === "grow" ? "differs" : "is worse") + " by three standard errors ("
            + mean.toFixed(2) + " +- " + error.toFixed(3) + ")", t.name === "grow" ? clear : clear && mean < 0,
        t.name !== "grow");
        said[t.name] = (mean / error).toFixed(1) + " standard errors";
    }
    return said;
}

// --- S5: HalfFit ---------------------------------------------------------------------------------
/**
 * By hand. Allocate sizes, free two of them, the one at `free[1]` last, then ask. engine, half: places, or -1.
 *   172: 100 at 0, 70 at 101. One list per size step: 70 finds the 70, and 100 the 100. HalfFit has 64 to 127 in one
 *        list, its head is the 100: 70 is cut out of that, and 100 units are left as 30 and 70, so 100 are refused.
 *   49:  30 at 0, 17 at 31, both in the HalfFit list 16 to 31. The same thing below 32, where the library has a list
 *        for every size.
 */
const HAND_HALF = [
    { length: 172, sizes: [100, 1, 70, 1], free: [2, 0], ask: [70, 100], engine: [101, 0], half: [0, -1], left: 100 },
    { length: 49, sizes: [30, 1, 17, 1], free: [2, 0], ask: [17, 30], engine: [31, 0], half: [0, -1], left: 30 },
];
export async function checkS5(d) {
    const H = d.halfFit, text = d.text("../Tlsf.js"), half = await H.loadHalfFit(text), D = d.decoder;
    const places = (C, x) => {
        const p = new C(x.length, 8), hs = x.sizes.map((n) => p.alloc(n)), out = [];
        for (const i of x.free) p.free(hs[i]);
        for (const n of x.ask) {
            const h = p.alloc(n);
            out.push(h > 0 ? p.offsetOf(h) : h);
        }
        return out.join() + ", free " + p.freeUnits;
    };
    for (const x of HAND_HALF) {
        const at = "length " + x.length + ": ";
        same("S5", at + "lite-tlsf", places(D.RangeAllocator, x), x.engine.join() + ", free 0");
        same("S5", at + "HalfFit", places(half, x), x.half.join() + ", free " + x.left);
    }
    // the largest sizes need lines of their own: 26 lines, one per power of two, would end at 2^26 - 1
    const large = new half(2 ** 26, 1), h = large.alloc(1);
    same("S5", "HalfFit with a range of 2^26 units", h > 0 ? large.offsetOf(h) : h, 0);
    same("S5", "halfSizesOf", [1, 2, 3, 70, 128, 2 ** 30 - 1].map((n) => H.halfSizesOf(n).join("-")).join(),
        "1-1,2-3,2-3,64-127,128-255,536870912-1073741823");
    same("S5", "isHalfFit", H.isHalfFit(half) + ", " + H.isHalfFit(D.RangeAllocator), "true, false");
    // the three edits and no other: written down here a second time
    const lines = text.split("\n").filter((l) => l !== "    if (size < 32) return size;").map((l) => (l
        === "const ROWS = 26;" ? "const ROWS = 30;" : l === "    return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);"
        ? "    return f << 5;" : l));
    same("S5", "the source is Tlsf.js with three edits", H.halfFitSource(text) === lines.join("\n"), true);
    same("S5", "lines that went", text.split("\n").length - lines.length, 1);
    for (const anchor of ["    if (size < 32) return size;\n", "return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);",
        "const ROWS = 26;"]) {
        for (const [n, bad] of [[0, text.split(anchor).join("")], [2, text + anchor]]) {
            let said = "";
            try { H.halfFitSource(bad); } catch (e) { said = e.message; }
            same("S5", "a source with " + n + " of an anchor is refused: " + anchor, said.includes(n + " matches"),
                true);
        }
    }
}

// --- S6: the four mistakes -----------------------------------------------------------------------
/** "0+10* 10+20": place + size, * = used. */
function layout(s) { return Array.from(s.off, (o, i) => o + "+" + s.size[i] + (s.live[i] ? "*" : "")).join(" "); }
/** The library's own words when it refuses: the handle is in them. */
const REFUSES = (h) => "RangeError: [lite-tlsf] free: not a live handle: " + h;
/**
 * Worked out by hand: with maxBlocks 4 a handle is 16 x owner + row, row 1 is the first free range, so the first two
 * handles are 18 and 19, and the second owner of row 2 has 34. calls: [call, what came back, did it throw].
 */
const MISTAKES = {
    doubleFree: {
        facts: { a: 18, b: 19, firstError: "", secondError: "RangeError", unchanged: true, otherLive: true },
        calls: [["a = pool.alloc(10)", "18"], ["b = pool.alloc(20)", "19"], ["pool.free(a)", "no error"],
            ["pool.free(a)", REFUSES(18), true], ["pool.isLive(b)", "true"]],
        layout: "0+10 10+20* 30+70",
        own: (p) => { p.alloc(10); p.alloc(20); p.free(18); }, length: 100,
    },
    stale: {
        facts: { old: 18, now: 34, samePlace: true, place: 0, staleError: "RangeError", unchanged: true,
            ownerLive: true },
        calls: [["old = pool.alloc(10)", "18"], ["pool.alloc(20)", "19"], ["pool.free(old)", "no error"],
            ["now = pool.alloc(10)", "34"], ["pool.free(old)", REFUSES(18), true], ["pool.isLive(now)", "true"]],
        layout: "0+10* 10+20* 30+70",
        own: (p) => { p.alloc(10); p.alloc(20); p.free(18); p.alloc(10); }, length: 100,
    },
    foreign: {
        facts: { mine: 18, theirs: 18, lost: 30, foreignError: "", theirsLive: false, mineLive: true, lateMine: 18,
            lateTheirs: 34, lateError: "RangeError", lateTheirsLive: true },
        calls: [["mine = first.alloc(10)", "18"], ["theirs = second.alloc(30)", "18"],
            ["second.free(mine)", "no error"], ["second.isLive(theirs)", "false"],
            ["first.isLive(mine)", "true"], ["mine = third.alloc(10)", "18"], ["theirs = fourth.alloc(30)", "18"],
            ["fourth.free(theirs)", "no error"],
            ["theirs = fourth.alloc(30)", "34"], ["fourth.free(mine)", REFUSES(18), true],
            ["fourth.isLive(theirs)", "true"]],
        layout: "0+100",
        own: (p) => { p.alloc(30); p.free(18); }, length: 100,
    },
    overrun: { // 20 bytes from 0 on: the 16 of A, and the first 4 of B
        facts: { a: 18, b: 19, written: 20, from: 16, bytesBefore: Array(16).fill(2),
            bytesAfter: [9, 9, 9, 9, ...Array(12).fill(2)], changed: 4, unchanged: true, bLive: true, freeError: "",
            freeUnits: 48 },
        calls: [["a = pool.alloc(16)", "18"], ["b = pool.alloc(16)", "19"],
            ["bytes.fill(9, pool.offsetOf(a), pool.offsetOf(a) + 20)", "no error"], ["pool.isLive(b)", "true"],
            ["pool.free(b)", "no error"]],
        layout: "0+16* 16+48",
        own: (p) => { p.alloc(16); p.alloc(16); p.free(19); }, length: 64,
    },
};
/** The four functions of break-it.mjs against MISTAKES, and each instance shown against one that is played here. */
export function checkS6(d) {
    const D = d.decoder;
    for (const name in MISTAKES) {
        const want = MISTAKES[name], { calls, snap, ...facts } = d.breakIt[name]();
        const keys = [...new Set([...Object.keys(facts), ...Object.keys(want.facts)])].sort();
        for (const k of keys) same("S6", name + ": " + k, JSON.stringify(facts[k]), JSON.stringify(want.facts[k]));
        same("S6", name + ": number of calls", calls.length, want.calls.length);
        want.calls.forEach(([call, gave, threw = false], i) => same("S6", name + ": call " + (i + 1),
            [calls[i].call, calls[i].gave, calls[i].threw].join(" -> "), [call, gave, threw].join(" -> ")));
        same("S6", name + ": the blocks shown", layout(snap), want.layout);
        const pool = new D.RangeAllocator(want.length, 4);
        want.own(pool);
        same("S6", name + ": the instance shown is one with these calls", snapshotText(snap),
            snapshotText(D.snapshot(pool)));
    }
    return Object.keys(MISTAKES).length;
}
