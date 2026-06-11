import { parseCsvSchedule } from './csvParser.js';

export function buildScheduleFromTemplate(templateData) {
  if (!templateData) {
    throw new Error('Template data is required to build schedule');
  }

  const teams = templateData.teams || [];
  const fixtures = templateData.fixtures || templateData.matches || [];

  return {
    name: templateData.name || 'Template Tournament',
    sport: templateData.sport || 'Cricket',
    season: templateData.season || '2026',
    teams: teams.map(team => ({ name: team, shortName: String(team).slice(0, 3).toUpperCase() })),
    fixtures: fixtures.map((fixture, index) => ({
      id: fixture.id || `match_${fixture.matchNo || index + 1}`,
      matchNo: fixture.matchNo || index + 1,
      team1: fixture.team1,
      team2: fixture.team2,
      date: fixture.date || null,
      venue: fixture.venue || null,
      status: fixture.status || (fixture.winner || fixture.result ? 'completed' : 'scheduled'),
      winner: fixture.winner || null,
      result: fixture.result || null,
      details: fixture.details || {}
    })),
    metadata: {
      source: 'template',
      loadedAt: new Date().toISOString()
    }
  };
}

export function buildScheduleFromCSV(csvText) {
  const data = parseCsvSchedule(csvText);
  return {
    name: 'CSV Schedule',
    sport: 'Cricket',
    season: 'Custom',
    teams: data.teams.map(team => ({ name: team, shortName: String(team).slice(0, 3).toUpperCase() })),
    fixtures: data.fixtures.map((fixture, index) => ({
      id: fixture.matchNo ? `match_${fixture.matchNo}` : `match_${index + 1}`,
      matchNo: fixture.matchNo || index + 1,
      team1: fixture.team1,
      team2: fixture.team2,
      date: fixture.date || null,
      status: 'scheduled',
      result: null,
      details: {}
    })),
    metadata: {
      source: 'csv',
      loadedAt: new Date().toISOString()
    }
  };
}
