import { tournaments } from './config/tournaments.js';
import { loadTemplate } from './loader/templateLoader.js';
import { parseCsvSchedule } from './loader/csvLoader.js';
import { createTable, updateTableFromResults, sortTable } from './engine/pointsEngine.js';
import { createSnapshots, loadSnapshot, getSnapshotOptions } from './engine/snapshotEngine.js';
import { calculateQualificationSummary } from './engine/qualificationEngine.js';
import { analyzeScenarios } from './engine/scenario/scenarioEngine.js';
import { calculateExactMargin, hasSingleMatchRemaining } from './engine/margin/marginEngine.js';
import { TournamentBuilder } from './builder/tournamentBuilder.js';
import { renderPointsTable } from './ui/pointsTableUI.js';

let sportSelect, tournamentSelect, seasonSelect, templateSelect;
let csvRow, templateRow, snapshotSelect, teamSelect, analyzeButton;
let resultTabs, resultContent, csvInput;
let analyzeModeBtn, createModeBtn, setupPanel, outputPanel, builderPanel;

let selectedTournament = null;
let schedule = null;
let currentSnapshot = null;
let snapshots = [];
let loadSource = 'template';
let currentMode = 'analyze';
let recentlyAddedResults = [];
const MAX_UNDO_HISTORY = 10;

function initApp() {
  console.log('Initializing app DOM references');
  sportSelect      = document.getElementById('sport-select');
  tournamentSelect = document.getElementById('tournament-select');
  seasonSelect     = document.getElementById('season-select');
  templateSelect   = document.getElementById('template-select');
  csvRow           = document.getElementById('csv-row');
  templateRow      = document.getElementById('template-row');
  snapshotSelect   = document.getElementById('snapshot-select');
  teamSelect       = document.getElementById('team-select');
  analyzeButton    = document.getElementById('analyze-button');
  resultTabs       = document.getElementById('result-tabs');
  resultContent    = document.getElementById('scenario-path-panel');
  csvInput         = document.getElementById('csv-input');
  analyzeModeBtn   = document.getElementById('analyze-mode');
  createModeBtn    = document.getElementById('create-mode');
  setupPanel       = document.getElementById('setup-panel');
  outputPanel      = document.getElementById('output-panel');
  builderPanel     = document.getElementById('builder-panel');

  const sidebarToggle  = document.getElementById('sidebar-toggle');
  const sidebarOverlay = document.getElementById('sidebar-overlay');
  const sidebar        = document.querySelector('.sidebar');
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      sidebarToggle.classList.toggle('open');
      sidebarOverlay?.classList.toggle('visible');
    });
    sidebarOverlay?.addEventListener('click', () => {
      sidebar.classList.remove('open');
      sidebarToggle.classList.remove('open');
      sidebarOverlay.classList.remove('visible');
    });
  }

  sportSelect?.addEventListener('change', () => { getTournamentChoices(); updateSeasonOptions(); updateTemplateOptions(); });
  tournamentSelect?.addEventListener('change', () => { updateSeasonOptions(); updateTemplateOptions(); });
  seasonSelect?.addEventListener('change', updateTemplateOptions);
  document.querySelectorAll('input[name="source"]').forEach(i => i.addEventListener('change', updateSourceDisplay));

  // BUG FIX: snapshot change only updates the DISPLAY (view), never modifies real data
  snapshotSelect?.addEventListener('change', () => {
    const viewSnap = loadSnapshot(snapshotSelect.value, snapshots);
    const summary = selectedTournament ? calculateQualificationSummary(viewSnap, selectedTournament) : null;
    renderPointsTable(viewSnap.table, 'points-table-panel', { showForm: false, summary });
    renderFixturesPanel(viewSnap);
    updateTeamOptions(viewSnap);
  });

  analyzeButton?.addEventListener('click', analyze);
  analyzeModeBtn?.addEventListener('click', () => switchMode('analyze'));
  createModeBtn?.addEventListener('click', () => switchMode('create'));

  document.getElementById('reset-results-button')?.addEventListener('click', async () => {
    if (!selectedTournament) { showError('Load a tournament first before resetting.'); return; }
    if (!confirm('Reset all user-entered results? Template results (matches 1-6) will be preserved.')) return;
    const key = `tournament_${selectedTournament.name}_${selectedTournament.season}_${selectedTournament.template}`;
    try { localStorage.removeItem(key); } catch(e) {}
    recentlyAddedResults = [];
    try { await loadSchedule(); } catch(e) { showError('Failed to reload: ' + e.message); }
  });
}

