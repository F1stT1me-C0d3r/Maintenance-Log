document.addEventListener('DOMContentLoaded', async () => {
  const { api, fmtDate, fmtMiles, today, toast, nav, startTimers, levelLabel } = MT;
  document.getElementById('nav').innerHTML = nav('');
  const root = document.getElementById('vehicle');
  const id = new URLSearchParams(location.search).get('id');
  let v, rules;

  const load = async () => {
    [v, rules] = await Promise.all([api(`/api/vehicles/${id}`), api('/api/rules')]);
    render();
  };

  const timerCard = (label, t, dateField, lifeField) => `
    <div class="card timer ${t.level}">
      <h3>${label}</h3>
      <div class="timer-value big" data-due-at="${t.dueAt ? new Date(t.dueAt).getTime() : ''}">${t.level === 'unknown' ? 'No install date' : '…'}</div>
      <form class="inline-form" data-patch>
        <label>Installed on <input type="date" name="${dateField}" value="${t.installedOn ? new Date(t.installedOn).toISOString().slice(0, 10) : ''}" /></label>
        <label>Life (months) <input type="number" name="${lifeField}" min="1" value="${v[lifeField]}" style="width:80px" /></label>
        <button>Save</button>
      </form>
      ${t.dueAt ? `<small>Replace by ${fmtDate(t.dueAt)}</small>` : ''}
    </div>`;

  const render = () => {
    const s = v.status;
    root.innerHTML = `
      <div class="vehicle-header">
        <img src="${v.image_url || ''}" class="vehicle-image large" alt="" />
        <div>
          <h1>${v.make} ${v.model} (${v.year})</h1>
          <p>Plate # ${v.plate} · Current mileage <b>${fmtMiles(v.current_mileage)}</b> · <span class="chip ${s.overall}">${levelLabel[s.overall]}</span></p>
          <p><a class="button" href="log.html?plate=${encodeURIComponent(v.plate)}">Log service</a> <a class="button" href="index.html">Back to fleet</a></p>
        </div>
      </div>

      <div class="two-col">
        ${timerCard('Tires', s.tire, 'tire_installed_on', 'tire_life_months')}
        ${timerCard('Battery', s.battery, 'battery_installed_on', 'battery_life_months')}
      </div>

      <h2>Services</h2>
      <table class="table">
        <thead><tr><th>Service</th><th>Status</th><th>Last done</th><th>Due</th><th></th></tr></thead>
        <tbody>
          ${s.services.map((x) => {
            const rule = rules.find((r) => r.name === x.rule);
            const due = [x.dueMileage != null ? fmtMiles(x.dueMileage) : null, x.dueDate ? fmtDate(x.dueDate) : null].filter(Boolean).join(' / ');
            const left = [x.milesLeft != null ? `${x.milesLeft.toLocaleString()} mi` : null, x.daysLeft != null ? `${x.daysLeft} d` : null].filter(Boolean).join(' · ');
            return `<tr>
              <td>${x.rule}${rule?.placeholder ? ' <small class="muted">(placeholder interval)</small>' : ''}</td>
              <td><span class="chip ${x.level}">${levelLabel[x.level]}</span>${x.milesNote ? `<br><small class="muted">${x.milesNote}</small>` : ''}</td>
              <td>${x.lastDate ? `${fmtDate(x.lastDate)}${x.lastMileage != null ? ` at ${fmtMiles(x.lastMileage)}` : ''}<br><small class="muted">${x.source}</small>` : '—'}</td>
              <td>${due || '—'}${left ? `<br><small class="muted">${left}</small>` : ''}</td>
              <td><button class="small set-baseline" data-rule="${rule?.id}" data-name="${x.rule}">Set last done</button></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>

      <h2>Mileage history</h2>
      <form id="mileageForm" class="inline-form">
        <input type="number" name="mileage" min="${v.current_mileage ?? 0}" placeholder="Odometer" required style="width:140px" />
        <input type="text" name="logged_by" placeholder="Logged by" style="width:140px" />
        <input type="text" name="note" placeholder="Note" style="width:180px" />
        <button>Add reading</button>
      </form>
      <table class="table">
        <thead><tr><th>Date</th><th>Mileage</th><th>By</th><th>Note</th><th></th></tr></thead>
        <tbody>${v.mileageLog.length ? v.mileageLog.map((m) => `<tr><td>${fmtDate(m.recorded_at)}</td><td>${fmtMiles(m.mileage)}</td><td>${m.logged_by || ''}</td><td>${m.note || ''}</td><td><button class="small del-mileage" data-id="${m.id}">✕</button></td></tr>`).join('') : '<tr><td colspan="5" class="muted">No readings yet.</td></tr>'}</tbody>
      </table>

      <h2>Service history</h2>
      <table class="table">
        <thead><tr><th>Date</th><th>Mileage</th><th>Items</th><th>Total</th><th>By</th></tr></thead>
        <tbody>${v.entries.length ? v.entries.map((e) => `<tr><td>${e.date}</td><td>${fmtMiles(e.mileage)}</td><td>${(e.items || []).map((i) => i.type).join(', ')}</td><td>${e.total || ''}</td><td>${e.loggedBy || ''}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">No service entries yet.</td></tr>'}</tbody>
      </table>
      ${v.baselines.length ? `<h3>Baselines</h3><ul class="plain">${v.baselines.map((b) => `<li>${rules.find((r) => r.id === b.rule_id)?.name || b.rule_id}: ${fmtDate(b.done_on)}${b.done_at_mileage ? ` at ${fmtMiles(b.done_at_mileage)}` : ''} <button class="small del-baseline" data-id="${b.id}">✕</button></li>`).join('')}</ul>` : ''}

      <dialog id="baselineModal">
        <form id="baselineForm" method="dialog" class="modal-content">
          <h3 id="baselineTitle"></h3>
          <p class="muted">Enter when this service was last done so the tracker can count from there.</p>
          <label>Date done</label><input type="date" name="done_on" value="${today()}" required />
          <label>Mileage at the time</label><input type="number" name="done_at_mileage" min="0" />
          <label>Note</label><input type="text" name="note" />
          <div class="modal-buttons"><button type="submit">Save</button><button type="button" id="baselineCancel">Cancel</button></div>
        </form>
      </dialog>`;

    root.querySelectorAll('form[data-patch]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/api/vehicles/${id}`, { method: 'PATCH', body: Object.fromEntries(new FormData(f)) }); toast('Saved'); await load(); }
      catch (err) { toast(err.message, false); }
    }));
    root.querySelector('#mileageForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/api/vehicles/${id}/mileage`, { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); toast('Reading saved'); await load(); }
      catch (err) { toast(err.message, false); }
    });
    root.querySelectorAll('.del-mileage').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Remove this reading?')) return;
      await api(`/api/mileage/${b.dataset.id}`, { method: 'DELETE' }); await load();
    }));
    root.querySelectorAll('.del-baseline').forEach((b) => b.addEventListener('click', async () => {
      await api(`/api/baselines/${b.dataset.id}`, { method: 'DELETE' }); await load();
    }));
    const bm = root.querySelector('#baselineModal');
    let ruleId = null;
    root.querySelectorAll('.set-baseline').forEach((b) => b.addEventListener('click', () => {
      ruleId = b.dataset.rule;
      bm.querySelector('#baselineTitle').textContent = `${b.dataset.name} — last done`;
      bm.showModal();
    }));
    bm.querySelector('#baselineCancel').addEventListener('click', () => bm.close());
    bm.querySelector('#baselineForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/api/vehicles/${id}/baseline`, { method: 'POST', body: { rule_id: ruleId, ...Object.fromEntries(new FormData(e.target)) } }); bm.close(); toast('Baseline saved'); await load(); }
      catch (err) { toast(err.message, false); }
    });
    startTimers();
  };

  await load();
});
