document.addEventListener('DOMContentLoaded', async () => {
  const { api, fmtDate, fmtMiles, toast, nav, startTimers, levelLabel } = MT;
  document.getElementById('nav').innerHTML = nav('index.html');
  const list = document.getElementById('fleetList');
  const search = document.getElementById('search');
  const sortSel = document.getElementById('sort');
  const modal = document.getElementById('mileageModal');
  let vehicles = [];
  let current = null;

  const urgency = { overdue: 3, soon: 2, unknown: 1, ok: 0 };

  const load = async () => {
    vehicles = await api('/api/vehicles');
    render();
  };

  const timerBlock = (label, t) => {
    if (t.level === 'unknown') return `<div class="timer unknown"><span class="timer-label">${label}</span><span class="timer-value">No install date</span></div>`;
    return `<div class="timer ${t.level}"><span class="timer-label">${label} <small>(${(t.lifeMonths / 12).toFixed(t.lifeMonths % 12 ? 1 : 0)} yr life)</small></span>
      <span class="timer-value" data-due-at="${new Date(t.dueAt).getTime()}">…</span>
      <small>installed ${fmtDate(t.installedOn)} · replace by ${fmtDate(t.dueAt)}</small></div>`;
  };

  const chip = (s) => {
    let detail = '';
    if (s.level === 'overdue' || s.level === 'soon' || s.level === 'ok') {
      const parts = [];
      if (s.milesLeft != null) parts.push(s.milesLeft < 0 ? `${Math.abs(s.milesLeft).toLocaleString()} mi over` : `${s.milesLeft.toLocaleString()} mi left`);
      if (s.daysLeft != null) parts.push(s.daysLeft < 0 ? `${Math.abs(s.daysLeft)} d over` : `${s.daysLeft} d left`);
      detail = parts.join(' · ');
    } else detail = s.detail || '';
    return `<span class="chip ${s.level}" title="${detail}">${s.rule}<small>${detail}</small></span>`;
  };

  const render = () => {
    const q = search.value.trim().toLowerCase();
    let rows = vehicles.filter((v) => !q || `${v.make} ${v.model} ${v.year} ${v.plate}`.toLowerCase().includes(q));
    const sort = sortSel.value;
    rows.sort((a, b) => {
      if (sort === 'mileage') return (b.current_mileage ?? -1) - (a.current_mileage ?? -1);
      if (sort === 'name') return `${a.make} ${a.model} ${a.year}`.localeCompare(`${b.make} ${b.model} ${b.year}`);
      const ua = urgency[a.status.overall], ub = urgency[b.status.overall];
      if (ub !== ua) return ub - ua;
      return (b.status.counts.overdue - a.status.counts.overdue) || (b.status.counts.soon - a.status.counts.soon);
    });

    const totals = vehicles.reduce((t, v) => { t[v.status.overall] = (t[v.status.overall] || 0) + 1; return t; }, {});
    document.getElementById('summary').innerHTML =
      `${vehicles.length} vehicles · <span class="chip overdue">${totals.overdue || 0} overdue</span> <span class="chip soon">${totals.soon || 0} due soon</span> <span class="chip unknown">${totals.unknown || 0} missing records</span> <span class="chip ok">${totals.ok || 0} OK</span>`;

    list.innerHTML = rows.length ? '' : '<li class="no-entries">No vehicles match.</li>';
    rows.forEach((v) => {
      const s = v.status;
      const flagged = s.services.filter((x) => x.level === 'overdue' || x.level === 'soon');
      const unknown = s.services.filter((x) => x.level === 'unknown');
      const li = document.createElement('li');
      li.className = `vehicle-item status-${s.overall}`;
      li.innerHTML = `
        <img src="${v.image_url || ''}" class="vehicle-image" alt="" />
        <div class="vehicle-main">
          <p class="vehicle-title">${v.make} ${v.model} (${v.year}) — Plate # ${v.plate}</p>
          <p class="vehicle-sub">Mileage: <b>${fmtMiles(v.current_mileage)}</b> ${v.current_mileage == null ? '<span class="chip unknown">log a reading</span>' : ''}</p>
          <div class="timers">${timerBlock('Tires', s.tire)}${timerBlock('Battery', s.battery)}</div>
          <div class="chips">
            ${flagged.map(chip).join('')}
            ${unknown.length ? `<span class="chip unknown">${unknown.length} service${unknown.length > 1 ? 's' : ''} with no record</span>` : ''}
            ${!flagged.length && !unknown.length ? '<span class="chip ok">All services OK</span>' : ''}
          </div>
        </div>
        <div class="vehicle-actions">
          <button class="log-mileage" data-id="${v.id}">Log mileage</button>
          <a class="button" href="log.html?plate=${encodeURIComponent(v.plate)}">Log service</a>
          <a class="button" href="vehicle.html?id=${v.id}">Details</a>
        </div>`;
      list.appendChild(li);
    });
  };

  search.addEventListener('input', render);
  sortSel.addEventListener('change', render);

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('.log-mileage');
    if (!btn) return;
    current = vehicles.find((v) => v.id === Number(btn.dataset.id));
    document.getElementById('mileageTitle').textContent = `${current.make} ${current.model} (${current.year}) — ${current.plate}`;
    document.getElementById('mileageValue').value = current.current_mileage ?? '';
    document.getElementById('mileageValue').min = current.current_mileage ?? 0;
    document.getElementById('mileageNote').value = '';
    modal.showModal();
  });
  document.getElementById('mileageCancel').addEventListener('click', () => modal.close());
  document.getElementById('mileageForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/api/vehicles/${current.id}/mileage`, { method: 'POST', body: {
        mileage: document.getElementById('mileageValue').value,
        logged_by: document.getElementById('mileageBy').value,
        note: document.getElementById('mileageNote').value,
      } });
      modal.close();
      toast('Mileage saved');
      await load();
    } catch (err) { toast(err.message, false); }
  });

  await load();
  startTimers();
  setInterval(load, 60000);
});
