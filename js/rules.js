document.addEventListener('DOMContentLoaded', async () => {
  const { api, toast, nav } = MT;
  document.getElementById('nav').innerHTML = nav('rules.html');
  const tbody = document.querySelector('#rulesTable tbody');

  const load = async () => {
    const rules = await api('/api/rules');
    tbody.innerHTML = rules.map((r) => `
      <tr data-id="${r.id}" class="${r.placeholder ? 'placeholder' : ''}">
        <td><input name="name" value="${r.name}" />${r.placeholder ? '<br><small class="muted">placeholder</small>' : ''}</td>
        <td><input name="interval_miles" type="number" min="0" value="${r.interval_miles ?? ''}" style="width:90px" /></td>
        <td><input name="interval_months" type="number" min="0" value="${r.interval_months ?? ''}" style="width:80px" /></td>
        <td><input name="soon_miles" type="number" min="0" value="${r.soon_miles}" style="width:80px" /></td>
        <td><input name="soon_days" type="number" min="0" value="${r.soon_days}" style="width:80px" /></td>
        <td><select name="resets"><option value="none" ${r.resets === 'none' ? 'selected' : ''}>—</option><option value="tire" ${r.resets === 'tire' ? 'selected' : ''}>Tires</option><option value="battery" ${r.resets === 'battery' ? 'selected' : ''}>Battery</option></select></td>
        <td><button class="small save">Save</button> <button class="small del">✕</button></td>
      </tr>`).join('');
  };

  tbody.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const id = tr.dataset.id;
    try {
      if (e.target.classList.contains('save')) {
        const body = {};
        tr.querySelectorAll('input, select').forEach((i) => { body[i.name] = i.value; });
        await api(`/api/rules/${id}`, { method: 'PUT', body });
        toast('Rule saved');
        await load();
      } else if (e.target.classList.contains('del')) {
        if (!confirm('Delete this service rule? Logged entries are kept.')) return;
        await api(`/api/rules/${id}`, { method: 'DELETE' });
        await load();
      }
    } catch (err) { toast(err.message, false); }
  });

  document.getElementById('addRule').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/rules', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); await load(); }
    catch (err) { toast(err.message, false); }
  });

  await load();
});
