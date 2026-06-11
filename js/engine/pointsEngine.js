/**
 * Points Engine Module
 * Handles tournament points calculation and table generation
 */

export class PointsEngine {
  constructor() {
    this.scoringRules = {
      cricket: {
        win: 2,
        loss: 0,
        tie: 1,
        noResult: 1,
        bonus: {
          runRate: 0.01, // Bonus points for run rate
          wickets: 0.5    // Bonus points for wickets taken
        }
      },
      football: {
        win: 3,
        draw: 1,
        loss: 0
      },
      basketball: {
        win: 2,
        loss: 1,
        overtime: 0.5
      }
    };

    this.tiebreakers = [
      'points',
      'nrr',
      'runRate',
      'runsScored',
      'headToHead',
      'wins',
      'alphabetical'
    ];
  }

  /**
   * Calculate points table from match results
   */
  calculatePointsTable(schedule, sport = 'cricket') {
    const rules = this.scoringRules[sport.toLowerCase()] || this.scoringRules.cricket;
    const teams = new Map();

    // Initialize teams
    schedule.teams.forEach(team => {
      teams.set(team.name, {
        name: team.name,
        shortName: team.shortName || team.name,
        group: team.group,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        noResult: 0,
        points: 0,
        nrr: 0,
        runRate: 0,
        runsScored: 0,
        runsConceded: 0,
        wicketsTaken: 0,
        wicketsLost: 0,
        oversFaced: 0,
        oversBowled: 0,
        headToHead: new Map(),
        matches: []
      });
    });

    // Process each match
    schedule.matches.forEach(match => {
      if (match.result && match.status === 'completed') {
        this.processMatchResult(match, teams, rules, sport);
      }
    });

    // Calculate derived statistics
    teams.forEach(team => {
      this.calculateDerivedStats(team, sport);
    });

    // Convert to array and sort
    const table = Array.from(teams.values());
    this.sortPointsTable(table, sport);

    return table;
  }

  /**
   * Process individual match result
   */
  processMatchResult(match, teams, rules, sport) {
    const homeTeam = teams.get(match.homeTeam);
    const awayTeam = teams.get(match.awayTeam);

    if (!homeTeam || !awayTeam) {
      console.warn(`Team not found for match: ${match.homeTeam} vs ${match.awayTeam}`);
      return;
    }

    // Parse match result
    const result = this.parseMatchResult(match.result, sport);

    // Update basic stats
    homeTeam.played++;
    awayTeam.played++;
    homeTeam.matches.push(match);
    awayTeam.matches.push(match);

    // Update result-based stats
    if (result.winner === 'home') {
      homeTeam.won++;
      awayTeam.lost++;
      homeTeam.points += rules.win;
      awayTeam.points += rules.loss || 0;
    } else if (result.winner === 'away') {
      awayTeam.won++;
      homeTeam.lost++;
      awayTeam.points += rules.win;
      homeTeam.points += rules.loss || 0;
    } else if (result.winner === 'tie') {
      homeTeam.tied++;
      awayTeam.tied++;
      homeTeam.points += rules.tie || 1;
      awayTeam.points += rules.tie || 1;
    } else if (result.winner === 'noResult') {
      homeTeam.noResult++;
      awayTeam.noResult++;
      homeTeam.points += rules.noResult || 1;
      awayTeam.points += rules.noResult || 1;
    }

    // Update head-to-head record
    this.updateHeadToHead(homeTeam, awayTeam, result);

    // Update sport-specific stats
    this.updateSportSpecificStats(homeTeam, awayTeam, match, result, sport);
  }

  /**
   * Parse match result string
   */
  parseMatchResult(result, sport) {
    const parsed = {
      winner: null,
      homeScore: null,
      awayScore: null,
      details: {}
    };

    if (!result || typeof result !== 'string') {
      return parsed;
    }

    const cleanResult = result.trim().toLowerCase();

    switch (sport.toLowerCase()) {
      case 'cricket':
        return this.parseCricketResult(cleanResult);
      case 'football':
        return this.parseFootballResult(cleanResult);
      case 'basketball':
        return this.parseBasketballResult(cleanResult);
      default:
        return this.parseGenericResult(cleanResult);
    }
  }

