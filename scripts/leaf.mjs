// Judges a build by the bytecode that V8 makes of it: which functions loop, what can still be called after the first
// store, and which properties are read. test/bytecode.test.mjs and test/interrupt.test.mjs judge with it.
// What it cannot see: a conversion of something that is no number after a store (it can run code of the caller, and the
// bytecode shows a plain Add or Test), and a bare throw of a ready value after a store (it is no call). A read of a
// module constant can throw too, see HOLES.
// CLI: node scripts/leaf.mjs [absolute path of a build]   prints the table and the findings; exit 0 green, 1 red.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SUBJECT } from "../test/lib/subject.mjs";
import { TABLES } from "../test/lib/walk.mjs";
import { runNode } from "../test/lib/cut-model.mjs";

// ---- the one table of functions ------------------------------------------------------------------------------------
// Every function of the module stands in exactly one row, by the name V8 prints: a getter as "get x", a private one as
// "#x", the constructor by the name of the class, field initialisers as "Class(fields)" / "Class(static)".
//             loops       call or loop back edge after a store     may call RESET and COLD
//   HOT       none        no                                       no
//   WALK      see LOOPS   no                                       no
//   RESET     none        no, see MARKED                           yes
//   COLD      see LOOPS   yes                                      yes
// Only WALK_CALLERS may call a WALK row. HOT and WALK call nothing that has no name here (a computed method, a
// builtin that is not PURE) and run no iterator: a loop could hide there.
// A back edge is a place where a call can be cut, like a call: a timeout stops there, and V8 also looks at the end of
// the stack there from time to time, so an overflow can end a loop that calls nothing.
// A function without a row and a row without a function are both red, and a function without a row is judged as HOT.
// The functions that only throw are HOT too: nothing asks them to be fast, but none of them needs a loop or a store.
export const TABLE = {
    HOT: ["classOf", "isWhole", "throwTorn", "shown", "throwArg", "throwHandle",
        "get length", "get usedUnits", "get freeUnits", "get liveBlocks", "get freeBlocks", "get maxBlocks",
        "alloc", "allocAligned", "free", "offsetOf", "sizeOf", "isLive", "grow",
        "_refuse", "_node", "_size", "_find", "_top", "_carve", "_carveAligned", "_release"],
    WALK: ["_late"],
    RESET: ["reset"],
    COLD: ["RangeAllocator", "rebuild", "(module)"], // (module) = the top level, which runs once, at import
};
/** Back edges per function: exactly so many, no more and no fewer. A function that is not named here has none. */
export const LOOPS = { RangeAllocator: 1, rebuild: 3, _late: 1 };
/**
 * V8 looks at a constant of the module when it is read, ThrowReferenceErrorIfHole: a read before its declaration ran
 * would throw. After a store that is one more place where a call could end half way. These reads after a store are
 * allowed, by function and name: the declarations stand above the class and have run before anybody can call one of the
 * three. The constructor besides stores into an instance that nobody holds yet. Any other one is red.
 */
export const HOLES = { _release: ["DEAD"], rebuild: ["ROWS", "MAX_HANDLE", "DEAD"], RangeAllocator: ["ROWS"] };
const HOLE_CHECK = "ThrowReferenceErrorIfHole";
/**
 * The one function that may be cut between its stores. While it is under way its argument has MARK 0, which makes every
 * other method refuse. So on every path: MARK = 0 is the first store, MARK = something else is the last one, and behind
 * that one there is no store, no call and no back edge. The order of everything in between is free.
 * A last value that is 0 only sometimes counts as something else here; the tests that use a pool after reset see it.
 */
const MARKED = "rebuild", MARK = "_mask";
/** Only these may call a WALK row: the walk belongs to alloc alone. */
export const WALK_CALLERS = new Set(["alloc"]);
// Properties that the module may load or store by name. Every own field and every helper method starts with "_".
export const FIELDS = /^_(?!_)/;
// Reading one of these six runs code, and the bytecode shows only a property load. No function of the module may do it,
// COLD ones included. The one exception is the length of a table, X._tag.length, X = this or an argument, and only
// before the first store: it is an accessor too, so behind a store it is one more place where a call can be cut. No
// function has an exception from that; rebuild reads _off.length once, before its first store.
export const GETTERS = new Set(["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks"]);
// Known names of the language, as a global or as a property; the second list is for COLD functions only.
export const BUILTINS = new Set(["Math", "clz32", "RangeError", "Error"]);
export const COLD_BUILTINS = new Set(["Int32Array"]);
// Builtins that write nothing by themselves. Everything else that is called by name counts as storing. String is no
// BUILTIN, so its use is red all the same: it can run caller code.
export const PURE = new Set(["Math.clz32", "RangeError", "Error", "String"]);

