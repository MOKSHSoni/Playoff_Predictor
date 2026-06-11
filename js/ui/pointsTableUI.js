/**
 * Points Table UI
 * Renders the points table into a given DOM container.
 */

/**
 * Render the points table.
 * @param {Array} table  - Sorted array of team row objects
 * @param {string} containerId - ID of the DOM element to render into
 * @param {Object} opts  - Options: { showForm: boolean, summary: Array }
 */
export function renderPointsTable(table, containerId, opts = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!table || table.length === 0) {
    container.innerHTML = '<p class="muted">No data yet.</p>';
    return;
  }

  // Create a map of team → status for quick lookup
  const teamStatusMap = {};
  if (opts.summary && Array.isArray(opts.summary)) {
    opts.summary.forEach(item => {
      teamStatusMap[item.team] = item.status;
    });
  }

  const nrrFmt = (n) => {
    if (n == null || isNaN(n)) return '—';
    const sign = n >= 0 ? '+' : '';
    return sign + n.toFixed(3);
  };

  const rows = table
    .map((row, i) => {
      const pts = row.points ?? 0;
      const nrr = nrrFmt(row.nrr);
      const rank = i + 1;
      const isTop4 = rank <= 4;
      const rankClass = rank === 1 ? 'rank-gold' : rank === 2 ? 'rank-silver' : rank === 3 ? 'rank-bronze' : '';

      // Determine status class based on qualification summary
      const teamName = row.team || row.name || '';
      const status = teamStatusMap[teamName];
      let statusClass = '';
      if (status === 'eliminated') {
        statusClass = 'eliminated';
      } else if (status === 'qualified' || status === 'in_contention' || status === 'needs_nrr') {
        statusClass = 'qualifying';
      }

      return `
      <tr class="${isTop4 ? 'qualify-row' : ''} ${rankClass} ${statusClass}">
        <td class="rank-cell">
          <span class="rank-badge">${rank}</span>
        </td>
        <td class="team-cell">
          <span class="team-name">${teamName}</span>
        </td>
        <td>${row.played ?? 0}</td>
        <td class="wins-col">${row.wins ?? row.won ?? 0}</td>
        <td>${row.losses ?? row.lost ?? 0}</td>
        <td>${row.ties ?? row.tied ?? 0}</td>
        <td>${row.noResults ?? row.noResult ?? 0}</td>
        <td class="nrr-col">${nrr}</td>
        <td class="pts-col ${pts > 0 ? 'pts-positive' : ''}">${pts}</td>
      </tr>`;
    })
    .join('');

  const now = new Date().toLocaleString('en-IN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });

  container.innerHTML = `
    <div class="pts-table-wrap">
      <div class="pts-table-header">
        <h2 class="section-title">Points Table</h2>
        <input
          type="text"
          id="pts-search"
          placeholder="Search teams…"
          class="pts-search-input"
          oninput="filterPtsTable(this.value)"
        />
      </div>
      <div class="table-scroll">
        <table class="pts-table" id="pts-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Team</th>
              <th title="Played">P</th>
              <th title="Won">W</th>
              <th title="Lost">L</th>
              <th title="Tied">T</th>
              <th title="No Result">NR</th>
              <th title="Net Run Rate">NRR</th>
              <th title="Points">PTS</th>
            </tr>
          </thead>
          <tbody id="pts-tbody">
            ${rows}
          </tbody>
        </table>
      </div>
      <p class="pts-updated">Last updated: ${now}</p>
    </div>
  `;

  // Expose filter globally (simple approach for vanilla JS)
  window.filterPtsTable = (query) => {
    const q = query.toLowerCase().trim();
    const tbody = document.getElementById('pts-tbody');
    if (!tbody) return;
    tbody.querySelectorAll('tr').forEach((tr) => {
      const name = tr.querySelector('.team-name')?.textContent?.toLowerCase() || '';
      tr.style.display = !q || name.includes(q) ? '' : 'none';
    });
  };
}
