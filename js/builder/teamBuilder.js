/**
 * Team Builder Module
 * Handles team creation, configuration, and management
 */

export class TeamBuilder {
  constructor() {
    this.teams = [];
    this.templates = {
      cricket: {
        stats: {
          played: 0,
          won: 0,
          lost: 0,
          tied: 0,
          noResult: 0,
          points: 0,
          nrr: 0,
          runsScored: 0,
          runsConceded: 0,
          oversFaced: 0,
          oversBowled: 0
        },
        players: [],
        captain: null,
        coach: null
      },
      football: {
        stats: {
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDifference: 0,
          points: 0
        },
        players: [],
        manager: null,
        formation: '4-3-3'
      },
      basketball: {
        stats: {
          played: 0,
          won: 0,
          lost: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          pointDifferential: 0,
          winPercentage: 0
        },
        players: [],
        coach: null,
        starters: []
      }
    };
  }

  /**
   * Create a new team
   */
  createTeam(teamData, sport = 'cricket') {
    const template = this.templates[sport.toLowerCase()] || this.templates.cricket;

    const team = {
      id: this.generateId(),
      name: teamData.name,
      shortName: teamData.shortName || this.generateShortName(teamData.name),
      fullName: teamData.fullName || teamData.name,
      sport: sport,
      country: teamData.country || null,
      city: teamData.city || null,
      founded: teamData.founded || null,
      colors: {
        primary: teamData.primaryColor || '#1a5f7a',
        secondary: teamData.secondaryColor || '#ffffff',
        ...teamData.colors
      },
      logo: teamData.logo || null,
      group: teamData.group || null,
      seed: teamData.seed || null,
      stats: { ...template.stats, ...teamData.stats },
      players: teamData.players || [],
      staff: {
        captain: teamData.captain || null,
        coach: teamData.coach || null,
        manager: teamData.manager || null,
        ...teamData.staff
      },
      homeGround: teamData.homeGround || null,
      achievements: teamData.achievements || [],
      created: new Date().toISOString(),
      modified: new Date().toISOString()
    };

    // Validate team data
    this.validateTeam(team);

    this.teams.push(team);
    return team;
  }

  /**
   * Load team from configuration
   */
  loadTeam(config) {
    const team = {
      ...config,
      id: config.id || this.generateId(),
      modified: new Date().toISOString()
    };

    this.validateTeam(team);
    this.teams.push(team);
    return team;
  }

  /**
   * Update team information
   */
  updateTeam(teamId, updates) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    // Merge updates
    Object.assign(team, updates, {
      modified: new Date().toISOString()
    });

    // Re-validate
    this.validateTeam(team);

