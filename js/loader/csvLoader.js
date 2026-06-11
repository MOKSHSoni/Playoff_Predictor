/**
 * CSV Loader
 * Parses a CSV schedule file into the internal schedule format.
 *
 * Expected columns (case-insensitive, flexible order):
 *   matchNo, team1, team2, date, winner, result,
 *   runsTeam1, oversTeam1, runsTeam2, oversTeam2
 */

function normaliseHeader(h) {
  return h.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseOvers(v) {
  if (!v || v.trim() === '') return null;
  const n = parseFloat(v.replace(',', '.'));
  return isNaN(n) ? null : n;
}

/**
 * Parse CSV text and return a schedule object.
 */
export function parseCsvSchedule(csvText) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    throw new Error('CSV must have a header row and at least one data row.');
  }

  const rawHeaders = lines[0].split(',');
  const headers = rawHeaders.map(normaliseHeader);

  const col = (name) => {
    const idx = headers.indexOf(name);
    return idx === -1 ? null : idx;
  };

  const get = (row, name) => {
    const idx = col(name);
    return idx === null ? '' : (row[idx] || '').trim();
  };

  const teamsSet = new Set();
  const fixtures = [];

  lines.slice(1).forEach((line, idx) => {
    const row = line.split(',');
    const team1 = get(row, 'team1') || get(row, 'hometeam');
    const team2 = get(row, 'team2') || get(row, 'awayteam');

    if (!team1 || !team2) return; // skip blank rows

    teamsSet.add(team1);
    teamsSet.add(team2);

    const winner = get(row, 'winner') || null;
    const result = get(row, 'result') || (winner ? 'win' : null);
    const status = winner || result ? 'completed' : 'upcoming';

    fixtures.push({
      id: String(idx + 1),
      matchNo: get(row, 'matchno') || idx + 1,
      team1,
      team2,
      date: get(row, 'date') || null,
      winner: winner || null,
      result,
      status,
      runsTeam1: get(row, 'runsteam1') ? Number(get(row, 'runsteam1')) : null,
      runsTeam2: get(row, 'runsteam2') ? Number(get(row, 'runsteam2')) : null,
      oversTeam1: parseOvers(get(row, 'oversteam1')),
      oversTeam2: parseOvers(get(row, 'oversteam2')),
    });
  });

  return {
    teams: [...teamsSet],
    fixtures,
  };
}
