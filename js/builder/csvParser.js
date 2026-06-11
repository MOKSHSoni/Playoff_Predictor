export function parseCsvSchedule(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) {
    return { teams: [], fixtures: [] };
  }

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const rows = lines.slice(1).map(line => line.split(',').map(value => value.trim()));

  const fixtures = rows.map(values => {
    const row = headers.reduce((obj, header, index) => {
      obj[header] = values[index] || '';
      return obj;
    }, {});

    return {
      matchNo: Number(row.matchno) || Number(row.matchNo) || 0,
      team1: row.team1 || row.hometeam || row.home || '',
      team2: row.team2 || row.awayteam || row.away || '',
      date: row.date || '',
      result: row.result || '',
      winner: row.winner || ''
    };
  });

  const teams = Array.from(new Set(fixtures.flatMap(f => [f.team1, f.team2]).filter(Boolean))).sort();
  return { teams, fixtures };
}