function switchMode(mode) {
  currentMode = mode;
  analyzeModeBtn.classList.toggle('active', mode === 'analyze');
  createModeBtn.classList.toggle('active', mode === 'create');
  if (mode === 'analyze') {
    setupPanel.classList.remove('hidden');
    builderPanel.classList.add('hidden');
    outputPanel.classList.add('hidden');
  } else {
    setupPanel.classList.add('hidden');
    builderPanel.classList.remove('hidden');
    outputPanel.classList.add('hidden');
    renderBuilderInterface();
  }
}

function renderBuilderInterface() {
  const builderContent = document.getElementById('builder-content');
  builderContent.innerHTML = `
    <div class="card">
      <h2>Create New Tournament</h2>
      <div class="input-group"><label>Tournament Name</label><input id="tournament-name" type="text" placeholder="My Custom Tournament" /></div>
      <div class="input-group"><label>Sport</label><select id="tournament-sport"><option value="Cricket">Cricket</option><option value="Football">Football</option><option value="Basketball">Basketball</option></select></div>
      <div class="input-group"><label>Season</label><input id="tournament-season" type="text" placeholder="2024" /></div>
      <div class="input-group"><label>Number of Teams</label><input id="num-teams" type="number" min="2" max="32" value="8" /></div>
      <div class="input-group"><label>Qualification Spots</label><input id="qualify-count" type="number" min="1" max="16" value="4" /></div>
      <button class="btn" id="create-tournament-btn">Create Tournament</button>
    </div>
    <div id="tournament-builder-steps" class="hidden">
      <div class="card"><h3>Step 1: Add Teams</h3><div id="team-inputs"></div><button class="btn btn-secondary" id="add-team-btn">Add Team</button></div>
      <div class="card"><h3>Step 2: Create Schedule</h3><button class="btn" id="generate-schedule-btn">Generate Schedule</button><div id="schedule-builder"></div></div>
      <div class="card"><h3>Step 3: Save Tournament</h3><button class="btn btn-success" id="save-tournament-btn">Save &amp; Analyze</button></div>
    </div>`;
  setTimeout(() => {
    document.getElementById('create-tournament-btn')?.addEventListener('click', createTournamentFromBuilder);
    document.getElementById('add-team-btn')?.addEventListener('click', addTeamInput);
    document.getElementById('generate-schedule-btn')?.addEventListener('click', generateScheduleFromBuilder);
    document.getElementById('save-tournament-btn')?.addEventListener('click', saveTournamentFromBuilder);
  }, 100);
}

async function createTournamentFromBuilder() {
  const name = document.getElementById('tournament-name').value.trim();
  const sport = document.getElementById('tournament-sport').value;
  const season = document.getElementById('tournament-season').value.trim();
  const numTeams = parseInt(document.getElementById('num-teams').value);
  if (!name || !sport || !season) { alert('Please fill in all details.'); return; }
  document.querySelector('#builder-content > .card').style.display = 'none';
  document.getElementById('tournament-builder-steps').classList.remove('hidden');
  document.getElementById('team-inputs').innerHTML = '';
  for (let i = 0; i < numTeams; i++) addTeamInput();
}

function addTeamInput() {
  const container = document.getElementById('team-inputs');
  const input = document.createElement('input');
  input.type = 'text'; input.className = 'team-input';
  input.placeholder = `Team ${container.children.length + 1}`;
  container.appendChild(input);
}

