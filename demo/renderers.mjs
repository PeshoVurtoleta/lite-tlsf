/**
 * renderers.mjs -- pictures and texts from a snapshot (snapshot.mjs). Pure: no allocator, no page, no memory of the
 * last call.
 *
 * A renderer declares the fields it reads. model(snap) takes exactly these; everything else works on the model alone:
 *   strip   draw(g, m, geom), text(m)          the range, blocks to scale
 *   table   cells(m, from, to)                 one row per block, as strings
 *   lists   draw(g, m, geom), text(m), held(m) the lists of free blocks and the two levels of bits
 *   panel   cells(m)                           the numbers, as [name, string]
 *   curve   draw(g, m, geom), text(m)          units in use after each request, for two builds; not from a snapshot
 * geom = { x, y, w, h, colors, ... }. Cold code: it makes strings and is called on a click, or about 10 times a second.
 * Colour is never the only sign: used = filled, free = hatched, changed = thick frame, looked at = a dot. In the
 * lists a dot stands for a number that has no room in its cell; note() says so.
 * The //#name .. //#end marks are read by the test, which plants a fault for every declared field between them.
 * MIT (c) Zahary Shinikchiev
 */
import { COLUMNS, LINES, pick } from "./snapshot.mjs";

export const FONT = "12px ui-monospace, Menlo, Consolas, monospace";

/** 12345 -> "12,345". */
export function num(n) {
    const s = String(Math.abs(n));
    let out = "";
    for (let i = 0; i < s.length; i++) out += (i > 0 && (s.length - i) % 3 === 0 ? "," : "") + s[i];
    return n < 0 ? "-" + out : out;
}

function hatch(g, x, y, w, h, color) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    for (let k = x - h - (x - h) % 6; k < x + w; k += 6) {
        g.moveTo(k, y + h);
        g.lineTo(k + h, y);
    }
    g.stroke();
    g.restore();
}

function frame(g, x, y, w, h, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.strokeRect(x + width / 2, y + width / 2, Math.max(w - width, 0.5), Math.max(h - width, 0.5));
}

//#strip
const STRIP = ["length", "off", "size", "live"];
export const strip = {
    fields: STRIP,
    model(snap) { return pick("strip", snap, STRIP); },

    /** Units per pixel column in use, when the blocks are too many to be drawn one by one; else null. */
    columns(m, w) {
        const n = m.off.length, px = Math.floor(w);
        if (n * 4 <= px) return null;
        const used = new Float64Array(px), per = m.length / px;
        for (let i = 0; i < n; i++) {
            if (m.live[i] === 0) continue;
            const a = m.off[i], b = a + m.size[i];
            for (let c = Math.floor(a / per); c < px && c * per < b; c++) {
                used[c] += Math.min(b, (c + 1) * per) - Math.max(a, c * per);
            }
        }
        return { used, per };
    },

    /** geom.changed = index of a block to frame, geom.seen = indexes to mark with a dot, geom.cursor = index of the
     * block that is chosen: a wedge at the top edge, which can be seen on a block of one pixel too. */
    draw(g, m, geom) {
        const { x, y, w, h, colors } = geom, scale = w / m.length;
        g.font = FONT;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = colors.hole;
        g.fillRect(x, y, w, h);
        const cols = strip.columns(m, w);
        if (cols !== null) {
            g.fillStyle = colors.used;
            for (let c = 0; c < cols.used.length; c++) {
                const tall = h * cols.used[c] / cols.per;
                g.fillRect(x + c, y + h - tall, 1, tall);
            }
        } else {
            for (let i = 0; i < m.off.length; i++) {
                const a = x + m.off[i] * scale, wide = m.size[i] * scale;
                if (m.live[i] === 1) {
                    g.fillStyle = colors.used;
                    g.fillRect(a, y, wide, h);
                } else {
                    hatch(g, a, y, wide, h, colors.hatch);
                }
                frame(g, a, y, wide, h, colors.edge, 1);
                const label = num(m.size[i]);
                if (wide > label.length * 8 + 6) {
                    if (m.live[i] === 0) {
                        g.fillStyle = colors.hole;
                        g.fillRect(a + wide / 2 - label.length * 4 - 3, y + h / 2 - 9, label.length * 8 + 6, 18);
                    }
                    g.fillStyle = m.live[i] === 1 ? colors.onUsed : colors.ink;
                    g.fillText(label, a + wide / 2, y + h / 2);
                }
            }
        }
        for (const i of geom.seen || []) {
            g.fillStyle = colors.seen;
            g.beginPath();
            g.arc(x + (m.off[i] + m.size[i] / 2) * scale, y + h - 6, 3, 0, 7);
            g.fill();
        }
        const c = geom.changed;
        if (c !== undefined && c >= 0) frame(g, x + m.off[c] * scale, y, Math.max(m.size[c] * scale, 4), h,
            colors.changed, 3);
        frame(g, x, y, w, h, colors.edge, 1);
        const k = geom.cursor;
        if (k !== undefined && k >= 0) {
            const mid = Math.min(Math.max(x + (m.off[k] + 0.5 * m.size[k]) * scale, x + 9), x + w - 9);
            strip.wedge(g, mid, y, 9, colors.hole);
            strip.wedge(g, mid, y, 6, colors.ink);
        }
    },
    /** A triangle that hangs from the top edge, its point at `mid`. */
    wedge(g, mid, y, r, color) {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(mid - r, y);
        g.lineTo(mid + r, y);
        g.lineTo(mid, y + 1.5 * r);
        g.fill();
    },

    /** What the picture of this width leaves out, or "". */
    note(m, w) {
        if (strip.columns(m, w) === null) return "";
        return " Too many to draw one by one, " + num(m.off.length) + " blocks on " + num(Math.floor(w))
            + " pixels: the height of a column shows how much of it is used.";
    },
    text(m) {
        let used = 0, blocks = 0, largest = 0;
        for (let i = 0; i < m.size.length; i++) {
            if (m.live[i] === 1) { used += m.size[i]; blocks++; } else if (m.size[i] > largest) largest = m.size[i];
        }
        const holes = m.size.length - blocks;
        return num(m.length) + " units: " + num(used) + " used by " + num(blocks)
            + (blocks === 1 ? " block, " : " blocks, ")
            + num(m.length - used) + " free in " + num(holes) + (holes === 1 ? " piece" : " pieces")
            + (holes > 0 ? ", the largest has " + num(largest) : "") + ".";
    },
};
//#end