// Which findings make which row red. The last list means that the judge could not see everything: red for every row.
export const RULES = {
    O01: ["loop", "loop-count", "hot-calls-loop", "unresolved-call", "iterates"],
    O04: ["not-in-table", "no-bytecode", "getter-read", "unknown-property", "computed-property", "hole-after-store"],
    I02: ["call-after-store", "loop-after-store", "length-after-store", "mark-order"],
};
const BLIND = ["unreadable", "judge-crashed", "unknown-opcode", "handler-table", "own-context", "foreign-function",
    "duplicate-name", "table-twice"];
/** The findings that count for one row of tests. */
export function findingsOf(row, { findings }) {
    return findings.filter((f) => RULES[row].includes(f.rule) || BLIND.includes(f.rule));
}
// --------------------------------------------------------------------------------------------------------------------

// One table of opcodes for Node 22, 24 and 26 (V8 renames some). An opcode that is not here is red, never guessed.
const list = (s) => s.trim().split(/\s+/);
const OPCODES = {
    load: list(`LdaZero LdaSmi LdaUndefined LdaNull LdaTheHole LdaTrue LdaFalse LdaConstant
        LdaGlobal LdaGlobalInsideTypeof
        LdaContextSlot LdaContextSlotNoCell LdaImmutableContextSlot LdaCurrentContextSlot LdaCurrentContextSlotNoCell
        LdaImmutableCurrentContextSlot LdaModuleVariable GetNamedProperty GetKeyedProperty
        Ldar Star Mov ${[...Array(16).keys()].map((i) => "Star" + i).join(" ")}`),
    math: list(`Add Sub Mul Div Mod Exp BitwiseOr BitwiseXor BitwiseAnd ShiftLeft ShiftRight ShiftRightLogical
        AddSmi SubSmi MulSmi DivSmi ModSmi ExpSmi BitwiseOrSmi BitwiseXorSmi BitwiseAndSmi ShiftLeftSmi ShiftRightSmi
        ShiftRightLogicalSmi Inc Dec Negate BitwiseNot ToBooleanLogicalNot LogicalNot TypeOf
        ToNumber ToNumeric ToString ToBoolean Add_StringConstant_Internalize`),
    test: list(`TestEqual TestEqualStrict TestLessThan TestGreaterThan TestLessThanOrEqual TestGreaterThanOrEqual
        TestReferenceEqual TestUndetectable TestNull TestUndefined TestTypeOf`),
    // these throw only for a name read before its declaration ran; they call nothing
    check: list(`ThrowReferenceErrorIfHole ThrowSuperNotCalledIfHole ThrowSuperAlreadyCalledIfNotHole
        ThrowIfNotSuperConstructor`),
    create: list(`CreateClosure CreateObjectLiteral CreateEmptyObjectLiteral CreateArrayLiteral CreateEmptyArrayLiteral
        CreateRegExpLiteral CreateMappedArguments CreateUnmappedArguments CreateRestParameter`),
    // a context of its own would break the reading of slots as module functions: red outside the top level
    context: list(`CreateFunctionContext CreateFunctionContextWithCells CreateBlockContext CreateCatchContext
        CreateWithContext CreateEvalContext PushContext PopContext SetPendingMessage SuspendGenerator ResumeGenerator
        SwitchOnGeneratorState`),
    store: list(`SetNamedProperty SetKeyedProperty DefineNamedOwnProperty DefineKeyedOwnProperty
        DefineKeyedOwnPropertyInLiteral StaInArrayLiteral StaGlobal StaContextSlot StaContextSlotNoCell
        StaCurrentContextSlot StaCurrentContextSlotNoCell StaModuleVariable DeletePropertyStrict DeletePropertySloppy`),
    // the last two lines run user code or a builtin without saying "Call"
    call: list(`CallAnyReceiver CallProperty CallProperty0 CallProperty1 CallProperty2 CallUndefinedReceiver
        CallUndefinedReceiver0 CallUndefinedReceiver1 CallUndefinedReceiver2 CallWithSpread CallRuntime
        CallRuntimeForPair CallJSRuntime InvokeIntrinsic Construct ConstructWithSpread ConstructForwardAllArgs
        GetIterator CreateArrayFromIterable CloneObject TestInstanceOf TestIn ToObject ToName
        ForInEnumerate ForInPrepare ForInNext`),
    loop: ["JumpLoop"],
    jump: list("Jump JumpConstant"),
    branch: list(`JumpIfTrue JumpIfFalse JumpIfToBooleanTrue JumpIfToBooleanFalse JumpIfNull JumpIfNotNull
        JumpIfUndefined JumpIfNotUndefined JumpIfUndefinedOrNull JumpIfJSReceiver`).flatMap((o) => [o, o + "Constant"]),
    switch: ["SwitchOnSmiNoFeedback"],
    end: list("Return Throw ReThrow Abort"),
};
export const CLASS_OF = new Map(Object.entries(OPCODES).flatMap(([c, ops]) => ops.map((o) => [o, c])));
const NAMED = /^((Get|Set)NamedProperty|DefineNamedOwnProperty|LdaGlobal(InsideTypeof)?|StaGlobal)$/;
const NAMES_CALLEE = /^(Call(?!Runtime|JSRuntime)|Construct)/;