function generateScheduleFromBuilder() {
  const teams = Array.from(document.querySelectorAll('.team-input')).map(i => i.value.trim()).filter(Boolean);
  if (teams.length < 2) { alert('Please add at least 2 teams.'); return; }
  const builder = new TournamentBuilder();
  builder.createTournament(document.getElementById('tournament-name').value.trim(), document.getElementById('tournament-sport').value, document.getElementById('tournament-season').value.trim());
  teams.forEach(t => builder.addTeam(t));
  builder.generateSchedule();
  document.getElementById('schedule-builder').innerHTML = `<p>Schedule generated! Total matches: ${builder.getSchedule().length}</p>`;
  window.currentBuilder = builder;
}

function saveTournamentFromBuilder() {
  if (!window.currentBuilder) { alert('Please generate a schedule first.'); return; }
  const saved = window.currentBuilder.saveTournament();
  alert(`Tournament "${saved.name}" saved!`);
  switchMode('analyze');
}

function showError(message) {
  if (resultContent) resultContent.innerHTML = `<div class="result-block error-block"><strong>Error:</strong> ${message}</div>`;
  outputPanel?.classList.remove('hidden');
}

function renderSelectOptions(select, items, vk = 'value', lk = 'label') {
  select.innerHTML = items.map(i => `<option value="${i[vk]}">${i[lk]}</option>`).join('');
}

function getTournamentChoices() {
  const sports = [...new Set(tournaments.map(t => t.sport))];
  renderSelectOptions(sportSelect, sports.map(v => ({ value: v, label: v })));
  const sport = sportSelect.value || sports[0];
  const filtered = tournaments.filter(t => t.sport === sport);
  renderSelectOptions(tournamentSelect, filtered.map(t => ({ value: t.name, label: t.name })));
}

function updateSeasonOptions() {
  const name = tournamentSelect.value;
  const filtered = tournaments.filter(t => t.name === name);
  renderSelectOptions(seasonSelect, filtered.map(t => ({ value: t.season, label: t.season })));
  seasonSelect.value = filtered[0]?.season || '';
}

function updateTemplateOptions() {
  const name = tournamentSelect.value; const season = seasonSelect.value;
  const filtered = tournaments.filter(t => t.name === name && t.season === season);
  selectedTournament = filtered[0] || null;
  templateSelect.innerHTML = selectedTournament ? `<option value="${selectedTournament.template}">${selectedTournament.name} ${selectedTournament.season}</option>` : '';
}

function updateSourceDisplay() {
  const source = document.querySelector('input[name="source"]:checked').value;
  loadSource = source;
  templateRow.classList.toggle('hidden', source !== 'template');
  csvRow.classList.toggle('hidden', source !== 'csv');
}

function updateSnapshotOptions() {
  if (!snapshotSelect) return;
  snapshotSelect.innerHTML = '';
  snapshots.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id; opt.textContent = s.label;
    snapshotSelect.appendChild(opt);
  });
  // BUG FIX: always default to latest after updates
  if (snapshots.length > 0) snapshotSelect.value = 'latest';
  console.log('Updated snapshot options. Total snapshots:', snapshots.length);
}

function updateTeamOptions(snapshot) {
  const table = snapshot?.table || [];
  teamSelect.innerHTML = table.map(row => `<option value="${row.team}">${row.team || row.name || ''}</option>`).join('');
}

function loadScheduleFromStorage(tournament) {
  if (!tournament) return null;
  const key = `tournament_${tournament.name}_${tournament.season}_${tournament.template}`;
  try {
    const d = localStorage.getItem(key);
    if (!d) return null;
    return JSON.parse(d).schedule || null;
  }
  catch (e) { return null; }
}

/**
 * Merge user-submitted results (stored in localStorage) onto a fresh template.
 * Only applies results for fixtures that have a genuine result (winner/tie/noresult)
 * AND whose result was NOT already baked into the template (i.e. user-entered matches).
 * This prevents stale accidental saves from locking unplayed matches.
 */
