/**
 * _stub-dom.mjs -- a document that is only a tree of objects, so that the scripts of the pages run in a test. It knows
 * what the pages use and nothing else: any other name throws, for reading and for writing. It has no layout.
 *
 *   await withPage(url of demo/, use, options)   loads a page and its script, calls use(hand), puts all back
 * hand: $(id)          the element with that id
 *       fire(el, kind, more)   sends an event up from el, then flush(); returns the event (`stopped`: the default
 *                      was prevented)
 *       go(n)          the address changes to #step-n, then flush()
 *       flush()        runs frames, 50 ms apart, until the page asks for none; more than 20 = "the page never rests"
 *       frame(ms)      runs the frames that wait now, once, ms later; returns how many ran
 *       frames, at, onWindow   the frames that wait; { hash, now }; the listeners of window, one per kind
 * options, all of them with the lesson as default:
 *   html, script       names of the page and of its script
 *   Element            a subclass of Stub with more fields
 *   size(canvas)       { width, height } that the ResizeObserver reports for a canvas
 *   rest: false        fire(), go() and the start do not flush(): for a page that plays
 *   more(own)          { document, window, globals }: more members of the two, and more globals or other ones. own =
 *                      { root, byId, frames, at, onWindow }. Getters stay getters
 * MIT (c) Zahary Shinikchiev
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recorder } from "./checks.mjs";

let runs = 0;

/** `o`, but a name that it does not have throws, for reading and for writing. So the page cannot use more than this. */
export function strict(o, what) {
    const known = (k) => { if (typeof k === "string" && !(k in o)) throw new TypeError(what + " has no " + k); };
    return new Proxy(o, {
        get(_, k) { known(k); return Reflect.get(o, k, o); },
        set(_, k, v) { known(k); return Reflect.set(o, k, v, o); },
    });
}
/** An element with what the pages use. A test reads `of`, `kids`, `attrs`, `on`, `focused` and `ink` too. */
export class Stub {
    constructor(tag, attrs = {}) {
        this.tag = tag;
        this.attrs = { ...attrs };
        this.kids = []; // strings and elements
        this.of = null;
        this.on = {};
        this.focused = 0;
        this.ink = tag === "canvas" ? recorder() : null;
        this.dataset = {};
        this.me = strict(this, "<" + tag + ">");
        for (const k of ["type", "name", "min", "max", "scope"]) this[k] = attrs[k] || "";
        this.text = "";
        this.className = attrs.class || "";
        this.hidden = "hidden" in attrs;
        this.disabled = this.checked = false;
        this.action = undefined; // the page's own mark on its buttons
        this.width = this.height = 0;
        this.valueAsNumber = NaN;
        this.tabIndex = -1;
    }
    get value() { return this.text; }
    set value(v) { this.text = String(v); }
    get children() { return this.kids.filter((k) => typeof k !== "string"); }
    get textContent() { return this.kids.map((k) => (typeof k === "string" ? k : k.textContent)).join(""); }
    set textContent(v) { this.kids = [String(v)]; }
    append(...more) {
        for (const k of more) { if (typeof k !== "string") k.of = this.me; this.kids.push(k); }
    }
    replaceChildren(...more) { this.kids = []; this.append(...more); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, f) { (this.on[k] ||= []).push(f); }
    focus() { this.focused++; }
    get classList() {
        return strict({ toggle: (k, on) => {
            const all = new Set(this.className.split(" ").filter((x) => x !== ""));
            if (on) all.add(k); else all.delete(k);
            this.className = [...all].join(" ");
        } }, "classList");
    }
    is(what) {
        if (what === "input:checked") return this.tag === "input" && this.checked;
        if (/^\.[\w-]+$/.test(what)) return this.className.split(" ").includes(what.slice(1));
        if (/^[a-z][a-z0-9]*$/.test(what)) return this.tag === what;
        throw new TypeError("the stub does not know the selector " + what);
    }
    querySelectorAll(what) {
        const out = [];
        for (const k of this.children) { if (k.is(what)) out.push(k); out.push(...k.querySelectorAll(what)); }
        return out;
    }
    querySelector(what) { return this.querySelectorAll(what)[0] || null; }
    closest(what) { return this.is(what) ? this.me : this.of === null ? null : this.of.closest(what); }
    getContext(kind) { assert.equal(kind, "2d"); return this.ink; }
}
const EMPTY = new Set(["input", "br", "hr", "img"]); // tags without a closing one
/** The elements of a page, by its tags. name: of the file, for the messages. */
export function build(html, name = "lesson.html", Element = Stub) {
    const root = new Element("html").me, byId = new Map();
    let at = root;
    const body = html.slice(html.indexOf("<body>"), html.indexOf("</html>"))
        .replace(/<script[^]*?<\/script>|<!--[^]*?-->/g, "");
    for (const [all, close, tag, rest, words] of body.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/g)) {
        if (words !== undefined) { if (words.trim() !== "") at.append(words); continue; }
        if (close === "/") { assert.equal(at.tag, tag, name + " closes " + all); at = at.of; continue; }
        const attrs = {};
        for (const [, k, v] of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[k] = v === undefined ? "" : v;
        const el = new Element(tag, attrs).me;
        at.append(el);
        if (attrs.id !== undefined) byId.set(attrs.id, el);
        if (!EMPTY.has(tag)) at = el;
    }
    assert.equal(at, root, name + " leaves a tag open");
    return { root, byId };
}
/** The two widths of the lesson: beside the text, and across the page. */
function lessonSize(canvas) { return { width: canvas.of.of.className === "book" ? 378 : 700, height: 60 }; }
/** o with the members of more, getters as getters. */
function add(o, more = {}) { return Object.defineProperties(o, Object.getOwnPropertyDescriptors(more)); }