    return team;
  }

  /**
   * Add player to team
   */
  addPlayer(teamId, playerData) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    const player = {
      id: this.generateId(),
      name: playerData.name,
      role: playerData.role || 'player',
      position: playerData.position || null,
      jerseyNumber: playerData.jerseyNumber || null,
      nationality: playerData.nationality || team.country,
      age: playerData.age || null,
      stats: playerData.stats || {},
      isCaptain: playerData.isCaptain || false,
      isViceCaptain: playerData.isViceCaptain || false,
      ...playerData
    };

    // Check for duplicate jersey numbers
    if (player.jerseyNumber && team.players.some(p => p.jerseyNumber === player.jerseyNumber)) {
      throw new Error(`Jersey number ${player.jerseyNumber} already exists in team`);
    }

    team.players.push(player);
    team.modified = new Date().toISOString();

    // Update captain if needed
    if (player.isCaptain) {
      this.setCaptain(teamId, player.id);
    }

    return player;
  }

  /**
   * Remove player from team
   */
  removePlayer(teamId, playerId) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    const playerIndex = team.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1) {
      throw new Error('Player not found in team');
    }

    const player = team.players[playerIndex];

    // Remove player
    team.players.splice(playerIndex, 1);

    // Update captain if necessary
    if (player.isCaptain && team.staff.captain === player.id) {
      team.staff.captain = null;
    }

    team.modified = new Date().toISOString();
    return player;
  }

  /**
   * Set team captain
   */
  setCaptain(teamId, playerId) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    const player = team.players.find(p => p.id === playerId);
    if (!player) {
      throw new Error('Player not found in team');
    }

    // Remove existing captain status
    team.players.forEach(p => {
      p.isCaptain = false;
    });

    // Set new captain
    player.isCaptain = true;
    team.staff.captain = player.id;
    team.modified = new Date().toISOString();

    return player;
  }

  /**
   * Update team statistics
   */
  updateStats(teamId, newStats) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    // Merge stats
    team.stats = { ...team.stats, ...newStats };

    // Calculate derived stats
    this.calculateDerivedStats(team);

    team.modified = new Date().toISOString();
    return team.stats;
  }

  /**
   * Calculate derived statistics
   */
  calculateDerivedStats(team) {
    const { sport, stats } = team;

    switch (sport.toLowerCase()) {
      case 'cricket':
        // Calculate win percentage
        if (stats.played > 0) {
          stats.winPercentage = (stats.won / stats.played) * 100;
        }
        // Calculate NRR if overs data is available
        if (stats.oversFaced > 0 && stats.oversBowled > 0) {
          const runRate = stats.runsScored / stats.oversFaced;
          const economyRate = stats.runsConceded / stats.oversBowled;
          stats.nrr = runRate - economyRate;
        }
        break;

      case 'football':
        stats.goalDifference = stats.goalsFor - stats.goalsAgainst;
        stats.points = (stats.won * 3) + stats.drawn;
        if (stats.played > 0) {
          stats.winPercentage = (stats.won / stats.played) * 100;
        }
        break;

      case 'basketball':
        stats.pointDifferential = stats.pointsFor - stats.pointsAgainst;
        if (stats.played > 0) {
          stats.winPercentage = (stats.won / stats.played) * 100;
        }
        break;
    }
  }

  /**
   * Get team by ID
   */
  getTeam(teamId) {
    return this.teams.find(t => t.id === teamId) || null;
  }

  /**
   * Get teams by criteria
   */
  getTeams(criteria = {}) {
    let filtered = [...this.teams];

    if (criteria.sport) {
      filtered = filtered.filter(t => t.sport === criteria.sport);
    }

    if (criteria.country) {
      filtered = filtered.filter(t => t.country === criteria.country);
    }

    if (criteria.group) {
      filtered = filtered.filter(t => t.group === criteria.group);
    }

    if (criteria.search) {
      const search = criteria.search.toLowerCase();
      filtered = filtered.filter(t =>
        t.name.toLowerCase().includes(search) ||
        t.shortName.toLowerCase().includes(search) ||
        t.fullName.toLowerCase().includes(search)
      );
    }

    return filtered;
  }

  /**
   * Get team summary
   */
  getTeamSummary(teamId) {
    const team = this.getTeam(teamId);
    if (!team) return null;

    return {
      id: team.id,
      name: team.name,
      shortName: team.shortName,
      sport: team.sport,
      country: team.country,
      group: team.group,
      seed: team.seed,
      playersCount: team.players.length,
      stats: team.stats,
      captain: team.players.find(p => p.isCaptain)?.name || null,
      created: team.created,
      modified: team.modified
    };
  }

  /**
   * Export team configuration
   */
  exportTeam(teamId) {
    const team = this.getTeam(teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    return {
      ...team,
      exported: new Date().toISOString()
    };
  }

  /**
   * Import teams from array
   */
  importTeams(teamsData) {
    const imported = [];

    teamsData.forEach(teamData => {
      try {
        const team = this.createTeam(teamData, teamData.sport);
        imported.push(team);
      } catch (error) {
        console.warn(`Failed to import team "${teamData.name}":`, error.message);
      }
    });

    return imported;
  }

  /**
   * Clone team
   */
  cloneTeam(teamId, newName) {
    const original = this.getTeam(teamId);
    if (!original) {
      throw new Error('Team not found');
    }

    const cloned = {
      ...original,
      id: this.generateId(),
      name: newName,
      shortName: this.generateShortName(newName),
      players: original.players.map(p => ({ ...p, id: this.generateId() })),
      created: new Date().toISOString(),
      modified: new Date().toISOString()
    };

    this.teams.push(cloned);
    return cloned;
  }

  /**
   * Delete team
   */
  deleteTeam(teamId) {
    const index = this.teams.findIndex(t => t.id === teamId);
    if (index === -1) {
      throw new Error('Team not found');
    }

    this.teams.splice(index, 1);
  }

  /**
   * Validate team data
   */
  validateTeam(team) {
    const errors = [];

    if (!team.name || team.name.trim().length === 0) {
      errors.push('Team name is required');
    }

    if (!team.sport) {
      errors.push('Sport is required');
    }

    if (team.players && team.players.length > 0) {
      const captains = team.players.filter(p => p.isCaptain);
      if (captains.length > 1) {
        errors.push('Team can have only one captain');
      }
    }

    if (errors.length > 0) {
      throw new Error(`Team validation failed: ${errors.join(', ')}`);
    }

    return true;
  }

  /**
   * Generate short name from full name
   */
  generateShortName(fullName) {
    return fullName
      .split(' ')
      .map(word => word.charAt(0))
      .join('')
      .toUpperCase()
      .substring(0, 3);
  }

  /**
   * Generate unique ID
   */
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  /**
   * Get available templates
   */
  getTemplates() {
    return Object.keys(this.templates).map(sport => ({
      sport,
      ...this.templates[sport]
    }));
  }

  /**
   * Reset team statistics
   */
  resetStats(teamId) {
    const team = this.getTeam(teamId);
    if (!team) {
      throw new Error('Team not found');
    }

    const template = this.templates[team.sport.toLowerCase()] || this.templates.cricket;
    team.stats = { ...template.stats };
    team.modified = new Date().toISOString();

    return team.stats;
  }
}

// Export singleton instance
export const teamBuilder = new TeamBuilder();