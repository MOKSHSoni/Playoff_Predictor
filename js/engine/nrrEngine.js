/**
 * NRR (Net Run Rate) Engine Module
 * Handles net run rate calculations for cricket tournaments
 */

export class NRREngine {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Calculate Net Run Rate for a team
   */
  calculateNRR(team, matches) {
    if (!team || !matches) {
      return 0;
    }

    const cacheKey = `${team.name}_${matches.length}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    let totalRunsScored = 0;
    let totalOversFaced = 0;
    let totalRunsConceded = 0;
    let totalOversBowled = 0;

    matches.forEach(match => {
      if (match.status === 'completed' && match.result) {
        const teamStats = this.extractTeamStatsFromMatch(match, team.name);
        if (teamStats) {
          totalRunsScored  += teamStats.runsScored;
          // FIX: Use convertOvers() so "18.4" → 18.667, not 18.4
          totalOversFaced  += this.convertOvers(teamStats.oversFaced);
          totalRunsConceded += teamStats.runsConceded;
          totalOversBowled += this.convertOvers(teamStats.oversBowled);
        }
      }
    });

    // Calculate run rates
    const runRate = totalOversFaced > 0 ? totalRunsScored / totalOversFaced : 0;
    const economyRate = totalOversBowled > 0 ? totalRunsConceded / totalOversBowled : 0;

    const nrr = runRate - economyRate;

    this.cache.set(cacheKey, nrr);
    return nrr;
  }

  /**
   * Normalize overs for NRR: if team was all out, count the full quota (20 for T20).
   * IPL rule: dismissed for 120 in 17.2 → 17.2 overs for batting NRR but
   * the BOWLING side gets credit for full 20 overs in their bowling column.
   * Simpler: if batting side was all out, use quota overs for NRR denominator.
   */
  normalizeOvers(overs, allOut, quota = 20) {
    if (allOut) return quota;
    return this.convertOvers(overs);
  }

  /**
   * Extract team statistics from match data
   */
  extractTeamStatsFromMatch(match, teamName) {
    if (!match.details) {
      return null;
    }

    const isHome    = match.homeTeam === teamName;
    const details   = match.details;
    const quota     = details.overs || 20; // match quota (T20=20, ODI=50)

    // allOut flags: true if the batting team lost all wickets
    const homeAllOut = details.homeAllOut || false;
    const awayAllOut = details.awayAllOut || false;

    return {
      runsScored:    isHome ? (details.homeRuns  || 0) : (details.awayRuns  || 0),
      runsConceded:  isHome ? (details.awayRuns  || 0) : (details.homeRuns  || 0),
      // FIX: if batting side was all out, use full quota for NRR denominator
      oversFaced:    this.normalizeOvers(
        isHome ? (details.homeOvers || 0) : (details.awayOvers || 0),
        isHome ? homeAllOut : awayAllOut,
        quota
      ),
      // The bowling side always gets full quota for their bowling column
      oversBowled:   this.normalizeOvers(
        isHome ? (details.awayOvers || 0) : (details.homeOvers || 0),
        isHome ? awayAllOut : homeAllOut,
        quota
      ),
    };
  }

  /**
   * Convert overs string/number to true decimal.
   * Ball notation: 18.4 means 18 overs 4 balls = 18 + 4/6 = 18.6667
   * Works for both strings ("18.4") and numbers (18.4).
   */
  convertOvers(oversString) {
    if (oversString == null || oversString === '') return 0;
    // Always stringify so we handle both 18.4 (number) and "18.4" (string)
    const str   = String(oversString).trim().replace(/[^\d.]/g, '');
    const parts = str.split('.');
    const whole = parseInt(parts[0]) || 0;
    const balls = parseInt(parts[1]) || 0;
    // Guard: balls should be 0-5. If already a true decimal (e.g. 18.667),
    // balls will be > 5. Treat those as already-converted decimals.
    if (balls > 5) {
      // Already a true decimal fraction — parse as-is
      return parseFloat(str) || 0;
    }
    return whole + balls / 6;
  }

  /**
   * Format overs decimal to string
   */
  formatOvers(decimalOvers) {
    if (typeof decimalOvers !== 'number' || decimalOvers < 0) {
      return '0.0';
    }

    const overs = Math.floor(decimalOvers);
    const balls = Math.round((decimalOvers - overs) * 6);

    if (balls === 0) {
      return `${overs}.0`;
    } else if (balls === 6) {
      return `${overs + 1}.0`;
    } else {
      return `${overs}.${balls}`;
    }
  }

  /**
   * Calculate NRR for entire tournament
   */
  calculateTournamentNRR(schedule) {
    const nrrTable = {};

    schedule.teams.forEach(team => {
      const teamMatches = schedule.matches.filter(match =>
        match.homeTeam === team.name || match.awayTeam === team.name
      );

      nrrTable[team.name] = this.calculateNRR(team, teamMatches);
    });

    return nrrTable;
  }

  /**
   * Update team NRR (legacy function for backward compatibility)
   */
  updateNRR(team) {
    if (!team.matches) {
      team.nrr = 0;
      return;
    }

    team.nrr = this.calculateNRR(team, team.matches);
  }

  /**
   * Calculate NRR change after a match
   */
  calculateNRRChange(team, newMatch) {
    if (!newMatch || newMatch.status !== 'completed') {
      return 0;
    }

    const oldNRR = team.nrr || 0;
    const matchesWithNew = [...(team.matches || []), newMatch];
    const newNRR = this.calculateNRR(team, matchesWithNew);

    return newNRR - oldNRR;
  }

  /**
   * Get NRR ranking
   */
  getNRRRanking(teams) {
    return [...teams].sort((a, b) => {
      const aNrr = a.nrr || 0;
      const bNrr = b.nrr || 0;
      return bNrr - aNrr; // Higher NRR first
    });
  }

  /**
   * Calculate required NRR for qualification
   */
  calculateRequiredNRR(team, remainingMatches, targetPosition, currentTable) {
    // This is a simplified calculation
    // In reality, this would involve complex probability calculations

    const currentNRR = team.nrr || 0;
    const teamsAhead = currentTable.slice(0, targetPosition - 1);
    const teamsBehind = currentTable.slice(targetPosition);

    if (teamsAhead.length === 0) {
      return currentNRR; // Already in position
    }

    const averageNRR = teamsAhead.reduce((sum, t) => sum + (t.nrr || 0), 0) / teamsAhead.length;
    const minNRRNeeded = averageNRR + 0.001; // Slightly better than average

    return Math.max(currentNRR, minNRRNeeded);
  }

  /**
   * Simulate NRR impact of different match outcomes
   */
  simulateNRRScenarios(team, opponent, matchOvers = 50) {
    const scenarios = [
      { description: 'Win by 50 runs', runsScored: 250, oversFaced: matchOvers, runsConceded: 200, oversBowled: matchOvers },
      { description: 'Win by 5 wickets', runsScored: 180, oversFaced: 45, runsConceded: 175, oversBowled: 49.5 },
      { description: 'Lose by 30 runs', runsScored: 180, oversFaced: matchOvers, runsConceded: 210, oversBowled: matchOvers },
      { description: 'Lose by 3 wickets', runsScored: 175, oversFaced: 49.2, runsConceded: 180, oversBowled: 45 },
      { description: 'Tie', runsScored: 200, oversFaced: matchOvers, runsConceded: 200, oversBowled: matchOvers }
    ];

    const currentNRR = team.nrr || 0;
    const currentMatches = team.matches || [];

    return scenarios.map(scenario => {
      const simulatedMatch = {
        status: 'completed',
        details: {
          homeRuns: team.name === 'home' ? scenario.runsScored : scenario.runsConceded,
          homeOvers: team.name === 'home' ? scenario.oversFaced : scenario.oversBowled,
          awayRuns: team.name === 'home' ? scenario.runsConceded : scenario.runsScored,
          awayOvers: team.name === 'home' ? scenario.oversBowled : scenario.oversFaced
        }
      };

      const newNRR = this.calculateNRR(team, [...currentMatches, simulatedMatch]);
      const change = newNRR - currentNRR;

      return {
        scenario: scenario.description,
        newNRR: newNRR,
        change: change,
        impact: change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral'
      };
    });
  }

  /**
   * Calculate NRR for group stage
   */
  calculateGroupNRR(schedule, group) {
    const groupTeams = schedule.teams.filter(team => team.group === group);
    const groupMatches = schedule.matches.filter(match =>
      groupTeams.some(team => team.name === match.homeTeam) &&
      groupTeams.some(team => team.name === match.awayTeam)
    );

    const nrrTable = {};

    groupTeams.forEach(team => {
      const teamGroupMatches = groupMatches.filter(match =>
        match.homeTeam === team.name || match.awayTeam === team.name
      );

      nrrTable[team.name] = this.calculateNRR(team, teamGroupMatches);
    });

    return nrrTable;
  }

  /**
   * Validate NRR calculation
   */
  validateNRR(team, expectedNRR, tolerance = 0.001) {
    const calculatedNRR = this.calculateNRR(team, team.matches || []);
    const difference = Math.abs(calculatedNRR - expectedNRR);

    return {
      isValid: difference <= tolerance,
      calculated: calculatedNRR,
      expected: expectedNRR,
      difference: difference
    };
  }

  /**
   * Clear cache
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * Get cache stats
   */
  getCacheStats() {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys())
    };
  }

  /**
   * Export NRR data
   */
  exportNRRData(teams, format = 'json') {
    const data = teams.map(team => ({
      team: team.name,
      nrr: team.nrr || 0,
      matches: team.matches?.length || 0,
      runsScored: team.runsScored || 0,
      oversFaced: team.oversFaced || 0,
      runsConceded: team.runsConceded || 0,
      oversBowled: team.oversBowled || 0
    }));

    switch (format.toLowerCase()) {
      case 'json':
        return JSON.stringify(data, null, 2);

      case 'csv':
        const headers = ['Team', 'NRR', 'Matches', 'Runs Scored', 'Overs Faced', 'Runs Conceded', 'Overs Bowled'];
        const rows = data.map(team => [
          team.team,
          team.nrr.toFixed(3),
          team.matches,
          team.runsScored,
          this.formatOvers(team.oversFaced),
          team.runsConceded,
          this.formatOvers(team.oversBowled)
        ]);

        return [headers, ...rows].map(row => row.join(',')).join('\n');

      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }
}

// Legacy functions for backward compatibility
export function convertOvers(oversString) {
  const engine = new NRREngine();
  return engine.convertOvers(oversString);
}

export function calculateNRR(team, matches) {
  const engine = new NRREngine();
  return engine.calculateNRR(team, matches);
}

export function updateNRR(team) {
  const engine = new NRREngine();
  engine.updateNRR(team);
}

// Export singleton instance
export const nrrEngine = new NRREngine();
