// The project of a session's own task list, kept in `.cck/task-projects.json` as
// {taskListId: {project, at}}. A task list outlives its transcript, and the transcript is the only
// place the project is written, so the board records it while both exist. The user can also assign
// one to a list whose transcript is already gone. Bounded by the task dir (`prune`) and a cap.

const { httpError } = require('./http-error');

const MAX_ENTRIES = 2000;
const MAX_PATH = 4096;

const isPath = (s) => typeof s === 'string' && s.length > 0 && s.length <= MAX_PATH;

function readEntries(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [id, e] of Object.entries(obj)) {
    if (isPath(id) && isPath(e?.project)) out[id] = { project: e.project, at: Number(e.at) || 0 };
  }
  return out;
}

// The newest entries win, so a user who keeps task dirs forever loses the oldest ones first.
function capped(entries) {
  const ids = Object.keys(entries);
  if (ids.length <= MAX_ENTRIES) return entries;
  ids.sort((a, b) => entries[b].at - entries[a].at);
  return Object.fromEntries(ids.slice(0, MAX_ENTRIES).map((id) => [id, entries[id]]));
}

/**
 * @param {object} o
 * @param {() => object|null|undefined} o.load `undefined` means keep what is in memory
 * @param {(data: object) => void} o.save throws when the file must not or cannot be written
 */
function createTaskProjectStore({ load, save }) {
  let entries = {};
  // Changes not yet written: `remember` runs for every session of every session list, so it only
  // touches memory and `flush` writes once. null marks a removed entry.
  let pending = new Map();

  function reload() {
    const saved = load();
    if (saved === undefined) return;
    entries = readEntries(saved);
    for (const [id, e] of pending) {
      if (e) entries[id] = e;
      else delete entries[id];
    }
  }
  reload();

  const get = (id) => entries[id]?.project || null;

  // From a transcript, which is the truth: it replaces an assignment.
  function remember(id, project, now = Date.now()) {
    if (!isPath(id) || !isPath(project) || entries[id]?.project === project) return false;
    entries[id] = { project, at: now };
    pending.set(id, entries[id]);
    return true;
  }

  // Another board on the same config dir writes the same file, so read it again first: only the
  // entries this board changed replace what is there.
  function flush() {
    if (pending.size === 0) return false;
    reload();
    entries = capped(entries);
    save(entries);
    pending = new Map();
    return true;
  }

  // By the user. A null project takes the assignment away.
  function assign(id, project, now = Date.now()) {
    if (!isPath(id)) throw httpError(400, 'Bad task list id');
    if (project !== null && !isPath(project)) throw httpError(400, 'Bad project path');
    if (project === null) delete entries[id];
    else entries[id] = { project, at: now };
    pending.set(id, project === null ? null : entries[id]);
    flush();
  }

  const listsOf = (project) => Object.keys(entries).filter((id) => entries[id].project === project);

  // Drops the entries whose task dir is gone. Returns how many. `existing` is the set of task dir
  // names, or null when the tasks folder could not be listed: an assignment cannot be made again
  // from anything else, so a bad read must drop nothing.
  function prune(existing) {
    if (!existing) return 0;
    reload();
    const gone = Object.keys(entries).filter((id) => !existing.has(id));
    if (gone.length === 0) return 0;
    for (const id of gone) {
      delete entries[id];
      pending.set(id, null);
    }
    flush();
    return gone.length;
  }

  return { get, remember, assign, flush, listsOf, prune, reload };
}

module.exports = { createTaskProjectStore, MAX_ENTRIES };
