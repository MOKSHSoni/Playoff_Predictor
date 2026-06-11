/**
 * Tournament Builder Module
 * Handles creation and configuration of tournament structures
 */

export class TournamentBuilder {
  constructor() {
    this.tournaments = [];
    this.currentTournament = null;
    this.templates = {
      cricket: {
        name: 'Cricket World Cup',
        format: 'ODI',
        teams: 10,
        groups: 2,
        groupSize: 5,
        stages: ['Group Stage', 'Super 8', 'Semi Finals', 'Final'],
        qualificationRules: {
          groupWinners: 2,
          groupRunnersUp: 2,
          totalQualifiers: 4
        }
      },
      football: {
        name: 'Football World Cup',
        format: 'Group + Knockout',
        teams: 32,
        groups: 8,
        groupSize: 4,
        stages: ['Group Stage', 'Round of 16', 'Quarter Finals', 'Semi Finals', 'Final'],
        qualificationRules: {
          groupQualifiers: 2,
          totalQualifiers: 16
        }
      },
      basketball: {
        name: 'NBA Playoffs',
        format: 'Best of Series',
        teams: 16,
        groups: 0,
        groupSize: 0,
        stages: ['First Round', 'Conference Semis', 'Conference Finals', 'NBA Finals'],
        qualificationRules: {
          seriesFormat: 'best-of-7',
          totalQualifiers: 8
        }
      }
    };
  }

  /**
   * Create a new tournament from template
   */
  createTournament(config = {}, name, season = new Date().getFullYear()) {
    let sport = 'cricket';
    let tournamentName = name;
    let tournamentSeason = season;

    if (typeof config === 'object' && config !== null && !Array.isArray(config)) {
      sport = config.sport || sport;
      tournamentName = config.name || tournamentName;
      tournamentSeason = config.season || tournamentSeason;
    } else {
      sport = config;
    }

    const template = this.templates[sport?.toLowerCase()] || this.templates.cricket;
    sport = template && this.templates[sport?.toLowerCase()] ? sport : 'cricket';
    tournamentName = tournamentName || template.name;

    const tournament = {
      id: this.generateId(),
      name: tournamentName,
      sport,
      season: tournamentSeason,
      format: template.format,
      teams: [],
      groups: [],
      stages: template.stages,
      qualificationRules: template.qualificationRules,
      matches: [],
      created: new Date().toISOString(),
      modified: new Date().toISOString()
    };

    this.tournaments.push(tournament);
    this.currentTournament = tournament;

    return tournament;
  }

  /**
   * Load tournament from configuration
   */
  loadTournament(config) {
    const tournament = {
      id: config.id || this.generateId(),
      name: config.name,
      sport: config.sport,
      season: config.season,
      format: config.format,
      teams: config.teams || [],
      groups: config.groups || [],
      stages: config.stages || [],
      qualificationRules: config.qualificationRules || {},
      matches: config.matches || [],
      created: config.created || new Date().toISOString(),
      modified: new Date().toISOString()
    };

    // Validate tournament structure
    this.validateTournament(tournament);

    this.tournaments.push(tournament);
    this.currentTournament = tournament;

    return tournament;
  }

  /**
   * Add team to tournament
   */
  addTeam(teamData) {
    if (!this.currentTournament) {
      throw new Error('No active tournament');
    }

    const team = {
      id: this.generateId(),
      name: teamData.name,
      shortName: teamData.shortName || teamData.name.substring(0, 3).toUpperCase(),
      group: teamData.group || null,
      seed: teamData.seed || null,
      stats: {
        played: 0,
        won: 0,
        lost: 0,
        drawn: 0,
        points: 0,
        nrr: 0,
        ...teamData.stats
      },
      ...teamData
    };

    // Check for duplicate team names
    if (this.currentTournament.teams.some(t => t.name === team.name)) {
      throw new Error(`Team "${team.name}" already exists in tournament`);
    }

    this.currentTournament.teams.push(team);
    this.updateModified();

    return team;
  }

  /**
   * Remove team from tournament
   */
  removeTeam(teamId) {
    if (!this.currentTournament) {
      throw new Error('No active tournament');
    }

    const index = this.currentTournament.teams.findIndex(t => t.id === teamId);
    if (index === -1) {
      throw new Error('Team not found');
    }

    this.currentTournament.teams.splice(index, 1);
    this.updateModified();
  }

