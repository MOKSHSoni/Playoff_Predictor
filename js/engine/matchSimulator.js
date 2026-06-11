/**
 * Match Simulator Module
 * Handles match simulation and probability calculations
 */

import { pointsEngine } from './pointsEngine.js';

export class MatchSimulator {
  constructor() {
    this.simulationHistory = [];
    this.probabilityCache = new Map();
    this.randomSeed = Date.now();
  }

  /**
   * Simulate a single match
   */
  simulateMatch(team1, team2, options = {}) {
    const {
      sport = 'cricket',
      format = 'odi',
      venue = null,
      weather = null,
      homeAdvantage = 0,
      simulations = 1000
    } = options;

    const results = [];
    const probabilities = this.calculateMatchProbabilities(team1, team2, {
      sport,
      format,
      venue,
      weather,
      homeAdvantage
    });

    // Run multiple simulations
    for (let i = 0; i < simulations; i++) {
      const result = this.runSingleSimulation(team1, team2, probabilities, sport);
      results.push(result);
    }

    // Analyze results
    const analysis = this.analyzeSimulationResults(results, team1, team2);

    const simulation = {
      id: this.generateId(),
      timestamp: new Date(),
      teams: { team1, team2 },
      options,
      probabilities,
      results,
      analysis,
      simulations
    };

    this.simulationHistory.push(simulation);
    return simulation;
  }

  /**
   * Calculate match probabilities
   */
  calculateMatchProbabilities(team1, team2, options) {
    const { sport, format, venue, weather, homeAdvantage } = options;

    let baseProb = 0.5; // Default 50/50

    // Adjust based on team ratings (points, NRR, etc.)
    const rating1 = this.calculateTeamRating(team1, sport);
    const rating2 = this.calculateTeamRating(team2, sport);

    if (rating1 + rating2 > 0) {
      baseProb = rating1 / (rating1 + rating2);
    }

    // Apply home advantage
    if (homeAdvantage > 0) {
      baseProb += homeAdvantage * (1 - baseProb);
    }

    // Venue and weather adjustments
    let venueMultiplier = 1;
    if (venue && team1.homeGround === venue) {
      venueMultiplier = 1.1; // 10% boost for home ground
    } else if (venue && team2.homeGround === venue) {
      venueMultiplier = 0.9; // 10% penalty for away team
    }

    if (weather) {
      venueMultiplier *= this.getWeatherMultiplier(weather, sport);
    }

    baseProb *= venueMultiplier;
    baseProb = Math.max(0.1, Math.min(0.9, baseProb)); // Clamp between 10% and 90%

    return {
      team1Win: baseProb,
      team2Win: 1 - baseProb,
      tie: this.calculateTieProbability(sport, format),
      noResult: this.calculateNoResultProbability(weather, sport)
    };
  }

  /**
   * Calculate team rating
   */
  calculateTeamRating(team, sport) {
    let rating = 0;

    // Points-based rating
    rating += team.points || 0;

    // NRR/Goal difference rating
    if (team.nrr !== undefined) {
      rating += team.nrr * 10; // Scale NRR
    }

    // Recent form rating
    if (team.matches && team.matches.length > 0) {
      const recentMatches = team.matches.slice(-5);
      const recentWins = recentMatches.filter(match =>
        this.getMatchResultForTeam(match, team.name) === 'win'
      ).length;
      rating += recentWins * 2; // 2 points per recent win
    }

    // Sport-specific adjustments
    switch (sport.toLowerCase()) {
      case 'cricket':
        rating += (team.runsScored || 0) * 0.01;
        rating += (team.wicketsTaken || 0) * 0.5;
        break;
      case 'football':
        rating += (team.runsScored || 0) * 0.1; // Goals scored
        break;
      case 'basketball':
        rating += (team.runsScored || 0) * 0.05; // Points scored
        break;
    }

    return Math.max(0, rating);
  }

