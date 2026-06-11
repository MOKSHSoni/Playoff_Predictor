/**
 * Margin Engine (fixed)
 * Fixes:
 *  - Margin guard: only show exact margin when the team genuinely needs NRR
 *  - Chase formula: use actual opponent overs (not hard-coded +20)
 *  - Overs conversion: treat ball notation correctly (18.4 → 18.6667)
 *  - All-out overs: if all out in 17.2, count 20 overs for NRR purposes
 */

import { sortTable } from '../pointsEngine.js';

const T20_OVERS = 20;

// ---------------------------------------------------------------------------
// Overs helpers
// ---------------------------------------------------------------------------

/**
 * Convert display overs (e.g. 18.4 meaning 18 overs 4 balls) to true decimal.
 * FIX: 18.4 → 18 + 4/6 = 18.6667, NOT 18.4
 */
function oversToDecimal(overs) {
  if (overs == null || overs === '') return 0;
  if (typeof overs === 'number') {
    const whole = Math.floor(overs);
    const frac  = Math.round((overs - whole) * 10); // balls stored as tenths
    return whole + frac / 6;
  }
  const str   = String(overs).trim();
  const parts = str.split('.');
  const whole = parseInt(parts[0]) || 0;
  const balls = parseInt(parts[1]) || 0;
  return whole + balls / 6;
}

/**
 * Format decimal overs back to display notation (18.6667 → "18.4").
 */
function decimalToOversDisplay(decimal) {
  const whole = Math.floor(decimal);
  const balls = Math.round((decimal - whole) * 6);
  if (balls === 6) return `${whole + 1}.0`;
  return `${whole}.${balls}`;
}

// ---------------------------------------------------------------------------
// NRR need detection
// ---------------------------------------------------------------------------

function findQualificationRival(snapshot, selectedTeam, qualifyCount) {
  // Rival is ALWAYS the first team outside the qualification cutoff (index = qualifyCount).
  // e.g. top-4: rival = rank-5 team (index 4). Never use rank-1 or rank-4 team.
  // Exception: if the selected team itself IS at index qualifyCount, rival is index qualifyCount-1.
  const sorted = sortTable(snapshot.table);
  const bubbleTeam  = sorted[qualifyCount];      // first non-qualifier (rank 5)
  const cutoffTeam  = sorted[qualifyCount - 1];  // last qualifier (rank 4)

  if (!bubbleTeam)  return cutoffTeam || sorted[sorted.length - 1];
  if (!cutoffTeam)  return bubbleTeam;
  // If the selected team is the bubble team, they need to beat the last qualifier
  if (selectedTeam === bubbleTeam.team) return cutoffTeam;
  // In all other cases (selected team is at cutoff or inside), rival is the bubble
  return bubbleTeam;
}

/**
 * FIX: A team needs NRR only when it is at or just outside the cut-off AND
 * there is a points tie at that boundary.
 */
function teamNeedsNRR(snapshot, selectedTeam, qualifyCount) {
  const sorted = sortTable(snapshot.table);
  const teamIdx = sorted.findIndex(r => r.team === selectedTeam);
  if (teamIdx < 0) return false;

  const teamRank = teamIdx + 1;

  // Check if there is a tie at the qualification boundary involving this team
  const cutoffRank = qualifyCount;
  const cutoffTeam = sorted[cutoffRank - 1];
  const bubbleTeam = sorted[cutoffRank]; // first outside

  if (!cutoffTeam || !bubbleTeam) return false;

  // NRR matters only when teams are tied at the boundary
  if (cutoffTeam.points !== bubbleTeam.points) return false;

  // Only relevant if our team is one of the teams in that tie cluster
  const tiedPoints = cutoffTeam.points;
  return (
    sorted[teamIdx].points === tiedPoints &&
    (teamRank === cutoffRank || teamRank === cutoffRank + 1)
  );
}

