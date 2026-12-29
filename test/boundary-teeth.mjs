// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
// Teeth for boundary.test.mjs: plant one fault in the real source, run the check it was made for, expect red.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = process.env.TLSF_SUBJECT || fileURLToPath(new URL('../Tlsf.js', import.meta.url));
const SUITE = fileURLToPath(new URL('./boundary.test.mjs', import.meta.url));

// [name, check, old text, new text, ...more pairs]; every old text must stand exactly once.
const FAULTS = [
  ['minus-zero-kept', 'B01', 'this._length = length | 0;', 'this._length = length;'],
  ['version-text', 'B01', 'export const VERSION = "', 'export const VERSION = "9'],
  ['one-block-above-limit', 'B02',
    'this._liveBlocks >= this._maxBlocks) return this._refuse("alloc");',
    'this._liveBlocks > this._maxBlocks) return this._refuse("alloc");'],
  ['maxblocks-zero-taken', 'B02', 'isWhole(maxBlocks, 1, MAX_BLOCKS)', 'isWhole(maxBlocks, 0, MAX_BLOCKS)'],
  ['large-limit-clamped', 'B03',
    'const nodes = 2 * maxBlocks + 2;', 'const nodes = 2 * Math.min(maxBlocks, 262144) + 2;'],
  ['align-max-refused', 'B04', 'isWhole(align, 1, MAX_LENGTH)', 'isWhole(align, 1, MAX_LENGTH - 1)'],
  ['fractions-taken', 'B05', '(v | 0) === v &&', '(v | 0) === (v | 0) &&'],
  ['error-runs-caller-code', 'B06', 'function shown(v) { return', 'function shown(v) { return "" + String(v); return'],
  ['align-defaults-to-1', 'B07', 'allocAligned(size, align) {', 'allocAligned(size, align = 1) {'],
  ['head-one-unit-short', 'B08', 'this._size(head) >= size', 'this._size(head) >= size - 1'],
  ['no-walk-of-own-class', 'B09',
    'while (n !== 0 && this._size(n) < size) n = fnext[n];', 'if (n !== 0 && this._size(n) < size) n = 0;'],
  ['class-above-skipped', 'B09', 'this._sl[row] & (-2 << i)', 'this._sl[row] & (-4 << i)'],
  ['full-pool-answers-0', 'B10',
    'f = this._late(size);\n            if (f === 0) return NO_SPACE;',
    'f = this._late(size);\n            if (f === 0) return this._fl === 0 ? 0 : NO_SPACE;'],
  ['empty-range-at-length-0', 'B11', 'const any = length === 0 ? 0 : 1;', 'const any = 1;'],
  ['no-merge-on-both-sides', 'B12', 'nfree = tag[nx] < 0;', 'nfree = !pfree && tag[nx] < 0;'],
  ['islive-truncates', 'B13',
    'this._tag[handle & this._mask] === handle;', 'this._tag[handle & this._mask] === (handle | 0);'],
  ['grow-by-1-ignored', 'B14', 'if (newLength === length) return;', 'if (newLength - length < 2) return;'],
  ['grow-never-widens', 'B14', 'const wide = this._tag[last] < 0;', 'const wide = false;'],
  ['grown-range-behind-head', 'B15',
    'const h = fnext[n] = heads[ti];\n        fprev[n] = 0;\n        if (h !== 0) fprev[h] = n;\n' +
    '        heads[ti] = n;',
    'const h = heads[ti];\n        if (h === 0) { fnext[n] = 0; fprev[n] = 0; heads[ti] = n; } else {\n' +
    '            const s = fnext[h]; fnext[n] = s; fprev[n] = h; fnext[h] = n; if (s !== 0) fprev[s] = n;\n' +
    '        }'],
  ['align-as-power-of-two', 'B16', 'const over = this._off[f] % align;', 'const over = this._off[f] & (align - 1);'],
  ['align-size-cut-to-64k', 'B16',
    'this._find(size + (align - 1))', 'this._find(Math.min(size, 65536) + (align - 1))'],
  ['gap-without-rest-refused', 'B17',
    'if (this._size(f) - size < gap) return NO_SPACE;',
    'if (this._size(f) - size < gap + (gap > 0 ? 1 : 0)) return NO_SPACE;'],
  ['align-cut-to-29-bits', 'B18', 'align |= 0;', 'align &= 0x1fffffff;'],
  ['big-size-skips-fit', 'B18',
    'if (this._size(f) - size < gap) return', 'if (this._size(f) - size < gap && size < 2 ** 29) return'],
  ['reset-keeps-list-bits', 'B19', 'for (let i = 0; i < ROWS; i++) sl[i] = 0;', ';'],
  ['wear-counted-on-even', 'B20', 'limit -= worn & 1;', 'limit -= (worn & 1) ^ 1;'],
  ['last-handle-off-by-one', 'B20', 'if (ended >= MAX_HANDLE - this._mask)', 'if (ended >= MAX_HANDLE)'],
  ['islive-takes-minus-1', 'B20',
    'typeof handle === "number" && handle > 0 && this._tag', 'typeof handle === "number" && this._tag'],
  ['reset-limit-rounds-down', 'B21', '((worn + 1) >> 1)', '(worn >> 1)'],
  ['reset-revives-last-handle', 'B21', 't >= MAX_HANDLE - mask ? DEAD', 't >= MAX_HANDLE ? DEAD'],
  ['reset-returns-instance', 'B19', 'reset() { rebuild(this); }', 'reset() { rebuild(this); return this; }'],
  ['worn-entry-carries-block', 'B22', 'if (rest !== 0 || tag[f] === DEAD)', 'if (rest !== 0)'],
  ['worn-entry-carries-aligned-block', 'B22',
    'if (gap !== 0 || rest !== 0 || tag[f] === DEAD)', 'if (gap !== 0 || rest !== 0)'],
  ['next-head-class-stale', 'B23', '(fprev[nx] === 0 || fprev[nx] === pv)', 'fprev[nx] === 0'],
  ['free-writes-first', 'B24', 'free(handle) { this._release', 'free(handle) { this._last = handle; this._release'],
  ['grow-writes-early', 'B24',
    'if (newLength === length) return;', 'if (newLength === length) return; this._length = newLength;'],
  ['grow-reads-a-getter', 'B25', 'const length = this._length;', 'const length = this.length;'],
  ['constructor-calls-reset', 'B25', 'rebuild(this);\n    }', 'this.reset();\n    }'],
  ['torn-error-without-method', 'B26', '"[lite-tlsf] " + op + ": an earlier', '"[lite-tlsf] an earlier'],
];