//#table
const TABLE = ["row", "off", "size", "live", "handle", "uses", "before", "after", "usesPerRow"];
export const table = {
    fields: TABLE,
    head: ["Entry", "Starts at", "Size", "State", "Entry before", "Entry after", "Owner no.", "Handle"],
    model(snap) { return pick("table", snap, TABLE); },
    /** Strings of the blocks from .. to - 1. "Entry" is the README's word for a row of the allocator's table. */
    cells(m, from = 0, to = m.row.length) {
        const out = [];
        for (let i = Math.max(from, 0); i < Math.min(to, m.row.length); i++) {
            const live = m.live[i] === 1;
            out.push([
                num(m.row[i]), num(m.off[i]), num(m.size[i]), live ? "used" : "free",
                m.before[i] === 0 ? "none" : num(m.before[i]), m.after[i] === 0 ? "none" : num(m.after[i]),
                m.uses[i] === 0 ? "worn out" : (live ? "" : "next: ") + num(m.uses[i]) + " of " + num(m.usesPerRow),
                live ? String(m.handle[i]) : m.handle[i] === 0 ? "none" : "next: " + String(-m.handle[i]),
            ]);
        }
        return out;
    },
};
//#end

//#lists
const LISTS = ["lineBits", "columnBits", "heads", "row", "nextFree"];
export const lists = {
    fields: LISTS,
    model(snap) { return pick("lists", snap, LISTS); },

    /** Free blocks per list, counted by walking every list. */
    held(m) {
        const at = new Map(), out = new Int32Array(m.heads.length);
        for (let i = 0; i < m.row.length; i++) at.set(m.row[i], i);
        for (let k = 0; k < out.length; k++) {
            for (let r = m.heads[k]; r !== 0; r = m.nextFree[at.get(r)]) {
                if (!at.has(r)) throw new Error("[demo] list " + k + " names row " + r + ", which is no block");
                if (++out[k] > m.row.length) throw new Error("[demo] list " + k + " has no end");
            }
        }
        return out;
    },

    /** Room left of the cells for the line's own bit and its smallest size. */
    gutter: 58,
    cell(geom) { return { cw: (geom.w - lists.gutter) / COLUMNS, ch: geom.h / geom.lines }; },
    /** The list under a point, or -1. */
    hit(px, py, geom) {
        const { cw, ch } = lists.cell(geom);
        const c = Math.floor((px - geom.x - lists.gutter) / cw), l = Math.floor((py - geom.y) / ch);
        return c >= 0 && c < COLUMNS && l >= 0 && l < geom.lines ? l * COLUMNS + c : -1;
    },

    /** Has the number n room in a cell of this width? A digit is a little over 7 pixels wide. A single one is always
     * written: in the narrowest cell of the lesson it touches the edges and can still be read. */
    fits(n, cw) { return n < 10 || num(n).length * 8 <= cw; },

    /** geom.lines = lines to draw; geom.steps = path steps; geom.target = the list to frame; geom.cursor = keyboard
     * place. */
    draw(g, m, geom) {
        const { x, y, lines, colors } = geom, { cw, ch } = lists.cell(geom), held = lists.held(m);
        const x0 = x + lists.gutter;
        g.font = FONT;
        g.textBaseline = "middle";
        for (let l = 0; l < lines; l++) {
            const top = y + l * ch, on = (m.lineBits >>> l & 1) === 1;
            g.fillStyle = colors.ink;
            g.textAlign = "right";
            g.fillText(l === 0 ? "0" : num(COLUMNS << (l - 1)), x0 - 20, top + ch / 2);
            g.fillStyle = on ? colors.used : colors.hole;
            g.fillRect(x0 - 15, top + ch / 2 - 5, 10, 10);
            frame(g, x0 - 15, top + ch / 2 - 5, 10, 10, colors.edge, 1);
            for (let c = 0; c < COLUMNS; c++) {
                const k = l * COLUMNS + c, a = x0 + c * cw;
                const bit = (m.columnBits[l] >>> c & 1) === 1;
                g.fillStyle = bit ? colors.used : colors.hole;
                g.fillRect(a, top, cw, ch);
                frame(g, a, top, cw, ch, colors.grid, 1);
                if (held[k] > 0) {
                    g.fillStyle = colors.onUsed;
                    g.textAlign = "center";
                    if (lists.fits(held[k], cw)) {
                        g.fillText(num(held[k]), a + cw / 2, top + ch / 2);
                    } else {
                        g.beginPath();
                        g.arc(a + cw / 2, top + ch / 2, 2, 0, 7);
                        g.fill();
                    }
                }
            }
        }
        for (const s of geom.steps || []) {
            g.fillStyle = colors.seen;
            // a bar along the bits that count; if none is left in the picture, a mark of 3 x 3 pixels at the end
            if (s.kind === "columns" && s.line < lines) {
                const a = Math.min(s.from * cw, COLUMNS * cw - 3);
                g.fillRect(x0 + a, y + (s.line + 1) * ch - 3, COLUMNS * cw - a, 3);
            } else if (s.kind === "lines") {
                const a = Math.min(s.from * ch, lines * ch - 3);
                g.fillRect(x0 - 4, y + a, 3, lines * ch - a);
            } else if (s.kind === "list") {
                lists.box(g, geom, s.list, colors.seen, 2);
            }
        }
        if (geom.target >= 0) lists.box(g, geom, geom.target, colors.changed, 3);
        if (geom.cursor >= 0) lists.box(g, geom, geom.cursor, colors.ink, 2);
    },
    box(g, geom, k, color, width) {
        const { cw, ch } = lists.cell(geom), l = Math.floor(k / COLUMNS);
        if (l < geom.lines) frame(g, geom.x + lists.gutter + k % COLUMNS * cw - 1, geom.y + l * ch - 1, cw + 2, ch + 2,
            color, width);
    },

    /** What the picture with this geom leaves out, or "": the lines below the last one, numbers without room. */
    note(m, geom) {
        const held = lists.held(m), { cw } = lists.cell(geom), end = geom.lines * COLUMNS;
        let below = 0, dots = false;
        for (let k = 0; k < held.length; k++) {
            if (k >= end) below += held[k];
            else if (held[k] > 0 && !lists.fits(held[k], cw)) dots = true;
        }
        const out = LINES - geom.lines;
        return (out === 0 ? "" : " Not drawn: " + (out === 1 ? "the last line" : "the last " + num(out) + " lines")
                + ", for sizes from " + num(COLUMNS << (geom.lines - 1)) + " up, with " + num(below)
                + (below === 1 ? " free block." : " free blocks."))
            + (dots ? " A dot in a cell stands for a number that has no room there." : "");
    },
    text(m) {
        const held = lists.held(m);
        let blocks = 0, some = 0;
        for (const n of held) { blocks += n; if (n > 0) some++; }
        return num(blocks) + (blocks === 1 ? " free block in " : " free blocks in ") + num(some)
            + (some === 1 ? " list." : " lists.") + " Every other list is empty.";
    },
};
//#end

