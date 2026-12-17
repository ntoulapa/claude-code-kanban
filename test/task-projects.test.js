const { describe, it } = require('node:test');
const assert = require('node:assert');
const { createTaskProjectStore, MAX_ENTRIES } = require('../lib/task-projects');

function memoryFile(initial = null) {
  const file = { data: initial, writes: 0 };
  return {
    file,
    load: () => (file.data === null ? null : JSON.parse(JSON.stringify(file.data))),
    save: (data) => {
      file.data = JSON.parse(JSON.stringify(data));
      file.writes++;
    },
  };
}

describe('createTaskProjectStore', () => {
  it('remembers a project in memory and writes it on flush', () => {
    const f = memoryFile();
    const store = createTaskProjectStore(f);
    assert.strictEqual(store.remember('a', '/p/one', 5), true);
    assert.strictEqual(store.get('a'), '/p/one');
    assert.strictEqual(f.file.writes, 0);
    assert.strictEqual(store.flush(), true);
    assert.deepStrictEqual(f.file.data, { a: { project: '/p/one', at: 5 } });
  });

  it('does not write when nothing changed', () => {
    const f = memoryFile({ a: { project: '/p/one', at: 5 } });
    const store = createTaskProjectStore(f);
    assert.strictEqual(store.remember('a', '/p/one', 9), false);
    assert.strictEqual(store.flush(), false);
    assert.strictEqual(f.file.writes, 0);
  });

  it('lets the transcript replace an assignment', () => {
    const f = memoryFile();
    const store = createTaskProjectStore(f);
    store.assign('a', '/p/guess', 1);
    store.remember('a', '/p/real', 2);
    assert.strictEqual(store.get('a'), '/p/real');
  });

  it('assigns, lists by project and takes an assignment away', () => {
    const f = memoryFile();
    const store = createTaskProjectStore(f);
    store.assign('a', '/p/one', 1);
    store.assign('b', '/p/one', 2);
    store.assign('c', '/p/two', 3);
    assert.deepStrictEqual(store.listsOf('/p/one').sort(), ['a', 'b']);
    store.assign('a', null);
    assert.strictEqual(store.get('a'), null);
    assert.deepStrictEqual(Object.keys(f.file.data).sort(), ['b', 'c']);
  });

  it('rejects a bad id or project', () => {
    const store = createTaskProjectStore(memoryFile());
    assert.throws(() => store.assign('', '/p'), /Bad task list id/);
    assert.throws(() => store.assign('a', 7), /Bad project path/);
  });

  it('keeps what another board wrote meanwhile', () => {
    const f = memoryFile();
    const store = createTaskProjectStore(f);
    store.remember('a', '/p/one', 1);
    f.file.data = { z: { project: '/p/other', at: 4 } };
    store.flush();
    assert.deepStrictEqual(Object.keys(f.file.data).sort(), ['a', 'z']);
  });

  it('prunes the entries whose task dir is gone', () => {
    const f = memoryFile({ a: { project: '/p', at: 1 }, b: { project: '/p', at: 2 } });
    const store = createTaskProjectStore(f);
    assert.strictEqual(store.prune(new Set(['b'])), 1);
    assert.deepStrictEqual(Object.keys(f.file.data), ['b']);
    assert.strictEqual(store.prune(new Set(['b'])), 0);
  });

  it('prunes nothing when the tasks folder could not be listed', () => {
    const f = memoryFile({ a: { project: '/p', at: 1 } });
    const store = createTaskProjectStore(f);
    assert.strictEqual(store.prune(null), 0);
    assert.strictEqual(store.get('a'), '/p');
    assert.strictEqual(f.file.writes, 0);
  });

  it('drops the oldest entries past the cap', () => {
    const f = memoryFile();
    const store = createTaskProjectStore(f);
    for (let i = 0; i <= MAX_ENTRIES; i++) store.remember(`id${i}`, '/p', i + 1);
    store.flush();
    assert.strictEqual(Object.keys(f.file.data).length, MAX_ENTRIES);
    assert.strictEqual(f.file.data.id0, undefined);
  });

  it('skips malformed entries in the file', () => {
    const store = createTaskProjectStore(memoryFile({ a: { project: 3 }, b: 'x', c: { project: '/p' } }));
    assert.strictEqual(store.get('a'), null);
    assert.strictEqual(store.get('c'), '/p');
  });
});