  /**
   * Get weather multiplier
   */
  getWeatherMultiplier(weather, sport) {
    const weatherEffects = {
      cricket: {
        sunny: 1.0,
        cloudy: 0.95,
        rainy: 0.7,
        windy: 0.9,
        overcast: 0.85
      },
      football: {
        sunny: 1.0,
        cloudy: 0.95,
        rainy: 0.8,
        windy: 0.9,
        snowy: 0.6
      },
      basketball: {
        sunny: 1.0,
        cloudy: 0.95,
        rainy: 0.85,
        windy: 0.9,
        indoor: 1.0
      }
    };

    return weatherEffects[sport]?.[weather.toLowerCase()] || 1.0;
  }

  /**
   * Calculate tie probability
   */
  calculateTieProbability(sport, format) {
    const tieProbabilities = {
      cricket: {
        test: 0.02,
        odi: 0.05,
        t20: 0.08
      },
      football: 0.15,
      basketball: 0.05
    };

    if (typeof tieProbabilities[sport] === 'object') {
      return tieProbabilities[sport][format] || 0.05;
    }

    return tieProbabilities[sport] || 0.05;
  }

  /**
   * Calculate no result probability
   */
  calculateNoResultProbability(weather, sport) {
    let baseProb = 0.02; // 2% base chance

    if (weather === 'rainy' && sport === 'cricket') {
      baseProb = 0.15; // 15% chance of rain-affected match in cricket
    } else if (weather === 'snowy' && sport === 'football') {
      baseProb = 0.10; // 10% chance of snow-affected match
    }

    return baseProb;
  }

  /**
   * Run single simulation
   */
  runSingleSimulation(team1, team2, probabilities, sport) {
    const rand = this.random();

    let cumulativeProb = 0;

    // Check for no result first
    cumulativeProb += probabilities.noResult;
    if (rand < cumulativeProb) {
      return {
        result: 'noResult',
        winner: null,
        margin: 'abandoned',
        score: null
      };
    }

    // Check for tie
    cumulativeProb += probabilities.tie;
    if (rand < cumulativeProb) {
      return {
        result: 'tie',
        winner: null,
        margin: 'tie',
        score: this.generateTieScore(sport)
      };
    }

    // Determine winner
    const winner = rand < probabilities.team1Win + probabilities.noResult + probabilities.tie
      ? team1.name
      : team2.name;

    const margin = this.generateMargin(winner === team1.name ? team1 : team2,
                                      winner === team1.name ? team2 : team1,
                                      sport);

    return {
      result: 'win',
      winner,
      margin,
      score: this.generateScore(winner === team1.name ? team1 : team2,
                               winner === team1.name ? team2 : team1,
                               sport, margin)
    };
  }

  /**
   * Generate margin of victory
   */
  generateMargin(winner, loser, sport) {
    switch (sport.toLowerCase()) {
      case 'cricket':
        return this.generateCricketMargin(winner, loser);
      case 'football':
        return this.generateFootballMargin(winner, loser);
      case 'basketball':
        return this.generateBasketballMargin(winner, loser);
      default:
        return '1-0';
    }
  }

  /**
   * Generate cricket margin
   */
  generateCricketMargin(winner, loser) {
    const rand = this.random();

    if (rand < 0.3) {
      // Win by wickets
      const wickets = Math.floor(this.random() * 7) + 1; // 1-7 wickets
      return `${wickets} wickets`;
    } else if (rand < 0.6) {
      // Win by runs
      const runs = Math.floor(this.random() * 100) + 1; // 1-100 runs
      return `${runs} runs`;
    } else {
      // Win by innings
      return 'innings';
    }
  }

  /**
   * Generate football margin
   */
  generateFootballMargin(winner, loser) {
    const goals = Math.floor(this.random() * 4) + 1; // 1-4 goals
    return `${goals}-0`;
  }

  /**
   * Generate basketball margin
   */
  generateBasketballMargin(winner, loser) {
    const points = Math.floor(this.random() * 30) + 1; // 1-30 points
    return `${points} points`;
  }