/** Loads a page on a stub document and hands `use` the means to drive it: see the head of this file. */
export async function withPage(base, use, options = {}) {
    const { html: name = "lesson.html", script = "lesson-page.mjs", Element = Stub, size = lessonSize, rest = true,
        more = () => ({}) } = options;
    const html = readFileSync(new URL(name, base), "utf8"), { root, byId } = build(html, name, Element);
    const onWindow = {}, frames = [], at = { hash: "", now: 1000 };
    let resized = () => {};
    const css = (k) => {
        assert.ok(html.includes(k + ":"), name + " has no colour " + k);
        return " " + k.slice(2).replace(/-(.)/g, (all, c) => c.toUpperCase());
    };
    const extra = more({ root, byId, frames, at, onWindow });
    const screen = add({
        document: strict(add({ documentElement: root, getElementById: (id) => byId.get(id) || null,
            querySelectorAll: (what) => root.querySelectorAll(what), createElement: (tag) => new Element(tag).me },
        extra.document), "document"),
        window: strict(add({ devicePixelRatio: 2, addEventListener: (k, f) => { onWindow[k] = f; } }, extra.window),
            "window"),
        location: strict({ get hash() { return at.hash; }, set hash(v) { at.hash = "#" + v; onWindow.hashchange(); } },
            "location"),
        matchMedia: () => strict({ addEventListener() {} }, "matchMedia"),
        getComputedStyle: () => strict({ getPropertyValue: css }, "getComputedStyle"),
        ResizeObserver: class {
            constructor(f) { this.seen = []; resized = () => f(this.seen); }
            observe(target) { this.seen.push({ target, contentRect: size(target) }); }
        },
        requestAnimationFrame: (f) => frames.push(f),
    }, extra.globals);
    const names = Object.keys(screen), old = names.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
    names.forEach((k) => Object.defineProperty(globalThis, k,
        { configurable: true, writable: true, value: screen[k] }));
    const frame = (ms) => {
        at.now += ms;
        const waiting = frames.splice(0);
        for (const f of waiting) f(at.now);
        return waiting.length;
    };
    const flush = () => {
        for (let i = 0; frames.length > 0; i++) {
            assert.ok(i < 20, "the page never rests");
            frame(50);
        }
    };
    const settle = rest ? flush : () => {};
    /** An event, as far as the pages read it. */
    const fire = (el, kind, more = {}) => {
        const e = strict({ target: el, key: "", altKey: false, ctrlKey: false, metaKey: false, offsetX: 0, offsetY: 0,
            stopped: false, preventDefault() { this.stopped = true; }, ...more }, "the event");
        for (let to = el; to !== null; to = to.of) for (const f of to.on[kind] || []) f(e);
        settle();
        return e;
    };
    try {
        await import(new URL(script, base).href + "?run=" + (++runs));
        resized();
        settle();
        const go = (n) => { screen.location.hash = "step-" + n; settle(); };
        return await use({ $: (id) => byId.get(id), fire, go, flush, frame, frames, at, onWindow });
    } finally {
        // what was drawn is long, and a closed page may be kept alive by its imports
        for (const el of byId.values()) if (el.ink !== null) { el.ink.log.length = 0; el.ink.calls.length = 0; }
        names.forEach((k, i) => {
            if (old[i] === undefined) delete globalThis[k]; else Object.defineProperty(globalThis, k, old[i]);
        });
    }
}