const dir = mkdtempSync(join(tmpdir(), 'tlsf-teeth-'));
const SIDE_BY_SIDE = 6;

function run(subject, only) {
  const args = ['--test-reporter=tap'];
  if (only) args.push(`--test-name-pattern=^boundary ${only} `);
  args.push(SUITE);
  return new Promise((done) => {
    const child = spawn(process.execPath, args,
      { env: { ...process.env, TLSF_SUBJECT: subject }, stdio: ['ignore', 'pipe', 'inherit'], timeout: 90000 });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { stdout += d; });
    child.on('close', (status, signal) => done({ status, signal, stdout }));
  });
}

// The first line of the error of the named check, or null when that check did not turn red.
function redReason(out, id) {
  const lines = out.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`not ok `) && l.includes(` - boundary ${id} `));
  if (at < 0) return null;
  const e = lines.findIndex((l, i) => i > at && l.trim().startsWith('error:'));
  const text = lines[e].trim().slice(6).trim();
  return (text === '|-' || text === '>-' ? lines[e + 1].trim() : text).slice(0, 70);
}

let bad = 0;
try {
  const source = readFileSync(SOURCE, 'utf8');
  const copy = join(dir, 'unedited.mjs');
  writeFileSync(copy, source);
  const base = await run(copy);
  const count = (key) => Number((base.stdout.match(new RegExp(`^# ${key} (\\d+)`, 'm')) || [])[1]);
  console.log(`UNEDITED status ${base.status} pass ${count('pass')} fail ${count('fail')}`);
  if (base.status !== 0) bad++;

  // Every edit is checked before the first faulty build runs.
  const planted = FAULTS.map(([name, id, ...pairs]) => {
    let text = source;
    for (let i = 0; i < pairs.length; i += 2) {
      const n = text.split(pairs[i]).length - 1;
      if (n !== 1) throw new Error(`${name}: old text stands ${n} times: ${pairs[i]}`);
      text = text.replace(pairs[i], () => pairs[i + 1]);
    }
    const file = join(dir, `${name}.mjs`);
    writeFileSync(file, text);
    return { name, id, file };
  });
  let next = 0;
  const worker = async () => {
    while (next < planted.length) {
      const f = planted[next++];
      const r = await run(f.file, f.id);
      f.why = r.status === 0 || r.signal ? null : redReason(r.stdout, f.id);
      f.end = `status ${r.status} signal ${r.signal}`;
    }
  };
  await Promise.all(Array.from({ length: SIDE_BY_SIDE }, worker));

  const ids = [...readFileSync(SUITE, 'utf8').matchAll(/^test\('boundary (B\d\d) /gm)].map((m) => m[1]);
  const caught = new Set();
  let survived = 0;
  for (const f of planted) {
    if (f.why === null) {
      survived++;
      console.log(`SURVIVED ${f.name} ${f.id} ${f.end}`);
    } else {
      caught.add(f.id);
      console.log(`CAUGHT ${f.name} ${f.id} -- ${f.why}`);
    }
  }
  const bare = ids.filter((id) => !caught.has(id));
  console.log(`TOTAL faults ${FAULTS.length} caught ${FAULTS.length - survived} survived ${survived}; ` +
    `checks ${ids.length}, without a caught fault: ${bare.join(' ') || 'none'}`);
  bad += survived + bare.length + (ids.length === 0 ? 1 : 0);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exitCode = bad ? 1 : 0;