// ---- the child: exactly the module's functions, compiled at once, between two marks -------------------------------
const MARKS = ["TLSF_LEAF_BEGIN", "TLSF_LEAF_END"];
async function child(file) {
    const { default: v8 } = await import("node:v8");
    const { default: vm } = await import("node:vm");
    const src = readFileSync(file, "utf8");
    const mark = (name) => new vm.Script("function " + name + "() { return 1; }");
    v8.setFlagsFromString("--no-lazy"); // compile inner functions too, called or not
    // once without printing: node compiles its own part of this road now, not inside the window
    new vm.SourceTextModule("export class A { b() { return 1; } }", { identifier: "warm-up" });
    mark("TLSF_LEAF_WARM");
    v8.setFlagsFromString("--print-bytecode");
    mark(MARKS[0]);
    new vm.SourceTextModule(src, { identifier: file });
    mark(MARKS[1]);
    v8.setFlagsFromString("--no-print-bytecode");
}
/** The raw print of V8 for one build. */
export const dump = (file) =>
    runNode(["--experimental-vm-modules", "--no-warnings", fileURLToPath(import.meta.url), "--child", file], 60);

// ---- reading the print ----
const HEAD = /^\[generated bytecode for function: (.*) \(0x([0-9a-f]+) <SharedFunctionInfo.*>\)\]$/;
const OP = new RegExp(/^\s*(?:\d+ [SEse]>)?\s*0x[0-9a-f]+ @\s+(\d+) : ((?:[0-9a-f]{2} )+)\s*/.source // place, bytes
    + /([A-Za-z]\w*)(?:\.(?:Wide|ExtraWide))?(?:\s+(.*))?$/.source); // opcode, operands
class Unreadable extends Error {}
const need = (ok, what) => { if (!ok) throw new Unreadable(what); };

