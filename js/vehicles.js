document.addEventListener('DOMContentLoaded', async () => {
  const { api, fmtMiles, toast, nav } = MT;
  document.getElementById('nav').innerHTML = nav('vehicles.html');
  const tbody = document.querySelector('#vehiclesTable tbody');
  const d = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

  const load = async () => {
    const rows = await api('/api/vehicles?all=1&status=0');
    tbody.innerHTML = rows.map((v) => `
      <tr data-id="${v.id}" class="${v.active ? '' : 'inactive'}">
        <td>${v.make} ${v.model} (${v.year})</td>
        <td><input name="plate" value="${v.plate}" style="width:110px" /></td>
        <td>${fmtMiles(v.current_mileage)}</td>
        <td><input name="tire_installed_on" type="date" value="${d(v.tire_installed_on)}" /></td>
        <td><input name="battery_installed_on" type="date" value="${d(v.battery_installed_on)}" /></td>
        <td><input name="active" type="checkbox" ${v.active ? 'checked' : ''} /></td>
        <td><button class="small save">Save</button> <a class="button small" href="vehicle.html?id=${v.id}">Details</a></td>
      </tr>`).join('');
  };

  tbody.addEventListener('click', async (e) => {
    if (!e.target.classList.contains('save')) return;
    const tr = e.target.closest('tr');
    const body = {};
    tr.querySelectorAll('input').forEach((i) => { body[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
    try { await api(`/api/vehicles/${tr.dataset.id}`, { method: 'PATCH', body }); toast('Saved'); await load(); }
    catch (err) { toast(err.message, false); }
  });

  document.getElementById('addVehicle').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/vehicles', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); toast('Vehicle added'); await load(); }
    catch (err) { toast(err.message, false); }
  });

  await load();
});
