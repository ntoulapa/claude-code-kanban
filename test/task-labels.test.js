const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sanitizeLabels, MAX_LABELS, MAX_NAME } = require('../lib/task-labels');

const app = readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function appFunction(name) {
  const src = new RegExp(`^function ${name}\\([^)]*\\) \\{[\\s\\S]*?^\\}`, 'm').exec(app)[0];
  const context = vm.createContext({});
  vm.runInContext(src, context);
  return context[name];
}

const taskLabels = appFunction('taskLabels');
const plain = (v) => JSON.parse(JSON.stringify(v));
const read = (list) => plain(taskLabels({ metadata: { labels: list } }));

describe('taskLabels', () => {
  it('reads name and color', () => {
    assert.deepEqual(read([{ name: 'bug', color: '#E5484D' }]), [{ name: 'bug', color: '#e5484d' }]);
  });

  it('is empty without metadata or with a labels value that is not a list', () => {
    assert.deepEqual(plain(taskLabels({})), []);
    assert.deepEqual(read('bug'), []);
    assert.deepEqual(read({ name: 'bug' }), []);
  });

  it('falls back to gray for a color that is not #rrggbb', () => {
    for (const color of ['red', '#fff', '#e5484d;background:url(x)', '#e5484d"', 5, undefined]) {
      assert.equal(read([{ name: 'bug', color }])[0].color, '#8b949e');
    }
  });

  it('drops entries without a name and a name that repeats, case ignored', () => {
    const list = [null, { name: '' }, { name: '  ' }, { color: '#e5484d' }, { name: 'Bug' }, { name: 'bug' }];
    assert.deepEqual(
      read(list).map((l) => l.name),
      ['Bug'],
    );
  });

  it('caps the name and keeps the first 8', () => {
    const list = 'abcdefghij'.split('').map((name) => ({ name, color: '#e5484d' }));
    assert.equal(read(list).length, 8);
    assert.equal(read([{ name: 'x'.repeat(40), color: '#e5484d' }])[0].name.length, 32);
  });
});

describe('sanitizeLabels', () => {
  it('trims the name and lowercases the color', () => {
    assert.deepEqual(sanitizeLabels([{ name: ' bug ', color: '#E5484D', extra: 1 }]), [
      { name: 'bug', color: '#e5484d' },
    ]);
  });

  it('takes an empty list, which clears the labels', () => {
    assert.deepEqual(sanitizeLabels([]), []);
  });

  it('drops a repeated name', () => {
    const list = [
      { name: 'Bug', color: '#e5484d' },
      { name: 'bug', color: '#30a46c' },
    ];
    assert.deepEqual(sanitizeLabels(list), [{ name: 'Bug', color: '#e5484d' }]);
  });

  it('refuses a value that is not a list of well-formed labels', () => {
    const ok = { name: 'bug', color: '#e5484d' };
    const bad = [
      'bug',
      { name: 'bug' },
      [null],
      [{ name: 'bug' }],
      [{ name: '', color: '#e5484d' }],
      [{ name: 'bug', color: 'red' }],
      [{ name: 'bug', color: '#e5484d;x' }],
      [{ name: 5, color: '#e5484d' }],
      [{ name: 'x'.repeat(MAX_NAME + 1), color: '#e5484d' }],
      Array(MAX_LABELS + 1).fill(ok),
    ];
    for (const value of bad) assert.equal(sanitizeLabels(value), null, JSON.stringify(value));
  });

  it('agrees with the board on what it stores', () => {
    const stored = sanitizeLabels([
      { name: ' Bug ', color: '#E5484D' },
      { name: 'x'.repeat(MAX_NAME), color: '#30a46c' },
    ]);
    assert.deepEqual(read(stored), stored);
  });
});
