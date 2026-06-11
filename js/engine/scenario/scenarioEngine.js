/**
 * Scenario Engine
 * Enumerates possible outcomes for remaining matches and analyses
 * qualification scenarios for a selected team.
 */

import { createTable, updateTableFromResults, sortTable } from '../pointsEngine.js';

const CONFIG = { pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1 };
const MAX_SCENARIOS = 512;

/**
 * Deep-clone a points table row array so simulations don't share state.
 */
function deepCloneTable(table) {
  return table.map(row => ({ ...row }));
}

/**
 * Determine if two teams are tied on points and one of them sits at the
 * qualification boundary (rank qualifySpots or qualifySpots+1).
 */
function hasTieAtCutoff(sorted, qualifySpots) {
  const cutoffTeam = sorted[qualifySpots - 1]; // last qualifier
  const bubbleTeam = sorted[qualifySpots];     // first non-qualifier
  if (!cutoffTeam || !bubbleTeam) return false;
  return cutoffTeam.points === bubbleTeam.points;
}

/**
 * Classify a single scenario as 'pointsOnly', 'nrrDependent', or 'eliminated'.
 */
function classifyScenario(sorted, targetTeam, qualifySpots) {
  const rank = sorted.findIndex(r => r.team === targetTeam) + 1;
  if (rank === 0) return { qualified: false, classification: 'eliminated', rank };

  const qualified = rank <= qualifySpots;

  if (!qualified) {
    return { qualified: false, classification: 'eliminated', rank };
  }

  // FIX: Only mark NRR-dependent if THIS team is actually tied at the cutoff.
  // e.g. MI on 12pts finishing 1st is NOT NRR-dependent even if 4th/5th are tied.
  if (hasTieAtCutoff(sorted, qualifySpots)) {
    const cutoffPoints = sorted[qualifySpots - 1]?.points;
    const teamPoints   = sorted[rank - 1]?.points;
    if (teamPoints === cutoffPoints) {
      return { qualified: true, classification: 'nrrDependent', rank };
    }
  }

  return { qualified: true, classification: 'pointsOnly', rank };
}

/**
 * Analyse all possible outcomes for `targetTeam` given the snapshot state.
 */
export function analyzeScenarios(snapshot, targetTeam, tournament) {
  const qualifySpots = tournament?.qualifySpots || tournament?.qualifyCount || 4;
  const table = snapshot?.table || [];
  const remaining = snapshot?.remainingFixtures || [];

  if (remaining.length === 0) {
    const sorted = sortTable(table);
    const rank = sorted.findIndex(r => r.team === targetTeam) + 1;
    const qualified = rank > 0 && rank <= qualifySpots;
    return buildTrivialResult(rank, qualified, targetTeam);
  }

  const matchesToSimulate = remaining; // use all remaining; MAX_SCENARIOS caps the combinations
  const combinations = Math.min(Math.pow(2, matchesToSimulate.length), MAX_SCENARIOS);
  const scenarios = [];

  for (let mask = 0; mask < Math.min(combinations, MAX_SCENARIOS); mask++) {
    const hypotheticalFixtures = matchesToSimulate.map((f, i) => ({
      ...f,
      winner: (mask >> i) & 1 ? f.team1 : f.team2,
      result: 'win',
    }));

    const allFixtures = [...(snapshot.completedFixtures || []), ...hypotheticalFixtures];
    const teams = table.map(r => r.team);

    // Deep-clone before each simulation to prevent state mutation across scenarios
    const freshTable = deepCloneTable(createTable(teams));
    const simTable = updateTableFromResults(freshTable, allFixtures, CONFIG);
    const sorted = sortTable(simTable);

    const { qualified, classification, rank } = classifyScenario(sorted, targetTeam, qualifySpots);

    scenarios.push({
      mask,
      path: hypotheticalFixtures.map(
        f => `${f.winner} beat ${f.winner === f.team1 ? f.team2 : f.team1}`
      ),
      matchPaths: hypotheticalFixtures.map((f, i) => ({
        matchNo: matchesToSimulate[i]?.matchNo || (i + 1),
        winner: f.winner,
        loser: f.winner === f.team1 ? f.team2 : f.team1,
      })),
      qualified,
      rank,
      classification,
    });
  }

  const qualifiedScenarios  = scenarios.filter(s => s.qualified);
  const pointsOnlyScenarios = scenarios.filter(s => s.classification === 'pointsOnly');
  const nrrScenarios        = scenarios.filter(s => s.classification === 'nrrDependent');

  const best  = scenarios.reduce((a, b) => (a.rank < b.rank ? a : b), scenarios[0]);
  const worst = scenarios.reduce((a, b) => (a.rank > b.rank ? a : b), scenarios[0]);

  const total = scenarios.length;
  const probability = {
    total:      (qualifiedScenarios.length  / total) * 100,
    pointsOnly: (pointsOnlyScenarios.length / total) * 100,
    nrrBased:   (nrrScenarios.length        / total) * 100,
  };

  // NRR paths: full match-by-match paths for NRR-dependent qualifying scenarios
  const nrrPaths = nrrScenarios.map(s => ({
    path: s.path,
    rank: s.rank,
    matchPaths: s.matchPaths,
    description: s.matchPaths
      .map(mp => `Match ${mp.matchNo} → ${mp.winner}`)
      .join(', '),
  }));

  return {
    best: {
      rank: best.rank,
      description: best.qualified
        ? `${targetTeam} can finish as high as #${best.rank}`
        : `Best possible rank is #${best.rank} (eliminated)`,
      path: best.path,
      matchPaths: best.matchPaths,
    },
    worst: {
      rank: worst.rank,
      description: worst.qualified
        ? `Even in worst case, ${targetTeam} finishes #${worst.rank}`
        : `In worst case, ${targetTeam} finishes #${worst.rank}`,
      path: worst.path,
      matchPaths: worst.matchPaths,
    },
    probability,
    summary: {
      totalScenarios:      scenarios.length,
      qualifiedScenarios:  qualifiedScenarios.length,
      pointsOnlyScenarios: pointsOnlyScenarios.length,
      nrrScenarios:        nrrScenarios.length,
    },
    scenarios,
    nrrPaths,
  };
}

function buildTrivialResult(rank, qualified, team) {
  const desc = qualified
    ? `${team} has qualified at rank #${rank}.`
    : `${team} is eliminated at rank #${rank}.`;
  return {
    best:  { rank, description: desc, path: [], matchPaths: [] },
    worst: { rank, description: desc, path: [], matchPaths: [] },
    probability: { total: qualified ? 100 : 0, pointsOnly: 0, nrrBased: 0 },
    summary: {
      totalScenarios:      1,
      qualifiedScenarios:  qualified ? 1 : 0,
      pointsOnlyScenarios: 0,
      nrrScenarios:        0,
    },
    scenarios: [{ qualified, rank, path: [], matchPaths: [], classification: qualified ? 'Qualified' : 'Eliminated' }],
    nrrPaths: [],
  };
}