function mergeUserResultsOntoTemplate(freshSchedule, savedSchedule) {
  if (!savedSchedule?.fixtures) return freshSchedule;

  // Build a set of fixture IDs that are already completed in the FRESH template
  const templateCompletedIds = new Set(
    freshSchedule.fixtures
      .filter(f => f.winner != null || f.result === 'tie' || f.result === 'noresult')
      .map(f => f.id)
  );

  const merged = {
    ...freshSchedule,
    fixtures: freshSchedule.fixtures.map(f => {
      // If template already has a result for this fixture, use template data (source of truth)
      if (templateCompletedIds.has(f.id)) return f;

      // Otherwise, look for a user-submitted result in the saved schedule
      const saved = savedSchedule.fixtures.find(s => String(s.id) === String(f.id));
      if (saved && (saved.winner != null || saved.result === 'tie' || saved.result === 'noresult')) {
        return { ...f, ...saved, id: f.id }; // merge saved result onto fresh fixture base
      }

      return f; // unplayed — return fresh upcoming fixture
    })
  };

  return merged;
}

function saveScheduleToStorage() {
  if (!schedule || !selectedTournament) return;
  const key = `tournament_${selectedTournament.name}_${selectedTournament.season}_${selectedTournament.template}`;
  try { localStorage.setItem(key, JSON.stringify({ tournament: selectedTournament, schedule, timestamp: Date.now() })); console.log('Schedule saved to browser storage'); }
  catch (e) { showError('Failed to save changes.'); }
}

async function loadSchedule() {
  let freshSchedule;

  if (loadSource === 'template') {
    if (!selectedTournament?.template) throw new Error('Choose a valid template-based tournament first.');
    freshSchedule = await loadTemplate(selectedTournament.template);
  } else {
    const file = csvInput.files[0];
    if (!file) throw new Error('Please select a CSV file.');
    freshSchedule = parseCsvSchedule(await file.text());
  }

  // Always start from the fresh template, then layer in any user-submitted results
  // This guarantees template hardcoded results (matches 1-6) are never corrupted by stale saves
  if (selectedTournament) {
    const saved = loadScheduleFromStorage(selectedTournament);
    schedule = saved ? mergeUserResultsOntoTemplate(freshSchedule, saved) : freshSchedule;
  } else {
    schedule = freshSchedule;
  }

  snapshots = createSnapshots(schedule);
  currentSnapshot = snapshots.find(s => s.id === 'latest') || snapshots[snapshots.length - 1];
  updateSnapshotOptions();
  updateTeamOptions(currentSnapshot);
  const summary = selectedTournament ? calculateQualificationSummary(currentSnapshot, selectedTournament) : null;
  renderPointsTable(currentSnapshot.table, 'points-table-panel', { showForm: false, summary });
  renderFixturesPanel(currentSnapshot);
}

/**
 * Render fixtures for the given viewSnapshot.
 * BUG FIX: Matches already completed in the real schedule are shown read-only,
 * even when viewing a historical snapshot where they appear as "remaining".
 */
