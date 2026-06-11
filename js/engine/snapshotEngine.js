/**
 * Snapshot Engine
 * Creates point-in-time snapshots of the tournament after each completed match.
 */

import { createTable, updateTableFromResults, sortTable } from './pointsEngine.js';

const DEFAULT_CONFIG = { pointsForWin: 2, pointsForTie: 1, pointsForNoResult: 1 };

/**
 * Build the points table up to a given set of completed fixtures.
 */
function buildTable(teams, completedFixtures) {
  const table = createTable(teams);
  return updateTableFromResults(table, completedFixtures, DEFAULT_CONFIG);
}

/**
 * Create snapshots: one per completed match + one for "latest" state.
 * Each snapshot tracks what has been completed and what remains.
 */
export function createSnapshots(schedule) {
  if (!schedule || !schedule.fixtures) return [];

  const teams = schedule.teams || [];
  const fixtures = schedule.fixtures;

  // A fixture is completed when it has a concrete result.
  const isCompleted = (f) =>
    f.winner != null ||
    f.result === 'tie' ||
    f.result === 'noresult';

  const completedByIndex = [];
  const snapshots = [];

  // Snapshot after each match
  fixtures.forEach((fixture, idx) => {
    if (isCompleted(fixture)) {
      completedByIndex.push(fixture);

      const table = buildTable(teams, completedByIndex);
      const completedSoFar = completedByIndex.map((f) => f);
      const remaining = fixtures.filter(
        (f) => !completedSoFar.some((c) => c.id === f.id) && !isCompleted(f)
      );

      snapshots.push({
        id: `after_match_${fixture.matchNo || (idx + 1)}`,
        label: `After Match ${fixture.matchNo || completedByIndex.length}`,
        matchIndex: idx,
        table,
        completedFixtures: completedSoFar.slice(),
        remainingFixtures: fixtures
          .slice(idx + 1)
          .filter((f) => !isCompleted(f)),
        // All fixtures that are actually completed in the real schedule
        // (so we know which ones are "already done" in any snapshot)
        allCompletedInSchedule: fixtures.filter(isCompleted).map((f) => f.id),
      });
    }
  });

  // "Latest" snapshot always reflects the most current state
  const allCompleted = fixtures.filter(isCompleted);
  const allRemaining = fixtures.filter((f) => !isCompleted(f));

  const latestTable = buildTable(teams, allCompleted);
  snapshots.push({
    id: 'latest',
    label: 'Latest',
    matchIndex: fixtures.length - 1,
    table: latestTable,
    completedFixtures: allCompleted,
    remainingFixtures: allRemaining,
    allCompletedInSchedule: allCompleted.map((f) => f.id),
  });

  return snapshots;
}

/**
 * Load a specific snapshot by ID.
 */
export function loadSnapshot(id, snapshots) {
  return snapshots.find((s) => s.id === id) || snapshots[snapshots.length - 1];
}

/**
 * Build the <option> list for the snapshot selector.
 */
export function getSnapshotOptions(snapshots) {
  return snapshots.map((s) => ({ value: s.id, label: s.label }));
}