//#panel
const PANEL = ["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks", "row", "rows", "rowsWorn",
    "noSpace", "noBlocks", "typedBytes"];
export const panel = {
    fields: PANEL,
    model(snap) { return pick("panel", snap, PANEL); },
    cells(m) {
        return [
            ["Length", num(m.length) + " units"],
            ["Units used", num(m.usedUnits)],
            ["Units free", num(m.freeUnits)],
            ["Blocks in use", num(m.liveBlocks) + " of at most " + num(m.maxBlocks)],
            ["Free pieces", num(m.freeBlocks)],
            ["Table entries in use", num(m.row.length) + " of " + num(m.rows)],
            ["Entries worn out", num(m.rowsWorn)],
            ["Answers -1, no space", num(m.noSpace)],
            ["Answers -2, no blocks", num(m.noBlocks)],
            ["Size of the table", num(m.typedBytes) + " bytes"],
        ];
    },
};
//#end

//#curve
/**
 * Units in use after each request, for two builds that get the same requests. The model comes from no snapshot:
 *   length    units of the range: the top edge
 *   requests  requests in the whole trace: the right edge
 *   a, b      { name, curve, count, refused }, one for each build
 *             curve    Float64Array, curve[k] = units in use after request k + 1, for k < count. After a refusal also
 *                      curve[count]: the units in use at that moment
 *             count    requests served      refused    0, or the size that found no space
 * The live units come from the trace, so both lines are the same until one build refuses. model() refuses others. That
 * is why a is a double line and b a dashed one between its two edges: ink on the colour of the ground. Neither is told
 * apart by its colour. The refusal of a is a ring, that of b a cross.
 */