  /**
   * Generate score
   */
  generateScore(winner, loser, sport, margin) {
    switch (sport.toLowerCase()) {
      case 'cricket':
        return this.generateCricketScore(winner, loser, margin);
      case 'football':
        return this.generateFootballScore(margin);
      case 'basketball':
        return this.generateBasketballScore(margin);
      default:
        return '1-0';
    }
  }

  /**
   * Generate cricket score
   */
  generateCricketScore(winner, loser, margin) {
    if (margin.includes('wickets')) {
      const target  = Math.floor(this.random() * 200) + 100; // 100-300 target
      const wickets = parseInt(margin);
      return `${target}/${wickets}`;
    } else if (margin.includes('runs')) {
      const runs    = parseInt(margin);
      const wickets = Math.floor(this.random() * 10); // FIX: define wickets in this branch
      const overs   = Math.floor(this.random() * 10) + 40; // 40-50 overs
      return `${runs}/${wickets} in ${overs} overs`;
    } else {
      return 'won by innings';
    }
  }

  /**
   * Generate football score
   */
  generateFootballScore(margin) {
    const goals = parseInt(margin);
    return `${goals}-0`;
  }

  /**
   * Generate basketball score
   */
  generateBasketballScore(margin) {
    const points = parseInt(margin);
    const winnerScore = Math.floor(this.random() * 20) + 80 + points; // 80-100 + margin
    const loserScore = winnerScore - points;
    return `${winnerScore}-${loserScore}`;
  }

  /**
   * Generate tie score
   */
  generateTieScore(sport) {
    switch (sport.toLowerCase()) {
      case 'cricket':
        const runs = Math.floor(this.random() * 100) + 100; // 100-200
        return `${runs} all out`;
      case 'football':
        const goals = Math.floor(this.random() * 3) + 1; // 1-3
        return `${goals}-${goals}`;
      case 'basketball':
        const points = Math.floor(this.random() * 20) + 80; // 80-100
        return `${points}-${points}`;
      default:
        return '1-1';
    }
  }

  /**
   * Analyze simulation results
   */
  analyzeSimulationResults(results, team1, team2) {
    const totalSimulations = results.length;

    const stats = {
      team1Wins: 0,
      team2Wins: 0,
      ties: 0,
      noResults: 0,
      team1WinPercentage: 0,
      team2WinPercentage: 0,
      tiePercentage: 0,
      noResultPercentage: 0,
      averageMargin: {},
      confidence: 0
    };

    results.forEach(result => {
      switch (result.result) {
        case 'win':
          if (result.winner === team1.name) {
            stats.team1Wins++;
          } else {
            stats.team2Wins++;
          }
          break;
        case 'tie':
          stats.ties++;
          break;
        case 'noResult':
          stats.noResults++;
          break;
      }
    });

    stats.team1WinPercentage = (stats.team1Wins / totalSimulations) * 100;
    stats.team2WinPercentage = (stats.team2Wins / totalSimulations) * 100;
    stats.tiePercentage = (stats.ties / totalSimulations) * 100;
    stats.noResultPercentage = (stats.noResults / totalSimulations) * 100;

    // Calculate confidence interval
    const p = stats.team1WinPercentage / 100;
    const n = totalSimulations;
    const standardError = Math.sqrt(p * (1 - p) / n);
    stats.confidence = {
      percentage: p * 100,
      margin: standardError * 1.96 * 100, // 95% confidence interval
      range: [
        Math.max(0, (p - 1.96 * standardError) * 100),
        Math.min(100, (p + 1.96 * standardError) * 100)
      ]
    };

    return stats;
  }

  /**
   * Simulate tournament
   */
  simulateTournament(schedule, options = {}) {
    const { simulations = 100, completedMatches = [] } = options;

    const results = [];

    for (let i = 0; i < simulations; i++) {
      const tournamentResult = this.simulateTournamentOnce(schedule, completedMatches);
      results.push(tournamentResult);
    }

    return this.analyzeTournamentResults(results);
  }

