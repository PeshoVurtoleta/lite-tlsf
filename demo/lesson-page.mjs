/**
 * lesson-page.mjs -- puts lesson.mjs on the page. Holds no fact of its own: words come from say() / fill(), pictures
 * from the renderers. Handlers only note what was asked and wake one frame; that frame reads nothing from the layout:
 * widths come from a ResizeObserver. The slider redraws at most about 10 times a second.
 * MIT (c) Zahary Shinikchiev
 */
import { STEPS, fill, say } from "./lesson.mjs";
import { drawBuffers, lists, num, strip, table } from "./renderers.mjs";
import { VERSION } from "./decoder.mjs";
import { COLUMNS } from "./snapshot.mjs";

const $ = (id) => document.getElementById(id);
const $question = $("question"), $lead = $("lead"), $steps = $("steps"), $guess = $("guess"), $verdict = $("verdict");
const $legend = $guess.querySelector("legend"), $options = $guess.querySelector(".options");
const $slide = $("slide"), $slideName = $slide.querySelector("span"), $slider = $slide.querySelector("input");
const $actions = $("actions"), $said = $("said"), $remember = $("remember"), $back = $("back");
const $again = $("again"), $next = $("next");
const $counters = $("counters"), $rows = $("rows"), $rowsFact = $rows.querySelector(".fact"), $lists = $("lists");
const $listsFact = $("lists-fact"), $listsCanvas = $lists.querySelector("canvas"), $foot = $("foot");