  /**
   * Parse cricket match result
   */
  parseCricketResult(result) {
    const parsed = { winner: null, details: {} };

    if (result.includes('won by')) {
      if (result.includes('innings')) {
        parsed.winner = result.includes('first innings') ? 'home' : 'away';
        parsed.details.margin = 'innings';
      } else if (result.includes('wickets')) {
        const wicketsMatch = result.match(/(\d+)\s*wickets/);
        if (wicketsMatch) {
          parsed.winner = result.includes('home') || result.startsWith('won') ? 'home' : 'away';
          parsed.details.wickets = parseInt(wicketsMatch[1]);
          parsed.details.margin = 'wickets';
        }
      } else if (result.includes('runs')) {
        const runsMatch = result.match(/(\d+)\s*runs/);
        if (runsMatch) {
          parsed.winner = result.includes('home') || result.startsWith('won') ? 'home' : 'away';
          parsed.details.runs = parseInt(runsMatch[1]);
          parsed.details.margin = 'runs';
        }
      }
    } else if (result.includes('tied') || result.includes('tie')) {
      parsed.winner = 'tie';
    } else if (result.includes('abandoned') || result.includes('no result')) {
      parsed.winner = 'noResult';
    }

    return parsed;
  }

  /**
   * Parse football match result
   */
  parseFootballResult(result) {
    const parsed = { winner: null, details: {} };

    // Extract scores (e.g., "2-1" or "2-1 (3-2)" for penalties)
    const scoreMatch = result.match(/(\d+)[-\s](\d+)/);
    if (scoreMatch) {
      const homeScore = parseInt(scoreMatch[1]);
      const awayScore = parseInt(scoreMatch[2]);

      if (homeScore > awayScore) {
        parsed.winner = 'home';
      } else if (awayScore > homeScore) {
        parsed.winner = 'away';
      } else {
        parsed.winner = 'tie';
      }

      parsed.details.homeScore = homeScore;
      parsed.details.awayScore = awayScore;
    }

    return parsed;
  }

  /**
   * Parse basketball match result
   */
  parseBasketballResult(result) {
    const parsed = { winner: null, details: {} };

    const scoreMatch = result.match(/(\d+)[-\s](\d+)/);
    if (scoreMatch) {
      const homeScore = parseInt(scoreMatch[1]);
      const awayScore = parseInt(scoreMatch[2]);

      if (homeScore > awayScore) {
        parsed.winner = 'home';
      } else if (awayScore > homeScore) {
        parsed.winner = 'away';
      } else {
        parsed.winner = 'tie';
      }

      parsed.details.homeScore = homeScore;
      parsed.details.awayScore = awayScore;

      // Check for overtime
      if (result.includes('ot') || result.includes('overtime')) {
        parsed.details.overtime = true;
      }
    }

    return parsed;
  }

  /**
   * Parse generic match result
   */
  parseGenericResult(result) {
    const parsed = { winner: null, details: {} };

    if (result.includes('home') && result.includes('win')) {
      parsed.winner = 'home';
    } else if (result.includes('away') && result.includes('win')) {
      parsed.winner = 'away';
    } else if (result.includes('tie') || result.includes('draw')) {
      parsed.winner = 'tie';
    } else if (result.includes('no result') || result.includes('abandoned')) {
      parsed.winner = 'noResult';
    }

    return parsed;
  }

  /**
   * Update sport-specific statistics
   */
  updateSportSpecificStats(homeTeam, awayTeam, match, result, sport) {
    switch (sport.toLowerCase()) {
      case 'cricket':
        this.updateCricketStats(homeTeam, awayTeam, match, result);
        break;
      case 'football':
        this.updateFootballStats(homeTeam, awayTeam, match, result);
        break;
      case 'basketball':
        this.updateBasketballStats(homeTeam, awayTeam, match, result);
        break;
    }
  }