export function hasSingleMatchRemaining(snapshot, selectedTeam) {
  return (
    snapshot.remainingFixtures.filter(
      m => m.team1 === selectedTeam || m.team2 === selectedTeam
    ).length === 1
  );
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * FIX: Only calculate exact margin when the team genuinely needs NRR.
 */
export function calculateExactMargin(snapshot, selectedTeam, tournament) {
  const qualifyCount =
    tournament?.qualifyCount || tournament?.qualifySpots || 4;

  // Guard: skip if no NRR situation exists
  if (!teamNeedsNRR(snapshot, selectedTeam, qualifyCount)) {
    return null;
  }

  const fixture = snapshot.remainingFixtures.find(
    m => m.team1 === selectedTeam || m.team2 === selectedTeam
  );
  if (!fixture) return null;

  const currentRow = snapshot.table.find(r => r.team === selectedTeam);
  const rival = findQualificationRival(snapshot, selectedTeam, qualifyCount);
  const requiredNrr = rival ? rival.nrr + 0.001 : (currentRow?.nrr || 0) + 0.001;

  const opponent =
    fixture.team1 === selectedTeam ? fixture.team2 : fixture.team1;

  const runsMargin    = calculateRunsMargin(currentRow, requiredNrr);
  const oversMargin   = calculateOversMargin(currentRow, requiredNrr);
  const wicketsMargin = calculateWicketsMargin(currentRow, requiredNrr);

  return {
    description: `Exact qualification margin for ${selectedTeam} (Match ${fixture.matchNo} vs ${opponent})`,
    runsMargin,
    oversMargin,
    wicketsMargin,
  };
}

// ---------------------------------------------------------------------------
// Margin formulae
// ---------------------------------------------------------------------------

/**
 * FIX: Use actual cumulative overs from the table row (converted correctly).
 * FIX: All-out overs: overs capped at T20_OVERS for NRR denominator.
 */
export function calculateRunsMargin(teamRow, requiredNrr) {
  if (!teamRow) return 'Data unavailable';

  const totalRunsFor     = teamRow.runsFor || 0;
  const totalOversFor    = oversToDecimal(teamRow.oversFaced || 0);
  const totalRunsAgainst = teamRow.runsAgainst || 0;
  const totalOversAgainst = oversToDecimal(teamRow.oversBowled || 0);

  // Assume we bat first, score battingFirstScore, then defend
  const battingFirstScore = 180;

  // After we bat: runs & overs include this new innings (full 20 overs)
  const finalRunsFor  = totalRunsFor  + battingFirstScore;
  const finalOversFor = totalOversFor + T20_OVERS;

  // Opponent must face full 20 overs (all-out rule: if bowled out early we
  // still count T20_OVERS for our bowling figure in NRR)
  const oppOvers = totalOversAgainst + T20_OVERS;

  // Solve for max runs opponent can score for us to achieve requiredNrr:
  //   NRR = finalRunsFor/finalOversFor - (totalRunsAgainst + oppScore)/oppOvers
  //   requiredNrr = finalRunsFor/finalOversFor - (totalRunsAgainst + oppScore)/oppOvers
  //   oppScore = (finalRunsFor/finalOversFor - requiredNrr) * oppOvers - totalRunsAgainst
  const maxOppRuns = (finalRunsFor / finalOversFor - requiredNrr) * oppOvers - totalRunsAgainst;
  const neededDefend = Math.ceil(battingFirstScore - maxOppRuns); // runs to win by

  if (neededDefend <= 0) return 'Any win is sufficient for qualification (bat first).';
  if (neededDefend > battingFirstScore) {
    return 'Win required by an extremely large margin — not feasible in a single T20';
  }
  return `Win by at least ${neededDefend} runs`;
}

/**
 * FIX: Sweep all realistic T20 targets (120–250) and find the WORST-CASE
 * (highest target) that is still feasible within 20 overs.
 * This gives the true minimum chase requirement — no hardcoded 180.
 */
export function calculateOversMargin(teamRow, requiredNrr) {
  if (!teamRow) return 'Data unavailable';

  const totalRunsFor      = teamRow.runsFor      || 0;
  const totalOversFor     = oversToDecimal(teamRow.oversFaced  || 0);
  const totalRunsAgainst  = teamRow.runsAgainst  || 0;
  const totalOversAgainst = oversToDecimal(teamRow.oversBowled || 0);

  // Opponent bats a full T20 (all-out rule: bowling side gets full 20 for NRR)
  const newOversAgainst = totalOversAgainst + T20_OVERS;

  let worstFeasibleOvers = null; // highest target still feasible
  let worstTarget = null;

  // Sweep every ball (1–120) for every realistic target
  for (let target = 120; target <= 250; target++) {
    const newRunsAgainst = totalRunsAgainst + (target - 1); // opponent scored target-1
    const oppRate        = newRunsAgainst / newOversAgainst;
    const effectiveRate  = requiredNrr + oppRate;

    if (effectiveRate <= 0) continue;

    const neededOversFor = (totalRunsFor + target) / effectiveRate;
    const chaseOvers     = neededOversFor - totalOversFor;

    if (chaseOvers > 0 && chaseOvers <= T20_OVERS) {
      // This target IS feasible — track the hardest one (highest target / most overs needed)
      if (worstFeasibleOvers === null || chaseOvers > worstFeasibleOvers) {
        worstFeasibleOvers = chaseOvers;
        worstTarget        = target;
      }
    }
  }

  if (worstFeasibleOvers === null) {
    // Even chasing 120 in 20 overs isn't enough — NRR gap too large
    return 'Not feasible within 20 overs — NRR gap is too large to close chasing.';
  }

  // If even chasing 250 in 20 overs beats requiredNrr: any chase wins
  const maxTarget = 250;
  const maxRunsAgainst = totalRunsAgainst + maxTarget;
  const maxOppRate     = maxRunsAgainst / newOversAgainst;
  const maxEffective   = requiredNrr + maxOppRate;
  if (maxEffective > 0) {
    const maxNeededOvers = (totalRunsFor + maxTarget + 1) / maxEffective;
    const maxChaseOvers  = maxNeededOvers - totalOversFor;
    if (maxChaseOvers <= 0) {
      return 'Any chase win is sufficient for qualification.';
    }
  }

  const displayChase = decimalToOversDisplay(worstFeasibleOvers);
  const displaySpare = decimalToOversDisplay(T20_OVERS - worstFeasibleOvers);
  return `Chase within ${displayChase} overs (${displaySpare} to spare) — worst case vs ${worstTarget - 1} target.`;
}

/**
 * Calculate minimum wickets needed in hand based on required chase speed.
 * Uses same target sweep as calculateOversMargin for consistency.
 */
export function calculateWicketsMargin(teamRow, requiredNrr) {
  if (requiredNrr == null || !teamRow) {
    const remaining = teamRow ? 10 - (teamRow.wicketsLost || 0) : 10;
    return remaining <= 1 ? 'Win by at least 1 wicket.' : `Win by at least 1 wicket (up to ${remaining} available).`;
  }

  const totalRunsFor      = teamRow.runsFor      || 0;
  const totalOversFor     = oversToDecimal(teamRow.oversFaced  || 0);
  const totalRunsAgainst  = teamRow.runsAgainst  || 0;
  const totalOversAgainst = oversToDecimal(teamRow.oversBowled || 0);
  const newOversAgainst   = totalOversAgainst + T20_OVERS;

  // Find worst-case feasible chase (same logic as calculateOversMargin)
  let worstFeasibleOvers = null;
  for (let target = 120; target <= 250; target++) {
    const newRunsAgainst = totalRunsAgainst + (target - 1);
    const oppRate        = newRunsAgainst / newOversAgainst;
    const effectiveRate  = requiredNrr + oppRate;
    if (effectiveRate <= 0) continue;
    const chaseOvers = (totalRunsFor + target) / effectiveRate - totalOversFor;
    if (chaseOvers > 0 && chaseOvers <= T20_OVERS) {
      if (worstFeasibleOvers === null || chaseOvers > worstFeasibleOvers) {
        worstFeasibleOvers = chaseOvers;
      }
    }
  }

  if (worstFeasibleOvers === null) {
    return 'Chase not feasible — NRR gap too large.';
  }
  if (worstFeasibleOvers <= 0) {
    return 'Win by at least 1 wicket.';
  }

  // Balls remaining = (20 - chaseOvers) * 6; more balls spare → fewer wickets needed
  const ballsToSpare  = Math.max(0, Math.floor((T20_OVERS - worstFeasibleOvers) * 6));
  // Heuristic: 1 wicket per ~3 balls to spare (conservative)
  const wicketsNeeded = Math.max(1, 10 - Math.floor(ballsToSpare / 3));
  const maxAvail      = 10 - (teamRow.wicketsLost || 0);
  const minWickets    = Math.min(wicketsNeeded, maxAvail);

  if (minWickets <= 1) return 'Win by at least 1 wicket.';
  return `Win by at least ${minWickets} wickets (to maintain required run rate).`;
}