const COLORS = ["ink", "used", "onUsed", "hole", "hatch", "edge", "grid", "changed", "seen"];
const VARS = COLORS.map((k) => "--" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
const colors = {};
const AROUND = 3; // rows shown on each side of the changed one
const SLIDE_MS = 100;

/** Everything that is drawn on a canvas: size from the observer, never read back. */
const surfaces = new Map();
for (const $canvas of document.querySelectorAll("canvas")) {
    surfaces.set($canvas, { $canvas, g: $canvas.getContext("2d"), w: 0, h: 0 });
}
const $strips = [$("strip-a"), $("strip-b")].map(($box) => ({
    $box, $name: $box.querySelector("h3"), $fact: $box.querySelector(".fact"),
        surface: surfaces.get($box.querySelector("canvas")),
}));
const $buffers = $("buffers"), $buffersFact = $("buffers-fact"),
    buffersSurface = surfaces.get($buffers.querySelector("canvas"));
const listsSurface = surfaces.get($listsCanvas);

let step = STEPS[0], state = null, frame = 0, wantDraw = false, slideTo = 0, slideAt = 0;
const visited = new Set();
const listsGeom = { x: 0, y: 0, w: 0, h: 0, lines: 1, colors, steps: null, target: -1, cursor: -1 };

// --- drawing -------------------------------------------------------------------------------------
function readColors() {
    const css = getComputedStyle(document.documentElement);
    for (let i = 0; i < COLORS.length; i++) colors[COLORS[i]] = css.getPropertyValue(VARS[i]).trim();
}
/** A cleared context in CSS pixels, or null while the canvas has no size yet. */
function clear(surface) {
    const { $canvas, g, w, h } = surface;
    if (w === 0 || h === 0) return null;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if ($canvas.width !== pw || $canvas.height !== ph) { $canvas.width = pw; $canvas.height = ph; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return g;
}
function drawAll() {
    const view = state.view;
    if (view.buffers) {
        const g = clear(buffersSurface);
        if (g !== null) drawBuffers(g, view.buffers, { x: 0, y: 0, w: buffersSurface.w, h: buffersSurface.h, colors });
    }
    for (let i = 0; i < $strips.length; i++) {
        const one = view.strips ? view.strips[i] : undefined;
        if (one === undefined) continue;
        const { surface } = $strips[i], g = clear(surface);
        if (g === null) continue;
        const m = strip.model(one.snap);
        const dots = one.seen && one.seen.length > 0 ? " A dot marks a hole that was looked at." : "";
        text($strips[i].$fact, strip.text(m) + strip.note(m, surface.w) + dots);
        strip.draw(g, m, { x: 0, y: 0, w: surface.w, h: surface.h, colors, changed: one.changed,
            seen: one.seen });
    }
    if (view.lists) {
        const g = clear(listsSurface);
        if (g !== null) {
            const { snap, lines, steps = null, target = -1, cursor = -1 } = view.lists;
            Object.assign(listsGeom, { w: listsSurface.w, h: listsSurface.h, lines, steps, target,
                cursor: step.toggle ? cursor : -1 });
            lists.draw(g, lists.model(snap), listsGeom);
        }
    }
}
function onFrame(now) {
    frame = 0;
    if (slideTo !== 0) {
        if (now - slideAt < SLIDE_MS) { wake(); return; }
        slideAt = now;
        const size = slideTo;
        slideTo = 0;
        $said.setAttribute("aria-live", "off"); // the slider speaks its own value
        tell(step.slide(state, size));
        refresh();
    }
    if (wantDraw) {
        wantDraw = false;
        drawAll();
    }
}
function wake() { if (frame === 0) frame = requestAnimationFrame(onFrame); }
function redraw() { wantDraw = true; wake(); }

// --- words and tables ----------------------------------------------------------------------------
function text($el, s) { if ($el.textContent !== s) $el.textContent = s; }
function rowOf(tag, cells) {
    const $tr = document.createElement("tr");
    for (const c of cells) {
        const $c = document.createElement(tag);
        $c.textContent = c;
        if (tag === "th") $c.scope = "col";
        $tr.append($c);
    }
    return $tr;
}
function fillTable($box, head, rows) {
    $box.querySelector("thead").replaceChildren(rowOf("th", head));
    $box.querySelector("tbody").replaceChildren(...rows);
}
/** Everything but the canvases, from state.view. */
function refresh() {
    const view = state.view;
    $buffers.hidden = !view.buffers;
    if (view.buffers) text($buffersFact, num(view.buffers.length)
        + " buffers, one box each, as wide as its mesh is large.");
    for (let i = 0; i < $strips.length; i++) {
        const one = view.strips ? view.strips[i] : undefined;
        $strips[i].$box.hidden = one === undefined;
        if (one === undefined) continue;
        text($strips[i].$name, one.label);
        text($strips[i].$fact, strip.text(strip.model(one.snap)));
    }
    $counters.hidden = !view.counters;
    if (view.counters) fillTable($counters, view.counters.head, view.counters.rows.map((r) => rowOf("td", r)));
    $lists.hidden = !view.lists;
    if (view.lists) showListsFact();
    $rows.hidden = !view.table;
    if (view.table) {
        const m = table.model(view.table.snap), n = m.row.length, mid = view.table.around;
        const from = Math.max(0, Math.min(mid - AROUND, n - 2 * AROUND - 1)), to = Math.min(n, from + 2 * AROUND + 1);
        const changed = view.strips.length > 0 && view.strips[view.strips.length - 1].changed >= 0 ? mid : -1;
        const rows = table.cells(m, from, to).map((c) => rowOf("td", c));
        if (changed >= from && changed < to) {
            rows[changed - from].className = "changed";
            if (changed > from) rows[changed - from - 1].className = "next";
            if (changed + 1 < to) rows[changed - from + 1].className = "next";
        }
        fillTable($rows, table.head, rows);
        text($rowsFact, "One entry for each block, used or free, in the order of the range. "
            + (to - from < n ? "Shown: " + num(to - from) + " of " + num(n) + "." : ""));
    }
    for (const $b of $actions.children) $b.disabled = $b.action.needs !== undefined && !$b.action.needs(state);
    redraw();
}
function showListsFact() {
    const { snap, cursor, steps } = state.view.lists;
    let s = lists.text(lists.model(snap));
    if (steps) {
        s += " Thin frame: a list that was looked at. Lines: bits that were read. Thick frame: the right list.";
    }
    if (step.toggle && cursor >= 0) {
        s += " Marked: line " + num(Math.floor(cursor / COLUMNS)) + ", column " + num(cursor % COLUMNS) + ".";
    }
    text($listsFact, s);
}
function tell(name) { text($said, say(step, state, name)); }
function option(o) { return typeof o === "number" ? num(o) : fill(o, state.facts); }

/** After an action: what it said, and whether the guess was right. */
function after(name) {
    slideTo = 0; // a move that was not drawn yet is over
    $said.setAttribute("aria-live", "polite");
    tell(name);
    if (step.slider) $slider.value = state.facts.size;
    const right = step.guess.right(state.facts), $picked = $options.querySelector("input:checked");
    if ($picked !== null && right >= 0) {
        const guess = Number($picked.value);
        text($verdict, guess === right ? "Your guess was right." : "Not this time. The answer is: "
            + option(step.guess.options[right]) + ".");
    } else {
        text($verdict, "");
    }
    text($remember, step.remember);
    $remember.hidden = false;
    refresh();
}

// --- one step ------------------------------------------------------------------------------------
function open(index, focus) {
    step = STEPS[index];
    state = step.start();
    slideTo = 0;
    $said.setAttribute("aria-live", "polite");
    visited.add(step.id);
    text($question, step.question);
    text($lead, fill(step.lead, state.facts));
    text($legend, fill(step.guess.ask, state.facts));
    $options.replaceChildren(...step.guess.options.map((o, i) => {
        const $label = document.createElement("label"), $in = document.createElement("input");
        $in.type = "radio";
        $in.name = "guess";
        $in.value = i;
        $label.append($in, option(o));
        return $label;
    }));
    text($verdict, "");
    text($said, "");
    $remember.hidden = true;
    $slide.hidden = !step.slider;
    if (step.slider) {
        $slideName.textContent = step.slider.label;
        $slider.min = step.slider.min;
        $slider.max = step.slider.max;
        $slider.value = state.facts.size;
    }
    const $buttons = step.actions.map((a) => {
        const $b = document.createElement("button");
        $b.type = "button";
        $b.textContent = fill(a.label, state.facts);
        $b.action = a;
        return $b;
    });
    $actions.replaceChildren(...$buttons);
    if (step.toggle) {
        $listsCanvas.tabIndex = 0;
        $listsCanvas.setAttribute("role", "application");
        $listsCanvas.setAttribute("aria-label",
            "Lists of holes. Arrow keys move the mark, Enter puts a hole there or takes it away.");
        $listsCanvas.setAttribute("aria-describedby", "lists-fact");
        $listsCanvas.removeAttribute("aria-labelledby");
    } else {
        $listsCanvas.removeAttribute("aria-describedby");
        $listsCanvas.removeAttribute("tabindex");
        $listsCanvas.removeAttribute("aria-label");
        $listsCanvas.setAttribute("role", "img");
        $listsCanvas.setAttribute("aria-labelledby", "lists-fact");
    }
    for (const $b of $steps.querySelectorAll("button")) {
        const id = Number($b.dataset.step);
        $b.classList.toggle("seen", visited.has(id));
        if (id === step.id) $b.setAttribute("aria-current", "step"); else $b.removeAttribute("aria-current");
    }
    $back.disabled = index === 0;
    $next.disabled = index === STEPS.length - 1;
    refresh();
    if (focus) $question.focus();
}
function fromHash() {
    const n = Number(/^#step-(\d+)$/.exec(location.hash)?.[1] ?? 1);
    return n >= 1 && n <= STEPS.length ? n - 1 : 0;
}

// --- events --------------------------------------------------------------------------------------
$steps.replaceChildren(...STEPS.map((s) => {
    const $li = document.createElement("li"), $b = document.createElement("button"), $n = document.createElement("b");
    $b.type = "button";
    $b.dataset.step = s.id;
    $n.textContent = s.id;
    $b.append($n, s.short);
    $li.append($b);
    return $li;
}));
$steps.addEventListener("click", (e) => {
    const $b = e.target.closest("button");
    if ($b !== null) location.hash = "step-" + $b.dataset.step;
});
$back.addEventListener("click", () => { location.hash = "step-" + (step.id - 1); });
$next.addEventListener("click", () => { location.hash = "step-" + (step.id + 1); });
$again.addEventListener("click", () => open(step.id - 1, true));
$actions.addEventListener("click", (e) => {
    const $b = e.target.closest("button");
    if ($b !== null) after($b.action.run(state));
});
$slider.addEventListener("input", () => { slideTo = $slider.valueAsNumber; wake(); });
const KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS };
let pointerX = 0, pointerY = 0;
$listsCanvas.addEventListener("pointerdown", (e) => { pointerX = e.offsetX; pointerY = e.offsetY; });
$listsCanvas.addEventListener("click", () => { if (step.toggle) toggle(lists.hit(pointerX, pointerY, listsGeom)); });
$listsCanvas.addEventListener("keydown", (e) => {
    if (!step.toggle || e.altKey || e.ctrlKey || e.metaKey) return;
    const at = state.view.lists.cursor >= 0 ? state.view.lists.cursor : state.cursor;
    const by = KEYS[e.key];
    if (by !== undefined) {
        step.move(state, at + by);
        showListsFact();
        redraw();
    } else if (e.key === "Enter" || e.key === " ") {
        toggle(at);
    } else {
        return;
    }
    e.preventDefault();
});
function toggle(list) {
    const name = step.toggle(state, list);
    if (name === null) return;
    tell(name);
    text($verdict, ""); // it spoke of the search before this change
    refresh();
}
window.addEventListener("hashchange", () => open(fromHash(), true));
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColors(); redraw(); });
const observer = new ResizeObserver((entries) => {
    for (const e of entries) {
        const s = surfaces.get(e.target);
        s.w = e.contentRect.width;
        s.h = e.contentRect.height;
    }
    redraw();
});
for (const $canvas of surfaces.keys()) observer.observe($canvas);

readColors();
open(fromHash(), false);
$foot.textContent = "Allocator version " + VERSION + ". The search from hole to hole is described in Donald Knuth's "
    + "The Art of Computer Programming, volume 1; the lists by size and their bits come from TLSF by Masmano and "
    + "others.";