  /**
   * Update cricket-specific statistics
   */
  updateCricketStats(homeTeam, awayTeam, match, result) {
    // This would need detailed match data from the result string
    // For now, we'll use placeholder logic
    if (match.details) {
      const details = match.details;

      // Update runs scored/conceded
      if (details.homeRuns !== undefined) {
        homeTeam.runsScored += details.homeRuns;
        awayTeam.runsConceded += details.homeRuns;
      }
      if (details.awayRuns !== undefined) {
        awayTeam.runsScored += details.awayRuns;
        homeTeam.runsConceded += details.awayRuns;
      }

      // Update wickets
      if (details.homeWickets !== undefined) {
        homeTeam.wicketsTaken += details.homeWickets;
        awayTeam.wicketsLost += details.homeWickets;
      }
      if (details.awayWickets !== undefined) {
        awayTeam.wicketsTaken += details.awayWickets;
        homeTeam.wicketsLost += details.awayWickets;
      }

      // Update overs
      if (details.homeOvers !== undefined) {
        homeTeam.oversBowled += details.homeOvers;
        awayTeam.oversFaced += details.homeOvers;
      }
      if (details.awayOvers !== undefined) {
        awayTeam.oversBowled += details.awayOvers;
        homeTeam.oversFaced += details.awayOvers;
      }
    }
  }

  /**
   * Update football-specific statistics
   */
  updateFootballStats(homeTeam, awayTeam, match, result) {
    if (result.details.homeScore !== undefined && result.details.awayScore !== undefined) {
      homeTeam.runsScored += result.details.homeScore; // Using runsScored as goals for football
      homeTeam.runsConceded += result.details.awayScore;
      awayTeam.runsScored += result.details.awayScore;
      awayTeam.runsConceded += result.details.homeScore;
    }
  }

  /**
   * Update basketball-specific statistics
   */
  updateBasketballStats(homeTeam, awayTeam, match, result) {
    if (result.details.homeScore !== undefined && result.details.awayScore !== undefined) {
      homeTeam.runsScored += result.details.homeScore; // Using runsScored as points for basketball
      homeTeam.runsConceded += result.details.awayScore;
      awayTeam.runsScored += result.details.awayScore;
      awayTeam.runsConceded += result.details.homeScore;
    }
  }

  /**
   * Update head-to-head record
   */
  updateHeadToHead(team1, team2, result) {
    const key1 = team2.name;
    const key2 = team1.name;

    if (!team1.headToHead.has(key1)) {
      team1.headToHead.set(key1, { played: 0, won: 0, lost: 0, tied: 0 });
    }
    if (!team2.headToHead.has(key2)) {
      team2.headToHead.set(key2, { played: 0, won: 0, lost: 0, tied: 0 });
    }

    const record1 = team1.headToHead.get(key1);
    const record2 = team2.headToHead.get(key2);

    record1.played++;
    record2.played++;

    if (result.winner === 'home') {
      record1.won++;
      record2.lost++;
    } else if (result.winner === 'away') {
      record1.lost++;
      record2.won++;
    } else if (result.winner === 'tie') {
      record1.tied++;
      record2.tied++;
    }
  }

  /**
   * Calculate derived statistics
   */
  calculateDerivedStats(team, sport) {
    switch (sport.toLowerCase()) {
      case 'cricket':
        // Calculate Net Run Rate
        if (team.oversFaced > 0 && team.oversBowled > 0) {
          const runRate = team.runsScored / team.oversFaced;
          const economyRate = team.runsConceded / team.oversBowled;
          team.nrr = runRate - economyRate;
          team.runRate = runRate;
        }
        break;

      case 'football':
        team.nrr = team.runsScored - team.runsConceded; // Goal difference
        break;

      case 'basketball':
        team.nrr = team.runsScored - team.runsConceded; // Point differential
        break;
    }
  }

  /**
   * Sort points table
   */
  sortPointsTable(table, sport) {
    table.sort((a, b) => {
      // Primary sort by points
      if (a.points !== b.points) {
        return b.points - a.points;
      }

      // Secondary sort by NRR/Net Run Rate
      if (Math.abs(a.nrr - b.nrr) > 0.001) {
        return b.nrr - a.nrr;
      }

      // Tertiary sorts based on sport
      switch (sport.toLowerCase()) {
        case 'cricket':
          // Higher run rate
          if (Math.abs(a.runRate - b.runRate) > 0.001) {
            return b.runRate - a.runRate;
          }
          // More runs scored
          if (a.runsScored !== b.runsScored) {
            return b.runsScored - a.runsScored;
          }
          break;

        case 'football':
          // Goal difference
          if (a.nrr !== b.nrr) {
            return b.nrr - a.nrr;
          }
          // Goals scored
          if (a.runsScored !== b.runsScored) {
            return b.runsScored - a.runsScored;
          }
          break;
      }

      // Head-to-head record
      const h2h = this.compareHeadToHead(a, b);
      if (h2h !== 0) {
        return h2h;
      }

      // More wins
      if (a.won !== b.won) {
        return b.won - a.won;
      }

      // Alphabetical by name
      return a.name.localeCompare(b.name);
    });
  }