function renderFixturesPanel(viewSnapshot) {
  const panel = document.getElementById('fixtures-panel');
  if (!panel) return;

  const remaining = viewSnapshot?.remainingFixtures || [];
  const completed = viewSnapshot?.completedFixtures || [];
  const reallyCompleted = new Set(viewSnapshot?.allCompletedInSchedule || []);

  const nextMatch = remaining.length > 0 ? remaining[0] : null;
  const nextIsAlreadyDone = nextMatch && reallyCompleted.has(nextMatch.id);

  let nextMatchHtml = '';
  if (!nextMatch) {
    nextMatchHtml = '<p class="muted">All matches completed! 🏆</p>';
  } else if (nextIsAlreadyDone) {
    const realFix = schedule?.fixtures?.find(f => String(f.id) === String(nextMatch.id));
    const resultLabel = realFix?.winner ? `${realFix.winner} won` : realFix?.result === 'tie' ? 'Tie' : 'Completed';
    nextMatchHtml = `
      <div class="fixture-row readonly-fixture">
        <div class="fixture-title">Match ${nextMatch.matchNo || ''}: <strong>${nextMatch.team1}</strong> vs <strong>${nextMatch.team2}</strong>${nextMatch.date ? ` · ${nextMatch.date}` : ''}</div>
        <div class="fixture-notice">
          <span class="result-tag result-done">${resultLabel}</span>
          <span class="readonly-note">📌 Viewing historical snapshot — result already recorded in live schedule</span>
        </div>
      </div>`;
  } else {
    nextMatchHtml = `
      <div class="fixture-row" data-match-id="${nextMatch.id}">
        <div class="fixture-title">Match ${nextMatch.matchNo || ''}: <strong>${nextMatch.team1}</strong> vs <strong>${nextMatch.team2}</strong>${nextMatch.date ? ` · ${nextMatch.date}` : ''}</div>
        <div class="fixture-controls">
          <select class="match-winner">
            <option value="">Select result</option>
            <option value="${nextMatch.team1}">${nextMatch.team1} wins</option>
            <option value="${nextMatch.team2}">${nextMatch.team2} wins</option>
            <option value="tie">Tie</option>
            <option value="noresult">No Result</option>
          </select>
          <div class="score-inputs">
            <input type="number" min="0" class="match-runs1" placeholder="${nextMatch.team1} runs" />
            <input type="text" class="match-overs1" placeholder="overs" />
            <input type="number" min="0" class="match-runs2" placeholder="${nextMatch.team2} runs" />
            <input type="text" class="match-overs2" placeholder="overs" />
          </div>
          <button class="btn btn-primary submit-match" data-match-id="${nextMatch.id}">Submit Result</button>
        </div>
      </div>`;
  }

  const completedHtml = completed.length === 0
    ? '<p class="muted">No completed matches yet.</p>'
    : `<ul class="completed-list">${completed.slice(-5).reverse().map(m => `
        <li>
          <span class="match-info">
            Match ${m.matchNo || ''}: <strong>${m.team1}</strong>
            ${m.runsTeam1 != null ? `(${m.runsTeam1}/${m.oversTeam1})` : ''} vs
            <strong>${m.team2}</strong>
            ${m.runsTeam2 != null ? `(${m.runsTeam2}/${m.oversTeam2})` : ''}
            — <span class="result-tag ${m.winner ? 'result-win' : 'result-tie'}">${m.result === 'tie' ? 'Tie' : m.winner ? m.winner + ' won' : 'Done'}</span>
          </span>
          ${isRecentlyAdded(m.id) ? `<button class="btn btn-warning btn-sm undo-fixture" data-match-id="${m.id}">↩ Undo</button>` : ''}
        </li>`).join('')}</ul>`;

  panel.innerHTML = `
    <div class="card fixtures-card">
      <h3 class="card-title">Upcoming Match</h3>
      ${nextMatchHtml}
    </div>
    <div class="card fixtures-card">
      <h3 class="card-title">Recent Results</h3>
      ${completedHtml}
    </div>`;

  if (nextMatch && !nextIsAlreadyDone) {
    panel.querySelector('.submit-match')?.addEventListener('click', () => applyMatchResult(nextMatch.id));
  }
  panel.querySelectorAll('.undo-fixture').forEach(btn => btn.addEventListener('click', () => undoMatchResult(btn.dataset.matchId)));
}

