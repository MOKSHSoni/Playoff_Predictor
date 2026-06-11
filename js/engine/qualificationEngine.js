/**
 * Qualification Engine (fixed)
 * Determines which teams are:
 *   - 'qualified'     : mathematically safe regardless of remaining results
 *   - 'eliminated'    : cannot reach top-N even winning all remaining
 *   - 'needs_nrr'     : tied on points at the cutoff boundary
 *   - 'in_contention' : still mathematically alive on points
 */

const DEFAULT_QUALIFY_SPOTS = 4;

export function calculateQualificationSummary(snapshot, tournament) {
  const qualifySpots = tournament?.qualifySpots || tournament?.qualifyCount || DEFAULT_QUALIFY_SPOTS;
  const table        = snapshot?.table        || [];
  const remaining    = snapshot?.remainingFixtures || [];

  const maxPointsPerWin = 2;

  // Pre-compute max possible points for every team
  const teamMaxPoints = {};
  table.forEach(row => {
    const teamRemaining = remaining.filter(
      f => f.team1 === row.team || f.team2 === row.team
    ).length;
    teamMaxPoints[row.team] = row.points + teamRemaining * maxPointsPerWin;
  });

  // FIX: Sort the table by points (then NRR) before assigning ranks.
  // The incoming table may not be sorted, causing wrong currentRank values.
  const sortedTable = [...table].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if ((b.nrr || 0) !== (a.nrr || 0)) return (b.nrr || 0) - (a.nrr || 0);
    return (a.team || '').localeCompare(b.team || '');
  });

  return sortedTable.map((teamRow, idx) => {
    const team         = teamRow.team;
    const currentPoints = teamRow.points  || 0;
    const currentRank   = idx + 1;  // now correct because table is sorted

    const teamRemaining = remaining.filter(
      f => f.team1 === team || f.team2 === team
    ).length;

    const maxPossiblePoints = teamMaxPoints[team];

    // FIX: Use sortedTable for correct Nth-place reference
    const nthTeamPoints = sortedTable[qualifySpots - 1]?.points || 0;

    const worstNthPoints = nthTeamPoints;

    let status;

    if (currentRank <= qualifySpots && teamRemaining === 0) {
      status = 'qualified';
    } else if (maxPossiblePoints < worstNthPoints) {
      status = 'eliminated';
    } else if (currentRank > qualifySpots) {
      // Teams currently ranked below qualifying spots
      // Check if they're tied at the cutoff boundary
      const cutoffTeam = sortedTable[qualifySpots - 1];
      const currentTeamPoints = currentPoints;
      const cutoffPoints = cutoffTeam?.points || 0;

      // If tied at cutoff and still have matches, they need NRR
      if (currentTeamPoints === cutoffPoints && teamRemaining > 0) {
        status = 'needs_nrr';
      } else {
        // If below cutoff with no path to overtake, they're eliminated
        status = 'eliminated';
      }
    } else {
      // Teams in top spots with remaining matches
      status = 'in_contention';
    }

    const pointsBehindNth =
      currentRank > qualifySpots
        ? Math.max(0, nthTeamPoints - currentPoints)
        : 0;

    return {
      team,
      currentRank,
      currentPoints,
      teamRemaining,
      maxPossiblePoints,
      pointsBehindNth,
      status,
      // Human-readable label
      statusLabel: {
        qualified:     'Already Qualified',
        eliminated:    'Already Eliminated',
        needs_nrr:     'Needs NRR',
        in_contention: 'Alive',
      }[status] || 'Unknown',
    };
  });
}