const CURVE = ["length", "requests", "a", "b"], SIDE = ["name", "curve", "count", "refused"];
const DASH = [6, 5], SOLID = [];
function side(who, x, requests) {
    const bad = (what) => { throw new Error("[demo] curve: " + who + ": " + what); };
    if (x === null || typeof x !== "object") bad("no line");
    for (const f of SIDE) if (!Object.hasOwn(x, f)) bad("no field " + f);
    const { name, curve: line, count, refused } = x;
    if (typeof name !== "string" || name === "") bad("name is no text");
    if (!(line instanceof Float64Array)) bad("curve is not a Float64Array");
    for (const [f, v] of [["count", count], ["refused", refused]]) {
        if (!Number.isInteger(v) || v < 0) bad(f + " is not a whole number from 0 up");
    }
    if (count > requests || line.length < count) bad("more requests served than there are");
    if (refused > 0 && (count === requests || line.length === count)) bad("a refusal behind the last request");
    return { name, curve: line, count, refused };
}
export const curve = {
    fields: CURVE,
    /** Height of the two names above the plot, and the room left and right of it for the marks. */
    head: 42,
    pad: 8,
    model(run) {
        if (run === null || typeof run !== "object") throw new Error("[demo] curve: no run");
        for (const f of CURVE) if (!Object.hasOwn(run, f)) throw new Error("[demo] curve: no field " + f);
        const { length, requests } = run;
        for (const [f, v] of [["length", length], ["requests", requests]]) {
            if (!Number.isInteger(v) || v < 1) throw new Error("[demo] curve: " + f + " is not a whole number above 0");
        }
        const a = side("a", run.a, requests), b = side("b", run.b, requests);
        for (let k = 0; k < Math.min(a.count, b.count); k++) {
            if (a.curve[k] !== b.curve[k]) {
                throw new Error("[demo] curve: the lines part at request " + (k + 1) + ", before any refusal");
            }
        }
        for (const [who, s] of [["a", a], ["b", b]]) {
            for (let k = 0; k < s.count + (s.refused > 0 ? 1 : 0); k++) {
                if (!(s.curve[k] >= 0 && s.curve[k] <= length)) {
                    throw new Error("[demo] curve: " + who + ": request " + (k + 1) + " is outside the range");
                }
            }
        }
        return { length, requests, a, b };
    },

    /** One point for so many requests. */
    every(m, w) { return Math.max(1, Math.ceil(m.requests / Math.max(1, Math.floor(w - 2 * curve.pad)))); },
    draw(g, m, geom) {
        const { x, y, w, h, colors } = geom, left = x + curve.pad, wide = w - 2 * curve.pad;
        const top = y + curve.head, tall = h - curve.head;
        const at = { every: curve.every(m, w), x: (k) => left + k / m.requests * wide,
            y: (v) => top + tall - v / m.length * tall };
        g.font = FONT;
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillStyle = colors.hole;
        g.fillRect(left, top, wide, tall);
        for (let q = 1; q < 4; q++) {
            g.fillStyle = colors.grid;
            g.fillRect(left, top + q * tall / 4, wide, 1);
        }
        frame(g, left, top, wide, tall, colors.edge, 1);
        // the pens of a line, in order: [colour, width, dash]
        const double = [[colors.used, 6, SOLID], [colors.hole, 3, SOLID]], dashed = [[colors.ink, 1.5, DASH]];
        curve.line(g, m.a, at, double);
        curve.line(g, m.b, at, dashed);
        curve.name(g, m.a, left, y + 10, colors, double);
        curve.name(g, m.b, left, y + 30, colors, dashed);
        if (m.a.refused > 0) {
            curve.ring(g, at.x(m.a.count + 1), at.y(m.a.curve[m.a.count]), colors.changed);
            curve.ring(g, left + 16, y + 10, colors.changed);
        }
        if (m.b.refused > 0) {
            curve.cross(g, at.x(m.b.count + 1), at.y(m.b.curve[m.b.count]), colors.changed);
            curve.cross(g, left + 16, y + 30, colors.changed);
        }
    },
    pen(g, color, width, dash) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.setLineDash(dash);
        g.beginPath();
    },
    line(g, s, at, pens) {
        for (const [color, width, dash] of pens) {
            curve.pen(g, color, width, dash);
            g.moveTo(at.x(0), at.y(0));
            for (let k = at.every; k < s.count; k += at.every) g.lineTo(at.x(k), at.y(s.curve[k - 1]));
            if (s.count > 0) g.lineTo(at.x(s.count), at.y(s.curve[s.count - 1]));
            if (s.refused > 0) g.lineTo(at.x(s.count + 1), at.y(s.curve[s.count]));
            g.stroke();
        }
        g.setLineDash(SOLID);
    },
    /** A piece of the line, and what it is. */
    name(g, s, x, y, colors, pens) {
        for (const [color, width, dash] of pens) {
            curve.pen(g, color, width, dash);
            g.moveTo(x, y);
            g.lineTo(x + 32, y);
            g.stroke();
        }
        g.setLineDash(SOLID);
        g.fillStyle = colors.ink;
        g.fillText(s.name + (s.refused > 0 ? ": no space at request " + num(s.count + 1) : ""), x + 40, y);
    },
    ring(g, x, y, color) {
        curve.pen(g, color, 2.5, SOLID);
        g.arc(x, y, 6, 0, 7);
        g.stroke();
    },
    cross(g, x, y, color) {
        curve.pen(g, color, 2.5, SOLID);
        g.moveTo(x - 5, y - 5);
        g.lineTo(x + 5, y + 5);
        g.moveTo(x - 5, y + 5);
        g.lineTo(x + 5, y - 5);
        g.stroke();
    },

    /** What the picture of this width leaves out, or "". */
    note(m, w) {
        const n = curve.every(m, w);
        return n === 1 ? "" : " Drawn: one point for every " + num(n) + " requests, and the last one.";
    },
    text(m) {
        const one = (s, mark) => {
            if (s.refused === 0) {
                return s.name + " has served " + num(s.count) + " of " + num(m.requests) + " requests.";
            }
            const live = s.curve[s.count], part = Math.round(1000 * live / m.length);
            return s.name + " found no space for request " + num(s.count + 1) + ", which asked for " + num(s.refused)
                + (s.refused === 1 ? " unit" : " units") + ". Then " + num(live) + " of " + num(m.length)
                + " units were in use, " + num(Math.floor(part / 10)) + "." + part % 10 + "% (" + mark + ").";
        };
        return "The line is the number of units in use, up to the whole range at the top edge. " + one(m.a, "the ring")
            + " " + one(m.b, "the cross");
    },
};
//#end

/** Step 1 of the lesson: every mesh in a buffer of its own. One box per buffer, as wide as its mesh, in lines. */
export function drawBuffers(g, sizes, geom) {
    const { x, y, w, h, colors } = geom;
    let total = 0;
    for (const n of sizes) total += n;
    for (let rows = 1; rows < 40; rows++) { // as few lines as possible
        const tall = h / rows, scale = (w * rows * 0.86 - sizes.length * 3) / total;
        if (!(scale > 0)) continue;
        const put = [];
        let a = 0, line = 0;
        for (const n of sizes) {
            const wide = Math.max(n * scale, 2);
            if (a > 0 && a + wide > w) { a = 0; line++; }
            put.push(a, line, Math.min(wide, w));
            a += wide + 3;
        }
        if (line >= rows) continue;
        for (let i = 0; i < put.length; i += 3) {
            g.fillStyle = colors.used;
            g.fillRect(x + put[i], y + put[i + 1] * tall, put[i + 2], tall - 3);
            frame(g, x + put[i], y + put[i + 1] * tall, put[i + 2], tall - 3, colors.edge, 1);
        }
        return;
    }
}