  /**
   * Compare head-to-head record between two teams
   */
  compareHeadToHead(team1, team2) {
    const record1 = team1.headToHead.get(team2.name);
    const record2 = team2.headToHead.get(team1.name);

    if (!record1 || !record2) {
      return 0;
    }

    // Points from head-to-head matches
    const points1 = (record1.won * 2) + record1.tied;
    const points2 = (record2.won * 2) + record2.tied;

    if (points1 !== points2) {
      return points2 - points1; // Higher points first
    }

    return 0;
  }

  /**
   * Create table snapshot at specific point
   */
  createTableSnapshot(schedule, completedMatches, sport = 'cricket') {
    const snapshotSchedule = {
      ...schedule,
      matches: completedMatches
    };

    return this.calculatePointsTable(snapshotSchedule, sport);
  }

  /**
   * Get team position in table
   */
  getTeamPosition(table, teamName) {
    const index = table.findIndex(team => team.name === teamName);
    return index !== -1 ? index + 1 : null;
  }

  /**
   * Get qualifying teams
   */
  getQualifyingTeams(table, qualificationRules) {
    const qualifiers = [];

    if (qualificationRules.groupQualifiers && table.some(t => t.group)) {
      // Group-based qualification
      const groups = {};
      table.forEach(team => {
        if (!groups[team.group]) {
          groups[team.group] = [];
        }
        groups[team.group].push(team);
      });

      Object.values(groups).forEach(groupTeams => {
        qualifiers.push(...groupTeams.slice(0, qualificationRules.groupQualifiers));
      });
    } else {
      // Overall qualification
      qualifiers.push(...table.slice(0, qualificationRules.totalQualifiers || table.length));
    }

    return qualifiers;
  }

  /**
   * Calculate points needed for qualification
   */
  calculatePointsNeeded(team, table, qualificationRules, remainingMatches) {
    const position = this.getTeamPosition(table, team.name);
    const targetPosition = qualificationRules.totalQualifiers || 4;

    if (position <= targetPosition) {
      return { points: 0, status: 'qualified' };
    }

    const teamsAhead = table.slice(0, targetPosition);
    const lastQualifier = teamsAhead[teamsAhead.length - 1];

    const pointsNeeded = lastQualifier.points - team.points;

    return {
      points: Math.max(0, pointsNeeded),
      status: 'needs_points',
      targetPosition,
      currentPosition: position
    };
  }

  /**
   * Validate points table
   */
  validateTable(table, sport) {
    const errors = [];

    table.forEach((team, index) => {
      if (!team.name) {
        errors.push(`Team at position ${index + 1} has no name`);
      }

      if (typeof team.points !== 'number' || team.points < 0) {
        errors.push(`Team "${team.name}" has invalid points: ${team.points}`);
      }

      if (team.played < 0) {
        errors.push(`Team "${team.name}" has invalid matches played: ${team.played}`);
      }
    });

    if (errors.length > 0) {
      throw new Error(`Table validation failed: ${errors.join(', ')}`);
    }

    return true;
  }

  /**
   * Export table to various formats
   */
  exportTable(table, format = 'json') {
    switch (format.toLowerCase()) {
      case 'json':
        return JSON.stringify(table, null, 2);

      case 'csv':
        if (table.length === 0) return '';

        const headers = Object.keys(table[0]);
        const csvRows = [
          headers.join(','),
          ...table.map(row =>
            headers.map(header => {
              const value = row[header];
              return typeof value === 'string' && value.includes(',') ? `"${value}"` : value;
            }).join(',')
          )
        ];
        return csvRows.join('\n');

      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }
}

// Legacy function exports for backward compatibility
export function createTable(teams) {
  const engine = new PointsEngine();
  // This is a simplified version for backward compatibility
  return teams.map(team => ({
    team,
    played: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    noResults: 0,
    points: 0,
    runsFor: 0,
    oversFaced: 0,
    runsAgainst: 0,
    oversBowled: 0,
    nrr: 0
  }));
}

export function sortTable(table) {
  return [...table].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.nrr !== a.nrr) return b.nrr - a.nrr;
    return a.team.localeCompare(b.team);
  });
}

