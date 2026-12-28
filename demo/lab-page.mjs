/**
 * lab-page.mjs -- puts the scenes of lab.mjs on the page. Holds no fact and no sentence of its own: words, numbers and
 * tables come from lab.mjs, pictures from renderers.mjs.
 *
 * One frame at a time is asked for, and only if something plays or a picture has to be drawn again. While a scene
 * plays, a frame does tick(), which allocates nothing. Words, tables and pictures follow on every sixth such frame.
 * Nothing here reads the layout after a write: widths come from a ResizeObserver, a click's place from its event.
 * The address is written after a click or a stop, never while something plays.
 * MIT (c) Zahary Shinikchiev
 */
import { MAX_SEED, SCENES, batch, first, link, open, parse, print, sceneOf, tick, words } from "./lab.mjs";
import { curve, lists, num, panel, strip, table } from "./renderers.mjs";

const $ = (id) => document.getElementById(id);
const $note = $("note"), $panel = $("panel"), $question = $("question"), $lead = $("lead"), $said = $("said");
const $mark = $("mark"), $size = $("size"), $align = $("align"), $heapSeed = $("heap-seed");
const $slots = $("slots"), $sameSeed = $("same-seed"), $trace = $("trace"), $heapStrip = $("heap-strip");
const $heapRows = $("heap-rows"), $heapRowsFact = $("heap-rows-fact"), $counts = $("same-counts");
const $fair = $("same-fair"), $why = $("why"), $seeds = $("seeds"), $verdict = $("verdict");
const $seedsFact = $("seeds-fact"), $notes = $("full-notes");
const $calls = $("calls"), $outcome = $("outcome"), $bytes = $("bytes");
const $truth = $("truth"), $truthRows = $("truth-rows"), $truthFact = $("truth-fact");