function parseFunction(lines) {
    const head = HEAD.exec(lines[0]);
    need(head, "header not understood: " + lines[0]);
    const f = { name: head[1].trim(), id: head[2], ops: [], pool: [], handlers: -1, bytes: -1 };
    let part = "code", size = -1;
    for (const l of lines.slice(1)) {
        let m;
        if ((m = /^Bytecode length: (\d+)$/.exec(l))) f.bytes = +m[1];
        else if ((m = /^Constant pool \(size = (\d+)\)$/.exec(l))) { part = "pool"; size = +m[1]; }
        else if ((m = /^Handler Table \(size = (\d+)\)$/.exec(l))) { part = "tail"; f.handlers = +m[1]; }
        else if (part === "code" && /^(Parameter count|Register count|Frame size) -?\d+$/.test(l)) continue;
        else if (part === "code") {
            m = OP.exec(l);
            need(m, f.name + ": line not understood: " + l);
            f.ops.push({ at: +m[1], len: m[2].trim().split(" ").length, op: m[3], arg: m[4] || "" });
        } else if (part === "pool" && (m = /^\s+(\d+)(?:-(\d+))?: (.*)$/.exec(l))) {
            for (let i = +m[1]; i <= +(m[2] || m[1]); i++) f.pool[i] = m[3];
        }
    }
    // a line lost or cut anywhere shows up here
    let at = 0;
    for (const o of f.ops) { need(o.at === at, f.name + ": gap in the bytecode at " + at); at += o.len; }
    need(f.bytes > 0 && at === f.bytes, f.name + ": " + at + " bytes read of " + f.bytes);
    need(size >= 0 && f.handlers >= 0, f.name + ": constant pool or handler table missing");
    for (let i = 0; i < size; i++) need(f.pool[i] !== undefined, f.name + ": constant " + i + " missing");
    f.index = new Map(f.ops.map((o, i) => [o.at, i]));
    return f;
}
const stringAt = (f, k) => { const m = /<String\[\d+\]: #(.*)>$/s.exec(f.pool[k] || ""); return m ? m[1] : null; };
const sfiAt = (f, k) => (/^0x([0-9a-f]+) <SharedFunctionInfo/.exec(f.pool[k] || "") || [null, null])[1];
const firstIndex = (arg) => { const m = /\[(\d+)/.exec(arg); return m ? +m[1] : -1; };

/** The functions of the module: [top level, ...]. Ownership is proved by address, never by name. */
function parse(text) {
    const lines = text.split("\n"), blocks = [];
    for (const l of lines) {
        if (l.startsWith("[generated bytecode")) blocks.push([l]);
        else if (blocks.length > 0) blocks[blocks.length - 1].push(l);
    }
    const nameOf = (b) => (HEAD.exec(b[0]) || [])[1];
    const [a, z] = MARKS.map((m) => {
        const hits = blocks.flatMap((b, i) => (nameOf(b) === m ? [i] : []));
        need(hits.length === 1, "mark " + m + " found " + hits.length + " times");
        return hits[0];
    });
    need(z - a >= 3, "no function between the marks");
    const inside = blocks.slice(a + 1, z).map(parseFunction);
    const wrap = inside.pop(); // the top level of the script that holds the second mark
    need(wrap.name === "" && !wrap.pool.some((c) => c.includes("SharedFunctionInfo")),
        "the end mark has no wrapper of its own");
    const top = inside[0];
    need(top.name === "" && top.ops[0].op === "SwitchOnGeneratorState",
        "the first function in the window is not the top level of a module");
    // From the top level every function of the module is reached through the addresses in the constant pools.
    const byId = new Map(inside.map((f) => [f.id, f])), own = new Set([top]), foreign = [];
    need(byId.size === inside.length, "two functions at one address");
    for (const f of own) {
        for (let k = 0; k < f.pool.length; k++) {
            const id = sfiAt(f, k);
            if (id === null) continue;
            need(byId.has(id), (f.name || "(module)") + " holds a function without bytecode: " + f.pool[k]);
            own.add(byId.get(id));
        }
    }
    for (const f of inside) if (!own.has(f)) foreign.push(f.name || "(anonymous)");
    top.name = "(module)";
    return { fns: [...own], top, byId, foreign };
}

// ---- which function a context slot of the module holds ----
const isSta = (op) => /^Sta(Current)?ContextSlot(NoCell)?$/.test(op);
const isLda = (op) => /^Lda(Immutable)?(Current)?ContextSlot(NoCell)?$/.test(op);
/** { ctx, slot } of a context access in f, or null. */
function slotOf(f, o) {
    if (o.op.includes("Current")) return { ctx: f.ctx, slot: firstIndex(o.arg) };
    const m = /^<context>, \[(\d+)\], \[(\d+)\]/.exec(o.arg);
    if (!m) return null;
    let ctx = f.ctx;
    for (let d = +m[2]; d > 0 && ctx; d--) ctx = ctx.up;
    return ctx ? { ctx, slot: +m[1] } : null;
}
function readSlots({ fns, top, byId }) {
    const jumpedTo = new Set(top.ops.flatMap((o) => [...o.arg.matchAll(/@ ?(\d+)/g)].map((m) => +m[1])));
    let ctx = { up: null, slots: new Map() };
    top.ctx = ctx;
    const put = (c, slot, v) => c.slots.set(slot, c.slots.has(slot) && c.slots.get(slot) !== v ? null : v);
    top.ops.forEach((o, i) => {
        const prev = top.ops[i - 1];
        if (o.op === "PushContext") ctx = { up: ctx, slots: new Map() };
        else if (o.op === "PopContext") ctx = ctx.up || ctx;
        else if (o.op === "CreateClosure") byId.get(sfiAt(top, firstIndex(o.arg))).ctx = ctx;
        else if (isSta(o.op) && prev.op !== "LdaTheHole") { // the hole only says "not declared yet"
            const fn = prev.op === "CreateClosure" && !jumpedTo.has(o.at)
                ? byId.get(sfiAt(top, firstIndex(prev.arg))) : null;
            const at = o.op.includes("Current") ? { ctx, slot: firstIndex(o.arg) } : null;
            if (fn) fn.isMethod = false; // a function of the module, not of the class
            if (at) put(at.ctx, at.slot, fn);
            else for (let c = ctx; c; c = c.up) c.frozen = true;
        }
    });
    // a closure made inside a function sees the same contexts, since functions with a context of their own are red
    for (const f of fns) for (const o of f.ops) if (f !== top && o.op === "CreateClosure") {
        const g = byId.get(sfiAt(f, firstIndex(o.arg)));
        if (!g.ctx) g.ctx = f.ctx;
    }
    for (const f of fns) if (f !== top) for (const o of f.ops) if (isSta(o.op)) { // a slot written later holds anything
        const at = f.ctx ? slotOf(f, o) : null;
        if (at) at.ctx.slots.set(at.slot, null);
        else for (const g of fns) for (let c = g.ctx; c; c = c.up) c.frozen = true;
    }
}

// ---- control flow, and what every register can hold ----
function edges(f, find) {
    f.succ = f.ops.map((o, i) => {
        const c = CLASS_OF.get(o.op), out = [];
        const add = (at) => {
            need(f.index.has(at), f.name + ": jump to " + at + " hits no instruction");
            out.push(f.index.get(at));
        };
        if (c === "jump" || c === "loop" || c === "branch") {
            const m = /@ (\d+)\)$/.exec(o.arg);
            need(m, f.name + ": jump without a target: " + o.op + " " + o.arg);
            add(+m[1]);
        }
        if (o.op.startsWith("SwitchOn")) {
            const m = /\{(.*)\}$/.exec(o.arg);
            need(m, f.name + ": switch without a table: " + o.arg);
            for (const t of m[1].matchAll(/: @(\d+)/g)) add(+t[1]);
            need(out.length > 0, f.name + ": empty switch table");
        }
        // JumpLoop always jumps, but falling through as well costs nothing and is on the safe side
        if (c !== "jump" && c !== "end" && i + 1 < f.ops.length) out.push(i + 1);
        need(c === "jump" || c === "end" || c === "loop" || i + 1 < f.ops.length, f.name + ": runs off its end");
        return out;
    });
    if (f.handlers !== 0 && f.name !== "(module)") {
        find(f.name, "handler-table", "try / catch / finally or for-of is not modelled");
    }
}
/** Values: this, arg<i>, fn:<id>, global:<name>, member:<of>:<name>, zero; ? = anything, also where two differ. */
function values(f, byId) {
    const at = new Array(f.ops.length).fill(null), todo = [0];
    at[0] = new Map([["<this>", "this"], ...Array.from({ length: 10 }, (_, i) => ["a" + i, "arg" + i])]);
    const get = (s, r) => s.get(r) || "?";
    const step = (s, o) => {
        const args = o.arg.split(", "), op = o.op;
        let acc = "?";
        if (op === "Star") { s.set(args[0], get(s, "acc")); return; }
        if (/^Star\d+$/.test(op)) { s.set("r" + op.slice(4), get(s, "acc")); return; }
        if (op === "Mov") { s.set(args[1], get(s, args[0])); return; }
        if (op === "Ldar") acc = get(s, args[0]);
        else if (op === "LdaZero") acc = "zero";
        else if (op === "LdaGlobal") acc = "global:" + stringAt(f, firstIndex(o.arg));
        else if (op === "GetNamedProperty") {
            const of = get(s, args[0]);
            if (/^(this$|arg\d+$|global:)/.test(of)) acc = "member:" + of + ":" + stringAt(f, firstIndex(o.arg));
        } else if (op === "CreateClosure") acc = "fn:" + sfiAt(f, firstIndex(o.arg));
        else if (isLda(op)) {
            const w = f.ctx ? slotOf(f, o) : null, g = w && !w.ctx.frozen ? w.ctx.slots.get(w.slot) : null;
            if (g) acc = "fn:" + g.id;
        } else if (op === HOLE_CHECK || CLASS_OF.get(op) === "branch"
            || CLASS_OF.get(op) === "jump") return;
        else if (["CallRuntimeForPair", "ForInPrepare", "ResumeGenerator"].includes(op)) s.clear(); // write registers
        s.set("acc", acc);
    };
    while (todo.length > 0) {
        const i = todo.pop(), s = new Map(at[i]);
        step(s, f.ops[i]);
        for (const j of f.succ[i]) {
            if (at[j] === null) { at[j] = new Map(s); todo.push(j); continue; }
            let less = false;
            for (const [r, v] of at[j]) if (v !== "?" && get(s, r) !== v) { at[j].set(r, "?"); less = true; }
            if (less) todo.push(j);
        }
    }
    return at;
}

/** The rule of MARKED for function f. at: values(); storing(i): can the call at i store? red(text) takes a finding. */
function judgeMark(f, at, storing, red) {
    const isStore = (i) => f.stores.has(i), place = (i) => f.ops[i].op + " at " + f.ops[i].at;
    const sets = new Set(), clears = new Set();
    for (const i of f.stores) {
        if (at[i] === null) continue; // not reachable
        const { op, arg } = f.ops[i], args = arg.split(", "), of = at[i].get(args[0]) || "?";
        if (op === "SetNamedProperty") {
            if (stringAt(f, firstIndex(arg)) !== MARK) continue;
            if (of !== "arg0") red("nobody can say whose " + MARK + " is stored by " + place(i));
            else (at[i].get("acc") === "zero" ? clears : sets).add(i);
        } else if (op !== "SetKeyedProperty" || !TABLES.some((t) => of === "member:arg0:" + t)) {
            red("nobody can say what is stored by " + place(i));
        }
    }
    /** Every instruction that can run from one of `start` on, without going on behind one of `stop`. */
    const reach = (start, stop) => {
        const seen = new Set(start), todo = [...seen];
        while (todo.length > 0) {
            const i = todo.pop();
            if (!stop.has(i)) for (const j of f.succ[i]) if (!seen.has(j)) { seen.add(j); todo.push(j); }
        }
        return seen;
    };
    for (const i of reach([0], clears)) {
        if (!clears.has(i) && (isStore(i) || storing(i))) red(MARK + " = 0 does not stand before " + place(i));
    }
    for (const i of reach([0], sets)) {
        if (f.ops[i].op === "Return") red("a path ends without its " + MARK + ": " + place(i));
    }
    for (const i of reach([...sets].flatMap((k) => f.succ[k]), new Set())) {
        const what = isStore(i) ? "a store" : f.sites.has(i) ? "a call" : CLASS_OF.get(f.ops[i].op) === "loop"
            ? "a back edge" : "";
        if (what !== "") red(what + " behind the final " + MARK + ": " + place(i));
    }
}

/** Applies the rules to V8's print. Returns { findings: [{ fn, rule, detail }], rows }. Bad input is a finding. */
export function judge(text) {
    const findings = [], rows = [];
    const find = (fn, rule, detail) => findings.push({ fn, rule, detail });
    try {
        const mod = parse(text), { fns, top, byId } = mod;
        for (const n of mod.foreign) {
            find(n, "foreign-function", "printed inside the window, but not a function of the module");
        }
        readSlots(mod);
        for (const f of fns) edges(f, find);

        // names: the class, its field initialisers and a second class would all print the same one
        const topValues = values(top, byId), count = new Map();
        for (const f of fns) count.set(f.name, (count.get(f.name) || 0) + 1);
        top.ops.forEach((o, i) => {
            const s = topValues[i];
            if (s === null) return;
            const args = o.arg.split(", "), sets = o.op === "SetNamedProperty";
            const v = sets ? s.get("acc") : NAMES_CALLEE.test(o.op) ? s.get(args[0]) : undefined;
            if (v === undefined || !v.startsWith("fn:")) return;
            const g = byId.get(v.slice(3));
            if (!(count.get(g.name) > 1)) return; // a plain function that runs at import keeps its name
            if (!sets) g.name += "(static)";
            else if (/class_fields_symbol/.test(top.pool[firstIndex(args[1])])) g.name += "(fields)";
        });
        const byName = new Map();
        for (const f of fns) {
            if (f.name === "") f.name = "(anonymous)";
            const twice = byName.has(f.name);
            if (twice) find(f.name, "duplicate-name", "two functions of the module print this name");
            byName.set(f.name, twice ? null : f);
        }

        // the table, both ways
        const kindOf = new Map();
        for (const kind of Object.keys(TABLE)) for (const n of TABLE[kind]) {
            if (kindOf.has(n)) find(n, "table-twice", "stands in two rows of TABLE");
            kindOf.set(n, kind);
            if (byName.has(n)) continue;
            find(n, "no-bytecode", "stands in TABLE as " + kind + ", but the module has no such function");
            if (LOOPS[n] !== undefined) find(n, "loop-count", "the module has no such function");
            if (n === MARKED) find(n, "mark-order", "the module has no such function");
        }
        for (const f of fns) {
            f.kind = kindOf.get(f.name) || "HOT";
            if (kindOf.has(f.name)) continue;
            find(f.name, "not-in-table", "a function of the module without a row in TABLE (judged as HOT)");
        }

        // names of properties and globals
        // X._tag.length, X = this or an argument, is the typed array's own length and no getter of the class.
        const tableLength = (f, o, s) => {
            if (o.op !== "GetNamedProperty" || stringAt(f, firstIndex(o.arg)) !== "length") return false;
            const m = /^member:(?:this|arg\d+):(\w+)$/.exec(s.get(o.arg.split(", ")[0]) || "");
            return m !== null && TABLES.includes(m[1]);
        };
        const checkName = (f, o) => {
            const n = stringAt(f, firstIndex(o.arg)), global = /Global/.test(o.op), load = /^(Get|Lda)/.test(o.op);
            const g = global ? null : byName.get(n), cold = f.kind === "COLD";
            if (load && !global && GETTERS.has(n)) {
                find(f.name, "getter-read", "reads the getter " + n + " at " + o.at);
                return;
            }
            if (load && g && g !== top && g.isMethod !== false) return; // a store would shadow the method
            const covers = !load && g && g !== top && g.isMethod !== false; // an own field would hide the method
            if (n !== null && !global && !covers && FIELDS.test(n)) return;
            if (load && (BUILTINS.has(n) || (cold && COLD_BUILTINS.has(n)))) return;
            find(f.name, "unknown-property", (load ? "loads " : "stores ") + (global ? "the global " : "")
                + (n || "a symbol") + " at " + o.at + ": not in FIELDS, not a known builtin");
        };
        // call sites and stores
        for (const f of fns) {
            const at = f.at = values(f, byId);
            f.lengths = new Set(); f.stores = new Set(); f.loops = 0; f.sites = new Map(); f.unresolved = 0;
            f.ops.forEach((o, i) => {
                const c = CLASS_OF.get(o.op);
                if (c === undefined) {
                    find(f.name, "unknown-opcode", o.op + " at " + o.at + " is not classified in OPCODES");
                    return;
                }
                if (c === "context" && f !== top) {
                    find(f.name, "own-context", o.op + ": contexts, generators, pending throws are not modelled");
                }
                if (c === "loop") f.loops++;
                if (c === "store") f.stores.add(i);
                if (at[i] === null) return; // not reachable
                // an accessor of the class is a call that prints as a property
                const ownLength = tableLength(f, o, at[i]);
                if (ownLength) f.lengths.add(i);
                if (NAMED.test(o.op) && !ownLength) checkName(f, o);
                if (/KeyedProperty$|KeyedOwnProperty$/.test(o.op)) { // only the cells of a table have computed names
                    const of = at[i].get(o.arg.split(", ")[0]) || "?";
                    const m = /^member:(?:this|arg\d+):(\w+)$/.exec(of), plain = /^(this|arg\d+)$/.test(of);
                    if (m === null || !TABLES.includes(m[1])) find(f.name, "computed-property", "a computed property "
                        + (plain ? "of this or of an argument at " : "of something that is no table at ") + o.at);
                }
                if (/Spread|Iter/.test(o.op)) find(f.name, "iterates", o.op + " at " + o.at);
                if (/^[GS]etNamedProperty$/.test(o.op) && !ownLength) {
                    const n = o.op.slice(0, 3).toLowerCase() + " " + stringAt(f, firstIndex(o.arg));
                    if (byName.has(n)) f.sites.set(i, { label: n, callee: byName.get(n), pure: false });
                }
                if (c !== "call") return;
                const named = NAMES_CALLEE.test(o.op), v = (named && at[i].get(o.arg.split(", ")[0])) || "?";
                const site = { label: named ? o.op : o.op + " " + o.arg.split(",")[0], callee: null, pure: false };
                if (v.startsWith("fn:")) site.callee = byId.get(v.slice(3));
                else if (v.startsWith("member:this:")) {
                    site.label = "this." + v.slice(12);
                    site.callee = byName.get(v.slice(12)) || null;
                } else if (v !== "?") {
                    site.label = v.replace(/^member:global:|^global:/, "").replace(":", ".");
                    site.pure = PURE.has(site.label) && !o.op.includes("Spread"); // a spread runs an iterator
                }
                if (site.callee) site.label = site.callee.name;
                if (!site.callee && !site.pure) f.unresolved++;
                f.sites.set(i, site);
            });
        }

        // "may store", over calls, until nothing changes. A callee nobody can name stores.
        for (const f of fns) f.may = f.stores.size > 0;
        const storing = (s) => (s.callee ? s.callee.may : !s.pure);
        for (let again = true; again;) {
            again = false;
            for (const f of fns) if (!f.may && [...f.sites.values()].some(storing)) { f.may = true; again = true; }
        }

        for (const f of fns) if (f.name === MARKED) {
            judgeMark(f, f.at, (i) => f.sites.has(i) && storing(f.sites.get(i)), (d) => find(f.name, "mark-order", d));
        }

        // a function that reaches itself through calls is a loop without a JumpLoop
        for (const f of fns) {
            const seen = new Set(), next = [f];
            while (next.length > 0) for (const { callee } of next.pop().sites.values()) {
                if (callee && !seen.has(callee)) { seen.add(callee); next.push(callee); }
            }
            if (seen.has(f)) find(f.name, "loop", "calls itself, directly or through another function");
        }

        for (const f of fns) {
            const from = new Map(), todo = [];
            const seed = [...f.stores, ...[...f.sites].filter(([, s]) => storing(s)).map(([i]) => i)];
            const reach = (i, store) => {
                for (const j of f.succ[i]) if (!from.has(j)) { from.set(j, store); todo.push(j); }
            };
            for (const i of new Set(seed)) reach(i, i);
            while (todo.length > 0) { const i = todo.pop(); reach(i, from.get(i)); }
            const hits = [...f.sites].filter(([i]) => from.has(i));
            for (const i of f.lengths) if (from.has(i)) {
                find(f.name, "length-after-store", "reads the length of a table at " + f.ops[i].at +
                    ", reachable after a store");
            }
            f.ops.forEach((o, i) => {
                if (CLASS_OF.get(o.op) !== "check" || !from.has(i)) return;
                // A constant of the module comes from a context slot, or from a module variable if it is exported: a
                // function with a context of its own is red, and a local variable of that name lies in a register.
                const load = f.ops[i - 1].op, ofModule = isLda(load) || load === "LdaModuleVariable";
                const n = o.op === HOLE_CHECK && ofModule ? stringAt(f, firstIndex(o.arg)) : null;
                if (n !== null && HOLES[f.name]?.includes(n)) return;
                find(f.name, "hole-after-store", o.op + " " + (n ?? "of no constant of the module") + " at " + o.at +
                    ", reachable after a store, and not in HOLES");
            });
            // reset() has no MARK of its own: its call of MARKED has to be its first store and its last call
            if (f.kind === "RESET") for (const [i, s] of hits) {
                find(f.name, "mark-order", "calls " + s.label + " at " + f.ops[i].at + ", reachable after a store");
            }
            if (f.kind === "HOT" || f.kind === "WALK") {
                const origin = (i) => { // the store that instruction i can come after
                    const st = from.get(i), w = f.stores.has(st) ? null : f.sites.get(st);
                    return (w === null ? f.ops[st].op : "inside " + w.label
                        + (w.callee ? "" : " (callee unknown, so it counts as storing)")) + " at " + f.ops[st].at;
                };
                f.ops.forEach((o, i) => {
                    if (CLASS_OF.get(o.op) !== "loop" || !from.has(i)) return;
                    find(f.name, "loop-after-store", o.op + " at " + o.at + ", reachable after the store " + origin(i));
                });
                for (const [i, s] of hits) {
                    find(f.name, "call-after-store",
                        "calls " + s.label + " at " + f.ops[i].at + ", reachable after the store " + origin(i));
                }
                if (f.unresolved > 0) {
                    find(f.name, "unresolved-call", f.unresolved + " calls whose callee nobody can name");
                }
            }
            for (const [i, s] of f.sites) {
                const k = s.callee ? s.callee.kind : "", cool = f.kind === "RESET" || f.kind === "COLD";
                if (k === "WALK" ? !WALK_CALLERS.has(f.name) : !cool && (k === "COLD" || k === "RESET")) {
                    find(f.name, "hot-calls-loop", "calls the " + k + " function " + s.label + " at " + f.ops[i].at);
                }
            }
            const wanted = LOOPS[f.name] ?? 0;
            if (f.loops !== wanted) {
                find(f.name, wanted === 0 ? "loop" : "loop-count", f.loops + " JumpLoop in a " + f.kind +
                    " function, want " + wanted);
            }
            rows.push({ fn: f.name, kind: f.kind, bytes: f.bytes, stores: f.stores.size, calls: f.sites.size,
                after: hits.length, loops: f.loops, mayStore: f.may, unresolved: f.unresolved });
        }
    } catch (e) {
        find("(output)", e instanceof Unreadable ? "unreadable" : "judge-crashed",
            String(e instanceof Unreadable ? e.message : e.stack));
    }
    if (rows.length === 0 && findings.length === 0) find("(output)", "unreadable", "nothing was judged");
    return { findings, rows };
}
export function format({ findings, rows }) {
    const out = [];
    for (const r of rows) {
        out.push(r.fn.padEnd(16) + r.kind.padEnd(6) + ("bytes " + r.bytes).padEnd(12)
            + ("stores " + r.stores).padEnd(11) + ("calls " + r.calls).padEnd(10)
            + ("after a store " + r.after).padEnd(18) + ("loops " + r.loops).padEnd(9)
            + (r.mayStore ? "may store" : "pure     ")
            + (r.unresolved > 0 ? "  unresolved calls " + r.unresolved : ""));
    }
    for (const f of findings) out.push("RED " + f.fn + " [" + f.rule + "] " + f.detail);
    return out.join("\n");
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
    if (process.argv[2] === "--child") await child(process.argv[3]);
    else {
        const file = process.argv[2] || SUBJECT, r = judge(await dump(file));
        console.log("node " + process.version + "  " + file + "\n" + format(r));
        const n = r.findings.length;
        console.log(n === 0 ? "LEAF OK " + r.rows.length + " functions" : "LEAF RED " + n + " findings");
        process.exitCode = n === 0 ? 0 : 1;
    }
}
