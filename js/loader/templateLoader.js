/**
 * Template Loader
 * Loads tournament schedule templates from JSON files and normalises them
 * into the internal schedule format expected by the rest of the app.
 */

/**
 * Parse overs string/number into a decimal float.
 */
function parseOvers(v) {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
}

/**
 * Normalise a raw JSON template into the schedule format:
 *   { teams: string[], fixtures: Fixture[] }
 *
 * Supports two JSON shapes:
 *   1. { teams: string[], fixtures: [...] }          (modern)
 *   2. { teams: string[], matches: [...] }            (legacy)
 */
function normaliseTemplate(raw) {
  const teams = Array.isArray(raw.teams)
    ? raw.teams.map((t) => (typeof t === 'string' ? t : t.name || String(t)))
    : [];

  const rawFixtures = raw.fixtures || raw.matches || [];

  const fixtures = rawFixtures.map((f, idx) => {
    const id = f.id != null ? String(f.id) : String(idx + 1);
    const team1 = f.team1 || f.homeTeam || f.home || '';
    const team2 = f.team2 || f.awayTeam || f.away || '';
    const winner = f.winner || null;
    const result = f.result || (winner ? 'win' : null);
    const status = f.status || (winner || result ? 'completed' : 'upcoming');

    return {
      id,
      matchNo: f.matchNo != null ? f.matchNo : idx + 1,
      team1,
      team2,
      date: f.date || null,
      winner,
      result,
      status,
      runsTeam1: f.runsTeam1 != null ? Number(f.runsTeam1) : null,
      runsTeam2: f.runsTeam2 != null ? Number(f.runsTeam2) : null,
      oversTeam1: parseOvers(f.oversTeam1),
      oversTeam2: parseOvers(f.oversTeam2),
    };
  });

  return { teams, fixtures };
}

/**
 * Load a template by path and return a normalised schedule object.
 */
export async function loadTemplate(templatePath) {
  if (!templatePath) {
    throw new Error('No template path provided.');
  }

  // templatePath is already the full relative path (e.g. "data/templates/cricket/ipl_2026.json")
  const url = templatePath;

  let raw;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} when loading template "${url}".`);
    }
    raw = await response.json();
  } catch (err) {
    throw new Error(`Failed to load template "${url}": ${err.message}`);
  }

  return normaliseTemplate(raw);
}