const COLORS = ["ink", "used", "onUsed", "hole", "hatch", "edge", "grid", "changed", "seen"];
const VARS = COLORS.map((k) => "--" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
const colors = {};
const AROUND = 3; // rows of the allocator's table on each side of the one that counts
const FRAME_MS = 12; // a screen with 120 frames a second must not play twice as much as one with 60
const DRAW_EVERY = 6; // frames that play for one that is drawn

/** The elements of each scene, and its buttons: [id, name of the action in can()]. */
const parts = new Map([
    ["heap", [["search", "search"], ["alloc", "alloc"], ["free", "free"], ["random", "random"], ["grow", "grow"]]],
    ["same", [["same-step", "step"]]],
    ["full", [["full-end", "end"]]],
    ["break", [["double", "double"], ["stale", "stale"], ["foreign", "foreign"], ["overrun", "overrun"]]],
].map(([id, buttons]) => [id, {
    $tab: $("tab-" + id), $box: $(id), $more: $(id + "-more"),
    buttons: buttons.map(([button, name]) => ({ $b: $(button), name, off: null })),
    play: id === "break" ? null : { $b: $(id + "-play"), name: "play", off: null },
    $reset: id === "break" ? null : $(id + "-reset"),
}]));

/** Everything that is drawn on a canvas: size from the observer, never read back. */
const surfaces = new Map(["heap-strip", "heap-lists", "same-a", "same-b", "curve", "full-a", "full-b"].map((id) => {
    const $canvas = $(id);
    return [id, { $canvas, $name: $(id + "-name"), $fact: $(id + "-fact"), g: $canvas.getContext("2d"), w: 0, h: 0 }];
}));
const STRIPS = { heap: ["heap-strip"], same: ["same-a", "same-b"], full: ["full-a", "full-b"], break: [] };

let scene = SCENES[0], state = null, view = null; // state and view are null while the traces are not there
let frame = 0, wantDraw = false, playing = false, ticks = 0;
let written = ""; // the address that the browser shows
let entries = 0, loading = null; // entries counts the openings: a load that ends after the next one is too late
const clock = new Float64Array(1); // time of the last frame that played
const links = new Map(); // the address of every scene as it was left
const dark = matchMedia("(prefers-color-scheme: dark)"), calm = matchMedia("(prefers-reduced-motion: reduce)");

// --- drawing -------------------------------------------------------------------------------------
function readColors() {
    const css = getComputedStyle(document.documentElement);
    for (let i = 0; i < COLORS.length; i++) colors[COLORS[i]] = css.getPropertyValue(VARS[i]).trim();
}
function text($el, s) { if ($el.textContent !== s) $el.textContent = s; }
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
/** One picture and the text that says the same. The note needs the width, so it waits for it. */
function put(id, renderer, m, geom, more) {
    const surface = surfaces.get(id), { w, h } = surface, g = clear(surface);
    const whole = { x: 0, y: 0, w, h, colors, ...geom };
    const note = g === null ? "" : renderer === lists ? lists.note(m, whole) : renderer.note(m, w);
    text(surface.$fact, renderer.text(m) + note + more);
    if (g !== null) renderer.draw(g, m, whole);
}
function drawAll() {
    if (view === null) return;
    (view.strips || []).forEach((one, i) => {
        const id = STRIPS[scene.id][i];
        text(surfaces.get(id).$name, one.label);
        put(id, strip, strip.model(one.snap), { changed: one.changed, seen: one.seen, cursor: one.cursor }, one.more);
    });
    if (view.lists) {
        const { snap, lines, steps, target, more } = view.lists;
        put("heap-lists", lists, lists.model(snap), { lines, steps, target, cursor: -1 }, more);
    }
    if (view.curve) put("curve", curve, curve.model(view.curve), {}, "");
}

// --- words and tables ----------------------------------------------------------------------------
function rowOf(cells, tag, named) {
    const $tr = document.createElement("tr");
    cells.forEach((c, i) => {
        const name = tag === "th" || (named && i === 0), $c = document.createElement(name ? "th" : "td");
        $c.textContent = c;
        if (name) $c.scope = tag === "th" ? "col" : "row";
        $tr.append($c);
    });
    return $tr;
}
/** Rows of texts. A table of the same form keeps its elements, and only the texts that differ are written. */
function fillRows($body, rows, tag, named) {
    const $old = $body.children;
    if ($old.length === rows.length && rows.every((r, i) => $old[i].children.length === r.length)) {
        rows.forEach((r, i) => { const $cells = $old[i].children; r.forEach((c, k) => text($cells[k], c)); });
    } else {
        $body.replaceChildren(...rows.map((r) => rowOf(r, tag, named)));
    }
}
function fillTable($box, head, rows, named) {
    fillRows($box.querySelector("thead"), [head], "th", false);
    fillRows($box.querySelector("tbody"), rows, "td", named);
}
function fillTexts($box, all) {
    const $old = $box.children;
    if ($old.length === all.length) { all.forEach((s, i) => text($old[i], s)); return; }
    $box.replaceChildren(...all.map((s) => {
        const $p = document.createElement("p");
        $p.textContent = s;
        return $p;
    }));
}
/** The rows of the allocator's table around the one that counts, which is marked if something changed there. */
function showRows() {
    const m = table.model(view.table.snap), n = m.row.length, mid = view.table.around;
    const from = Math.max(0, Math.min(mid - AROUND, n - 2 * AROUND - 1)), to = Math.min(n, from + 2 * AROUND + 1);
    const changed = view.strips[0].changed;
    fillTable($heapRows, table.head, table.cells(m, from, to), false);
    const $rows = $heapRows.querySelector("tbody").children;
    for (let i = from; i < to; i++) {
        $rows[i - from].className = changed < 0 ? "" : i === changed ? "changed" : Math.abs(i - changed) === 1 ? "next"
            : "";
    }
    text($heapRowsFact, words("rows") + (to - from < n ? " " + words("shown", { shown: to - from, all: n }) : ""));
}
function showCalls() {
    $calls.replaceChildren(...view.calls.map(({ call, result, threw }) => {
        const $li = document.createElement("li"), $code = document.createElement("code");
        const $got = document.createElement("span");
        $code.textContent = call;
        $got.textContent = result;
        if (threw) $got.className = "threw";
        $li.append($code, $got);
        return $li;
    }));
}
/** A button that can do nothing now says so, but keeps the focus and can still be asked why. */
function able(button, can) {
    const off = can !== true;
    if (button.off === off) return;
    button.off = off;
    button.$b.setAttribute("aria-disabled", String(off));
}
/** Everything but the canvases, from a new view of the state. The canvases follow in the next frame. */
function refresh() {
    const part = parts.get(scene.id), can = state === null ? {} : scene.can(state);
    view = state === null ? null : scene.view(state);
    part.$more.hidden = view === null || (scene.id === "break" && !view.calls);
    for (const b of part.buttons) able(b, can[b.name]);
    if (part.play !== null) {
        able(part.play, playing || can.play);
        text(part.play.$b, playing ? words("pause") : calm.matches && state !== null
            ? words("batch", { steps: batch(state) }) : words("play"));
    }
    $mark.hidden = view === null || view.mark !== true;
    $truth.hidden = view === null || !view.panel;
    if (view === null) return;
    if (view.table) showRows();
    if (view.counts) fillTable($counts, view.counts.head, view.counts.rows, true);
    if (view.fair) fillTexts($fair, view.fair);
    if (view.why) fillTexts($why, view.why);
    if (view.seeds) {
        fillTable($seeds, view.seeds.head, view.seeds.rows, true);
        const $rows = $seeds.querySelector("tbody").children;
        for (let i = 0; i < $rows.length; i++) $rows[i].className = i === view.seeds.chosen ? "changed" : "";
        text($seedsFact, view.seeds.about);
        text($verdict, view.verdict);
        fillTexts($notes, view.notes);
    }
    if (view.calls) {
        showCalls();
        text($outcome, view.outcome);
        text($bytes, view.bytes);
        $bytes.hidden = view.bytes === "";
    }
    if (view.panel) {
        fillRows($truthRows, panel.cells(panel.model(view.panel)), "td", true);
        text($truthFact, view.about || "");
        $truthFact.hidden = !view.about;
    }
}
/** One sentence for everybody. polite = false: only for the eye. */
function tell(s, polite = true) {
    $said.setAttribute("aria-live", polite ? "polite" : "off");
    text($said, s);
}
function reasonOf(e) { return e instanceof Error ? e.message : String(e); }

// --- frames --------------------------------------------------------------------------------------
function onFrame(now) {
    frame = 0;
    if (playing) {
        if (!(now - clock[0] < FRAME_MS)) {
            clock[0] = now;
            try { play(); } catch (e) { broken(e); }
        }
        if (playing) wake();
    }
    if (wantDraw) {
        wantDraw = false;
        try { drawAll(); } catch (e) { broken(e); }
    }
}
/** The steps of one frame. */
function play() {
    if (tick(state, state.pace) === 0) { pause(); return; }
    if (++ticks % DRAW_EVERY !== 0) return;
    refresh();
    wantDraw = true;
}
function wake() { if (frame === 0) frame = requestAnimationFrame(onFrame); }
function redraw() { wantDraw = true; wake(); }
function start() {
    playing = true;
    ticks = 0;
    clock[0] = -Infinity;
    tell(words("playing"), false);
    refresh();
    wake();
}
/** Stops, says how far it got, and writes the address. Outside a frame, wake() has to follow. */
function pause() {
    playing = false;
    tell(scene.stop(state));
    keep();
    refresh();
    wantDraw = true;
}
/** An error that nobody expected: nothing goes on by itself, and the reader sees it. */
function broken(e) {
    const { play } = parts.get(scene.id);
    playing = wantDraw = false;
    if (play !== null) text(play.$b, words("play"));
    tell("");
    text($note, words("broken", { why: reasonOf(e) }));
}

// --- the address ---------------------------------------------------------------------------------
function keep() {
    const now = link(state);
    links.set(scene.id, now);
    if (now === written) return;
    try {
        history.replaceState(null, "", now);
        written = now;
    } catch (e) { // some browsers allow only so many changes in a short time
        text($note, words("kept", { why: reasonOf(e) }));
    }
}
/** Puts the words, the controls and the tabs of a scene there. Its state may still be missing. */
function turnTo(next) {
    scene = next;
    for (const x of SCENES) {
        const { $tab, $box, $more } = parts.get(x.id), on = x === scene;
        $tab.setAttribute("aria-selected", String(on));
        $tab.tabIndex = on ? 0 : -1;
        $box.hidden = !on;
        $more.hidden = !on;
    }
    $panel.setAttribute("aria-labelledby", "tab-" + scene.id);
    text($question, scene.lines.question);
    text($lead, scene.lines.lead);
}
/** The controls show the values of the state. */
function setControls() {
    if (scene.id === "heap") $heapSeed.value = state.seed;
    if (scene.id === "same") { $sameSeed.value = state.seed; choose($slots, state.slots); }
    if (scene.id === "full") choose($trace, state.trace.name);
}
/** Opens the address `to`. write: it comes from a button, so the browser does not show it yet. */
function show(to, write) {
    const mine = ++entries, h = parse(to), next = sceneOf(h.scene);
    playing = false;
    state = null;
    turnTo(next);
    if (next.load === undefined || next.ready()) { enter(to, write); return; }
    text($note, "");
    links.set(next.id, to); // for a reader who opens another tab before the files are there
    if (next.id === "full") choose($trace, h.trace);
    tell(words("loading"));
    refresh();
    if (loading === null) loading = next.load(read).finally(() => { loading = null; });
    loading.then(() => {
        labelTraces(); // the names are for later too, wherever the reader is now
        if (mine === entries) enter(to, write);
    }, (e) => {
        if (mine === entries) tell(words("failed", { why: reasonOf(e) }));
    });
}
function enter(to, write) {
    try {
        const got = open(to);
        state = got.state;
        text($note, got.note);
        setControls();
        tell(state.said);
        if (write) keep();
        links.set(scene.id, link(state));
        refresh();
    } catch (e) {
        state = view = null;
        refresh();
        broken(e);
        return;
    }
    redraw();
}
async function read(name) {
    const got = await fetch(new URL(name, import.meta.url).href);
    if (!got.ok) throw new Error(name + ": " + got.status);
    return got.text();
}

// --- controls ------------------------------------------------------------------------------------
/** What a press does: change the state, say it, write the address, show it. */
function press(change) {
    if (state === null) return; // the sentence about the traces, or about the error, still stands
    if (playing) pause();
    text($note, "");
    try {
        change(state);
        tell(state.said);
        keep();
        refresh();
        redraw();
    } catch (e) {
        broken(e);
    }
}
function togglePlay() {
    if (playing) { pause(); wake(); return; }
    if (state === null) return;
    if (scene.can(state).play !== true) { press((s) => scene.stop(s)); return; } // it says why
    if (calm.matches) { press((s) => { tick(s, batch(s)); scene.stop(s); }); return; }
    text($note, "");
    start();
}
/** The beginning of this scene with the values that the controls show. */
function reset() {
    const h = first(scene);
    if (scene.id === "full") {
        h.trace = chosen($trace, h.trace);
    } else {
        const [field] = scene.fields, seed = field.read((scene.id === "heap" ? $heapSeed : $sameSeed).value);
        if (seed === undefined) {
            if (playing) { pause(); wake(); }
            if (scene.id === "same" && state !== null) choose($slots, state.slots);
            tell(words("seed", { low: 1, high: MAX_SEED }));
            return;
        }
        h.seed = seed;
        if (scene.id === "same") h.slots = Number(chosen($slots, h.slots));
    }
    show(print(h), true);
}
/** Radios for the values of a field. */
function fillOptions($box, name, values, label) {
    $box.querySelector(".options").replaceChildren(...values.map((v) => {
        const $label = document.createElement("label"), $in = document.createElement("input");
        const $name = document.createElement("span");
        $in.type = "radio";
        $in.name = name;
        $in.value = v;
        $name.textContent = label(v);
        $label.append($in, $name);
        return $label;
    }));
}
function chosen($box, or) {
    const $in = $box.querySelector("input:checked");
    return $in === null ? or : $in.value;
}
function choose($box, value) {
    for (const $in of $box.querySelectorAll("input")) $in.checked = $in.value === String(value);
}
/** Each trace with what the benchmark says of it, once that is known. */
function labelTraces() {
    const full = sceneOf("full"), $names = $trace.querySelectorAll("span");
    full.fields[0].all.forEach((name, i) => text($names[i], name + ": " + full.label(name)));
}

for (const [id, part] of parts) {
    for (const { $b, name } of part.buttons) {
        $b.addEventListener("click", id === "heap" && (name === "search" || name === "alloc")
            ? () => press((s) => scene.actions[name](s, Number($size.value), Number($align.value)))
            : () => press((s) => scene.actions[name](s)));
    }
    if (part.play !== null) part.play.$b.addEventListener("click", togglePlay);
    if (part.$reset !== null) part.$reset.addEventListener("click", reset);
}
$slots.addEventListener("change", reset);
$trace.addEventListener("change", reset);

const $tabs = SCENES.map((x) => parts.get(x.id).$tab);
$("tabs").addEventListener("click", (e) => {
    const $tab = e.target.closest("button"), i = $tabs.indexOf($tab);
    if (i < 0 || SCENES[i] === scene) return;
    if (playing) pause();
    location.hash = (links.get(SCENES[i].id) || print(first(SCENES[i]))).slice(1);
});
/** The arrows move the focus only. Enter opens the tab, because opening plays a scene again or loads its files. */
$("tabs").addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = $tabs.indexOf(e.target.closest("button")), n = $tabs.length;
    const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0
        : e.key === "End" ? n - 1 : -1;
    if (i < 0 || to < 0) return;
    e.preventDefault();
    $tabs[to].focus();
});