function applyMatchResult(matchId) {
  if (!schedule) return;
  const fixture = schedule.fixtures.find(f => String(f.id) === String(matchId));
  if (!fixture) return;
  // Guard: don't double-count a match that's already completed
  if (fixture.status === 'completed' || fixture.winner != null || fixture.result === 'tie' || fixture.result === 'noresult') {
    showError('This match result has already been recorded. Undo it first to re-enter.');
    return;
  }
  const row = document.querySelector(`.fixture-row[data-match-id="${matchId}"]`);
  if (!row) return;

  const winner    = row.querySelector('.match-winner')?.value;
  const runsTeam1 = row.querySelector('.match-runs1')?.value;
  const runsTeam2 = row.querySelector('.match-runs2')?.value;
  const oversTeam1 = row.querySelector('.match-overs1')?.value;
  const oversTeam2 = row.querySelector('.match-overs2')?.value;

  if (!winner && !runsTeam1 && !runsTeam2) { showError('Please select a result or enter scores.'); return; }

  addRecentResult({ matchId: fixture.id, fixture: { ...fixture }, timestamp: Date.now() });

  if (winner === 'tie') { fixture.result = 'tie'; fixture.winner = null; }
  else if (winner === 'noresult') { fixture.result = 'noresult'; fixture.winner = null; }
  else if (winner) { fixture.result = 'win'; fixture.winner = winner; }
  if (runsTeam1)  fixture.runsTeam1  = Number(runsTeam1);
  if (runsTeam2)  fixture.runsTeam2  = Number(runsTeam2);
  if (oversTeam1) fixture.oversTeam1 = oversTeam1;
  if (oversTeam2) fixture.oversTeam2 = oversTeam2;
  fixture.status = 'completed';

  saveScheduleToStorage();
  rebuildAfterChange();
}

function undoMatchResult(matchId) {
  const idx = recentlyAddedResults.findIndex(r => String(r.matchId) === String(matchId));
  if (idx === -1) { showError('Cannot undo: only recently added results can be undone.'); return; }
  const prev = recentlyAddedResults[idx];
  const fixture = schedule.fixtures.find(f => String(f.id) === String(matchId));
  if (fixture) {
    Object.assign(fixture, prev.fixture);
    recentlyAddedResults.splice(idx, 1);
    saveScheduleToStorage();
    rebuildAfterChange();
  }
}

function rebuildAfterChange() {
  snapshots = createSnapshots(schedule);
  currentSnapshot = snapshots.find(s => s.id === 'latest') || snapshots[snapshots.length - 1];
  updateSnapshotOptions();
  // BUG FIX: force selector to 'latest' after every result entry
  if (snapshotSelect) snapshotSelect.value = 'latest';
  updateTeamOptions(currentSnapshot);
  const summary = selectedTournament ? calculateQualificationSummary(currentSnapshot, selectedTournament) : null;
  renderPointsTable(currentSnapshot.table, 'points-table-panel', { showForm: false, summary });
  renderFixturesPanel(currentSnapshot);
  if (outputPanel && !outputPanel.classList.contains('hidden')) analyze();
}

function addRecentResult(state) {
  recentlyAddedResults.push(state);
  if (recentlyAddedResults.length > MAX_UNDO_HISTORY) recentlyAddedResults.shift();
}

function isRecentlyAdded(matchId) {
  return recentlyAddedResults.some(r => String(r.matchId) === String(matchId));
}

async function analyze() {
  try {
    if (!selectedTournament) { showError('Please select a tournament first.'); return; }
    if (!schedule) await loadSchedule();
    const snapshotId = snapshotSelect.value;
    currentSnapshot = loadSnapshot(snapshotId, snapshots) || snapshots[snapshots.length - 1];
    const selectedTeam = (teamSelect.value || '').trim();
    if (!selectedTeam || !currentSnapshot) { showError('Select a snapshot and team before analyzing.'); return; }

    outputPanel.classList.remove('hidden');
    const summary  = calculateQualificationSummary(currentSnapshot, selectedTournament);
    renderPointsTable(currentSnapshot.table, 'points-table-panel', { showForm: false, summary });
    renderFixturesPanel(currentSnapshot);

    const analysis = analyzeScenarios(currentSnapshot, selectedTeam, selectedTournament);
    const exactMargin = hasSingleMatchRemaining(currentSnapshot, selectedTeam)
      ? calculateExactMargin(currentSnapshot, selectedTeam, selectedTournament) : null;

    renderResults({ summary, analysis, exactMargin });
  } catch (error) {
    showError(error.message || 'Unexpected error during analysis.');
    console.error(error);
  }
}

