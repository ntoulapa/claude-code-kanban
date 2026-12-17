// A task's labels are metadata.labels = [{name, color}] in its task file, set from the board's
// detail panel. `taskLabels` in public/app.js reads them with the same limits, because a tool
// outside cck can write the file too.

const MAX_LABELS = 8;
const MAX_NAME = 32;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

// The list to store, or null when the value is not a list of well-formed labels. A label
// whose name repeats an earlier one (case ignored) is dropped.
function sanitizeLabels(value) {
  if (!Array.isArray(value) || value.length > MAX_LABELS) return null;
  const seen = new Set();
  const out = [];
  for (const l of value) {
    if (typeof l?.name !== 'string' || typeof l.color !== 'string' || !COLOR_RE.test(l.color)) return null;
    const name = l.name.trim();
    if (!name || name.length > MAX_NAME) return null;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, color: l.color.toLowerCase() });
  }
  return out;
}

module.exports = { sanitizeLabels, MAX_LABELS, MAX_NAME };