  /**
   * Simulate one complete tournament
   */
  simulateTournamentOnce(schedule, completedMatches) {
    const remainingMatches = schedule.matches.filter(match =>
      !completedMatches.some(completed => completed.id === match.id)
    );

    const simulatedResults = remainingMatches.map(match => {
      const team1 = schedule.teams.find(t => t.name === match.homeTeam);
      const team2 = schedule.teams.find(t => t.name === match.awayTeam);

      return {
        ...match,
        result: this.simulateMatch(team1, team2, { simulations: 1 }).results[0]
      };
    });

    const allMatches = [...completedMatches, ...simulatedResults];

    // Calculate final table
    const finalTable = pointsEngine.calculatePointsTable({
      ...schedule,
      matches: allMatches
    });

    return {
      finalTable,
      winner: finalTable[0].name,
      simulatedMatches: simulatedResults
    };
  }

  /**
   * Analyze tournament simulation results
   */
  analyzeTournamentResults(results) {
    const totalSimulations = results.length;
    const winners = {};

    results.forEach(result => {
      winners[result.winner] = (winners[result.winner] || 0) + 1;
    });

    const winnerProbabilities = Object.entries(winners).map(([team, wins]) => ({
      team,
      wins,
      probability: (wins / totalSimulations) * 100
    })).sort((a, b) => b.probability - a.probability);

    return {
      winnerProbabilities,
      totalSimulations,
      mostLikelyWinner: winnerProbabilities[0]
    };
  }

  /**
   * Get match result for team (helper)
   */
  getMatchResultForTeam(match, teamName) {
    if (!match.result || match.status !== 'completed') {
      return 'pending';
    }

    if (match.result.toLowerCase().includes('tie') || match.result.toLowerCase().includes('draw')) {
      return 'tie';
    }

    if (match.result.toLowerCase().includes('no result') || match.result.toLowerCase().includes('abandoned')) {
      return 'noresult';
    }

    // Simple win/loss detection
    const winner = match.result.toLowerCase().includes(teamName.toLowerCase()) ? 'win' : 'loss';
    return winner;
  }

  /**
   * Simple random number generator with seed
   */
  random() {
    this.randomSeed = (this.randomSeed * 9301 + 49297) % 233280;
    return this.randomSeed / 233280;
  }

  /**
   * Generate unique ID
   */
  generateId() {
    return 'sim_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Clear simulation history
   */
  clearHistory() {
    this.simulationHistory = [];
    this.probabilityCache.clear();
  }

  /**
   * Get simulation history
   */
  getHistory(limit = 10) {
    return this.simulationHistory.slice(-limit);
  }

  /**
   * Export simulation results
   */
  exportSimulation(simulationId, format = 'json') {
    const simulation = this.simulationHistory.find(s => s.id === simulationId);
    if (!simulation) {
      throw new Error(`Simulation ${simulationId} not found`);
    }

    switch (format) {
      case 'json':
        return JSON.stringify(simulation, null, 2);
      case 'csv':
        return this.convertSimulationToCSV(simulation);
      default:
        throw new Error(`Unsupported format: ${format}`);
    }
  }

  /**
   * Convert simulation to CSV
   */
  convertSimulationToCSV(simulation) {
    const headers = ['Simulation', 'Result', 'Winner', 'Margin', 'Score'];
    const rows = simulation.results.map((result, index) => [
      index + 1,
      result.result,
      result.winner || 'N/A',
      result.margin || 'N/A',
      result.score || 'N/A'
    ]);

    return [headers, ...rows].map(row => row.join(',')).join('\n');
  }
}

// Export singleton instance
export const matchSimulator = new MatchSimulator();

// Export factory function
export function createMatchSimulator() {
  return new MatchSimulator();
}