function renderResults({ summary, analysis, exactMargin }) {
  // Clear state so old results don't bleed through
  resultTabs.innerHTML = '';
  resultContent.innerHTML = '';

  // ---- Build inline qualification summary HTML ----
  const statusEmoji = { qualified: '✅', eliminated: '❌', needs_nrr: '⚡', in_contention: '🔵' };
  const qualSummaryHTML = summary
    ? `<h2>Qualification Status</h2>
       <table style="width:100%;border-collapse:collapse">
         <thead><tr>
           <th style="text-align:left;padding:4px 8px">Team</th>
           <th style="padding:4px 8px">Rank</th>
           <th style="padding:4px 8px">Pts</th>
           <th style="padding:4px 8px">Remaining</th>
           <th style="padding:4px 8px">Status</th>
         </tr></thead>
         <tbody>${summary.map(r => `<tr>
           <td style="padding:4px 8px">${r.team}</td>
           <td style="text-align:center;padding:4px 8px">#${r.currentRank}</td>
           <td style="text-align:center;padding:4px 8px">${r.currentPoints}</td>
           <td style="text-align:center;padding:4px 8px">${r.teamRemaining}</td>
           <td style="padding:4px 8px">${statusEmoji[r.status] || ''} ${r.statusLabel}</td>
         </tr>`).join('')}</tbody>
       </table>`
    : '<p>Qualification summary unavailable.</p>';

  // ---- Tabs ----
  const tabs = [
    { id: 'qual-summary', label: 'Status' },
    { id: 'best',         label: 'Best Case' },
    { id: 'worst',        label: 'Worst Case' },
    { id: 'points-only',  label: 'Points Analysis' },
    { id: 'nrr-paths',   label: `NRR Paths (${analysis.nrrPaths.length})` },
    { id: 'all',          label: 'All Scenarios' },
  ];
  if (exactMargin) tabs.push({ id: 'exact', label: 'Exact Margin' });

  // ---- Build scenario path text helper ----
  const fmtPath = (paths, matchPaths) => {
    if (matchPaths && matchPaths.length) {
      return matchPaths.map(mp => `Match ${mp.matchNo} → ${mp.winner} beat ${mp.loser}`).join('\n');
    }
    return (paths || []).join('\n');
  };

  // ---- Probability split ----
  const pTotal   = analysis.probability.total.toFixed(1);
  const pPoints  = analysis.probability.pointsOnly.toFixed(1);
  const pNrr     = analysis.probability.nrrBased.toFixed(1);
  const { totalScenarios, qualifiedScenarios, pointsOnlyScenarios, nrrScenarios } = analysis.summary;

  const cm = {
    'qual-summary': qualSummaryHTML,

    best: `<h2>Best Case</h2>
      <p>Best possible rank: <strong>#${analysis.best.rank}</strong> &nbsp;|&nbsp;
         Overall qualification probability: <strong>${pTotal}%</strong></p>
      <p>${analysis.best.description}</p>
      ${analysis.best.path.length ? `<pre>${fmtPath(analysis.best.path, analysis.best.matchPaths)}</pre>` : ''}`,

    worst: `<h2>Worst Case</h2>
      <p>Worst possible rank: <strong>#${analysis.worst.rank}</strong></p>
      <p>${analysis.worst.description}</p>
      ${analysis.worst.path.length ? `<pre>${fmtPath(analysis.worst.path, analysis.worst.matchPaths)}</pre>` : ''}`,

    'points-only': `<h2>Points Analysis</h2>
      <table style="border-collapse:collapse;width:100%">
        <tr><td>Total scenarios</td><td><strong>${totalScenarios}</strong></td></tr>
        <tr><td>Qualifying scenarios</td><td><strong>${qualifiedScenarios}</strong></td></tr>
        <tr><td style="padding-left:1.5em">— Points only</td><td><strong>${pointsOnlyScenarios || 0} (${pPoints}%)</strong></td></tr>
        <tr><td style="padding-left:1.5em">— NRR-dependent</td><td><strong>${nrrScenarios || 0} (${pNrr}%)</strong></td></tr>
        <tr><td>Overall qualification probability</td><td><strong>${pTotal}%</strong></td></tr>
      </table>
      <p style="margin-top:.5em;font-size:.85em;color:#888">Points only + NRR = ${(+pPoints + +pNrr).toFixed(1)}% (should equal ${pTotal}%)</p>`,

    'nrr-paths': analysis.nrrPaths.length
      ? `<h2>NRR Paths (${analysis.nrrPaths.length})</h2>
         <p>These are qualifying scenarios where NRR is the deciding factor at the cut-off.</p>
         <pre>${analysis.nrrPaths.slice(0, 30).map((np, i) =>
           `(${i+1}) Rank #${np.rank}\n${np.matchPaths
             ? np.matchPaths.map(mp => `  Match ${mp.matchNo} → ${mp.winner} beat ${mp.loser}`).join('\n')
             : np.path.map(p => `  ${p}`).join('\n')}`
         ).join('\n\n')}</pre>`
      : `<h2>NRR Paths</h2><p>No NRR-dependent qualifying scenarios found — this team qualifies purely on points in all qualifying scenarios.</p>`,

    all: `<h2>All Scenarios</h2>
      <p>Showing ${Math.min(50, analysis.scenarios.length)} of ${totalScenarios}</p>
      <pre>${analysis.scenarios.slice(0, 50).map((s, i) => {
        const pathStr = s.matchPaths
          ? s.matchPaths.map(mp => `Match ${mp.matchNo}→${mp.winner}`).join(', ')
          : s.path.join(' → ');
        const cls = s.classification === 'nrrDependent' ? '⚡' : s.qualified ? '✅' : '❌';
        return `(${i+1}) ${cls} Rank #${s.rank} [${s.classification}]\n    ${pathStr}`;
      }).join('\n')}</pre>`,

    exact: exactMargin
      ? `<h2>Exact Qualification Margin</h2>
         <p>${exactMargin.description}</p>
         <ul>
           <li><strong>Bat first:</strong> ${exactMargin.runsMargin}</li>
           <li><strong>Chase:</strong> ${exactMargin.oversMargin}</li>
           <li><strong>Wickets (when chasing):</strong> ${exactMargin.wicketsMargin}</li>
         </ul>`
      : '<h2>Exact Margin</h2><p>N/A — no NRR situation or no single match remaining.</p>',
  };

  resultTabs.innerHTML = tabs.map((t, i) => `<button class="tab-button${i === 0 ? ' active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('');
  resultContent.innerHTML = `<div class="result-block">${cm['qual-summary']}</div>`;

  resultTabs.querySelectorAll('.tab-button').forEach(btn => {
    btn.addEventListener('click', () => {
      resultTabs.querySelectorAll('.tab-button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      resultContent.innerHTML = `<div class="result-block">${cm[btn.dataset.tab] || '<p>Content not available.</p>'}</div>`;
    });
  });
}

window.addEventListener('load', async () => {
  initApp();
  getTournamentChoices();
  updateSeasonOptions();
  updateTemplateOptions();
  updateSourceDisplay();

  if (window.location.protocol === 'file:') {
    showError('Please use a local HTTP server (e.g. python -m http.server). The file:// protocol blocks module loading.');
    if (analyzeButton) analyzeButton.disabled = true;
    return;
  }

  try {
    await loadSchedule();
    if (window.markAppLoaded) window.markAppLoaded();
    else window.appLoaded = true;
  } catch (error) {
    showError(error.message || 'Unable to load schedule.');
    console.error(error);
  }
});