const MOVES = { ArrowLeft: "before", ArrowRight: "next", Home: "first", End: "last" };
let pointerX = 0;
$heapStrip.addEventListener("pointerdown", (e) => { pointerX = e.offsetX; });
$heapStrip.addEventListener("click", () => {
    const { w } = surfaces.get("heap-strip");
    if (w > 0) press((s) => scene.actions.pick(s, pointerX / w * s.world.pool.length));
});
$heapStrip.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (Object.hasOwn(MOVES, e.key)) press((s) => scene.actions.move(s, MOVES[e.key]));
    else if (e.key === "Enter") press((s) => scene.actions.free(s));
    else return;
    e.preventDefault();
});

// --- from outside --------------------------------------------------------------------------------
window.addEventListener("hashchange", () => {
    if (location.hash === written) return;
    written = location.hash;
    show(written, false);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && playing) { pause(); wake(); } });
calm.addEventListener("change", () => { if (playing) { pause(); wake(); } else refresh(); });
dark.addEventListener("change", () => { readColors(); redraw(); });
const observer = new ResizeObserver((all) => {
    for (const e of all) {
        for (const s of surfaces.values()) {
            if (s.$canvas !== e.target) continue;
            s.w = e.contentRect.width;
            s.h = e.contentRect.height;
        }
    }
    redraw();
});

// The colours are read before anything is written, because reading them makes the browser work out the styles.
readColors();
for (const s of surfaces.values()) observer.observe(s.$canvas);
SCENES.forEach((x, i) => text($tabs[i], x.name));
text($mark, words("today"));
text($("address"), words("address"));
text($("foot"), words("foot"));
$size.value = 100;
$align.value = 1;
fillOptions($slots, "slots", sceneOf("same").fields[1].all, num);
fillOptions($trace, "trace", sceneOf("full").fields[0].all, String);
written = location.hash;
show(written, false);