  /**
   * Create groups for tournament
   */
  createGroups() {
    if (!this.currentTournament) {
      throw new Error('No active tournament');
    }

    const { teams, qualificationRules } = this.currentTournament;
    const groups = [];

    if (qualificationRules.groups && qualificationRules.groupSize) {
      const numGroups = qualificationRules.groups;
      const groupSize = qualificationRules.groupSize;

      for (let i = 0; i < numGroups; i++) {
        const groupTeams = teams
          .filter(team => !team.group || team.group === String.fromCharCode(65 + i))
          .slice(0, groupSize);

        groups.push({
          id: String.fromCharCode(65 + i), // A, B, C, etc.
          name: `Group ${String.fromCharCode(65 + i)}`,
          teams: groupTeams,
          matches: []
        });

        // Assign group to teams
        groupTeams.forEach(team => {
          team.group = String.fromCharCode(65 + i);
        });
      }
    }

    this.currentTournament.groups = groups;
    this.updateModified();

    return groups;
  }

  /**
   * Generate match schedule
   */
  generateSchedule() {
    if (!this.currentTournament) {
      throw new Error('No active tournament');
    }

    const matches = [];
    const { teams, groups, format } = this.currentTournament;

    if (groups.length > 0) {
      // Group stage matches
      groups.forEach(group => {
        const groupMatches = this.generateRoundRobin(group.teams, group.id);
        matches.push(...groupMatches);
        group.matches = groupMatches;
      });
    } else {
      // Single elimination or league format
      if (format.includes('League')) {
        matches.push(...this.generateRoundRobin(teams));
      }
    }

    this.currentTournament.matches = matches;
    this.updateModified();

    return matches;
  }

  /**
   * Generate round-robin matches for a group of teams
   */
  generateRoundRobin(teams, groupId = null) {
    const matches = [];
    const numTeams = teams.length;

    for (let i = 0; i < numTeams; i++) {
      for (let j = i + 1; j < numTeams; j++) {
        matches.push({
          id: this.generateId(),
          homeTeam: teams[i],
          awayTeam: teams[j],
          group: groupId,
          stage: 'Group Stage',
          round: 1,
          date: null,
          venue: null,
          status: 'scheduled',
          result: null
        });
      }
    }

    return matches;
  }

  /**
   * Validate tournament structure
   */
  validateTournament(tournament) {
    const errors = [];

    if (!tournament.name) errors.push('Tournament name is required');
    if (!tournament.sport) errors.push('Sport is required');
    if (!tournament.teams || tournament.teams.length === 0) errors.push('At least one team is required');

    if (errors.length > 0) {
      throw new Error(`Tournament validation failed: ${errors.join(', ')}`);
    }

    return true;
  }

  /**
   * Export tournament configuration
   */
  exportTournament(tournament = null) {
    const target = tournament || this.currentTournament;
    if (!target) {
      throw new Error('No tournament to export');
    }

    return {
      ...target,
      exported: new Date().toISOString()
    };
  }

  /**
   * Get tournament summary
   */
  getTournamentSummary(tournament = null) {
    const target = tournament || this.currentTournament;
    if (!target) return null;

    return {
      id: target.id,
      name: target.name,
      sport: target.sport,
      season: target.season,
      format: target.format,
      teamsCount: target.teams.length,
      groupsCount: target.groups.length,
      matchesCount: target.matches.length,
      stages: target.stages,
      created: target.created,
      modified: target.modified
    };
  }

  /**
   * List all tournaments
   */
  listTournaments() {
    return this.tournaments.map(t => this.getTournamentSummary(t));
  }

  /**
   * Set active tournament
   */
  setActiveTournament(tournamentId) {
    const tournament = this.tournaments.find(t => t.id === tournamentId);
    if (!tournament) {
      throw new Error('Tournament not found');
    }

    this.currentTournament = tournament;
    return tournament;
  }

  /**
   * Delete tournament
   */
  deleteTournament(tournamentId) {
    const index = this.tournaments.findIndex(t => t.id === tournamentId);
    if (index === -1) {
      throw new Error('Tournament not found');
    }

    this.tournaments.splice(index, 1);

    if (this.currentTournament?.id === tournamentId) {
      this.currentTournament = this.tournaments[this.tournaments.length - 1] || null;
    }
  }

  /**
   * Generate unique ID
   */
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  /**
   * Update modified timestamp
   */
  updateModified() {
    if (this.currentTournament) {
      this.currentTournament.modified = new Date().toISOString();
    }
  }

  /**
   * Get available templates
   */
  getTemplates() {
    return Object.keys(this.templates).map(key => ({
      sport: key,
      ...this.templates[key]
    }));
  }

  /**
   * Clone tournament
   */
  cloneTournament(tournamentId, newName, newSeason = null) {
    const original = this.tournaments.find(t => t.id === tournamentId);
    if (!original) {
      throw new Error('Tournament not found');
    }

    const cloned = {
      ...original,
      id: this.generateId(),
      name: newName,
      season: newSeason || original.season,
      created: new Date().toISOString(),
      modified: new Date().toISOString()
    };

    this.tournaments.push(cloned);
    return cloned;
  }
}

// Export singleton instance
export const tournamentBuilder = new TournamentBuilder();