function parseOvers(overs) {
  if (overs == null || overs === '') return 0;
  if (typeof overs === 'number') return overs;
  const parts = String(overs).trim().split('.');
  const whole = Number(parts[0]) || 0;
  const fraction = Number(parts[1]) || 0;
  return whole + fraction / 6;
}

export function findTeamRow(table, team) {
  if (!team) return null;
  const teamName = String(team).trim();
  return table.find(row => row.team === teamName);
}

export function updateTableFromResults(table, fixtures, config) {
  const updated = table.map(row => ({ ...row }));
  fixtures.forEach(fixture => {
    const team1 = findTeamRow(updated, fixture.team1);
    const team2 = findTeamRow(updated, fixture.team2);
    if (!team1 || !team2) return;

    if (fixture.result === 'tie') {
      team1.ties += 1;
      team2.ties += 1;
      team1.points += config.pointsForTie;
      team2.points += config.pointsForTie;
    } else if (fixture.result === 'noresult') {
      team1.noResults = (team1.noResults || 0) + 1;
      team2.noResults = (team2.noResults || 0) + 1;
      team1.points += config.pointsForNoResult;
      team2.points += config.pointsForNoResult;
    } else if (fixture.winner === fixture.team1) {
      team1.wins += 1;
      team2.losses += 1;
      team1.points += config.pointsForWin;
    } else if (fixture.winner === fixture.team2) {
      team2.wins += 1;
      team1.losses += 1;
      team2.points += config.pointsForWin;
    }

    if (fixture.result === 'tie' || fixture.result === 'noresult' || fixture.winner) {
      team1.played += 1;
      team2.played += 1;
    }

    if (typeof fixture.runsTeam1 === 'number' && typeof fixture.runsTeam2 === 'number') {
      team1.runsFor += fixture.runsTeam1;
      team1.runsAgainst += fixture.runsTeam2;
      team2.runsFor += fixture.runsTeam2;
      team2.runsAgainst += fixture.runsTeam1;
    }

    if (fixture.oversTeam1 != null) {
      // All-out rule: if team1 was all out, count full quota for NRR denominator
      const quota1 = fixture.quotaOvers || 20;
      const o1 = (fixture.allOutTeam1 && parseOvers(fixture.oversTeam1) < quota1)
        ? quota1
        : parseOvers(fixture.oversTeam1);
      team1.oversFaced = (team1.oversFaced || 0) + o1;
      team2.oversBowled = (team2.oversBowled || 0) + o1;
    }
    if (fixture.oversTeam2 != null) {
      const quota2 = fixture.quotaOvers || 20;
      const o2 = (fixture.allOutTeam2 && parseOvers(fixture.oversTeam2) < quota2)
        ? quota2
        : parseOvers(fixture.oversTeam2);
      team2.oversFaced = (team2.oversFaced || 0) + o2;
      team1.oversBowled = (team1.oversBowled || 0) + o2;
    }
  });

  updated.forEach(team => {
    const oversFaced = parseOvers(team.oversFaced);
    const oversBowled = parseOvers(team.oversBowled);
    const runRate = oversFaced > 0 ? team.runsFor / oversFaced : 0;
    const oppRate = oversBowled > 0 ? team.runsAgainst / oversBowled : 0;
    team.nrr = parseFloat((runRate - oppRate).toFixed(3));
    team.runsScored = team.runsFor;
    team.oversFaced = parseFloat(oversFaced.toFixed(1));
    team.oversBowled = parseFloat(oversBowled.toFixed(1));
  });

  return sortTable(updated);
}

export function addWin(teamRow, config = { pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1 }) {
  teamRow.wins = (teamRow.wins || 0) + 1;
  teamRow.played = (teamRow.played || 0) + 1;
  teamRow.points = (teamRow.points || 0) + config.pointsForWin;
  return teamRow;
}

export function addLoss(teamRow) {
  teamRow.losses = (teamRow.losses || 0) + 1;
  teamRow.played = (teamRow.played || 0) + 1;
  teamRow.points = teamRow.points || 0;
  return teamRow;
}

// Export singleton instance
export const pointsEngine = new PointsEngine();

// Standalone function exports for convenience
export function calculatePointsTable(schedule, sport = 'cricket') {
  return pointsEngine.calculatePointsTable(schedule, sport);
}
