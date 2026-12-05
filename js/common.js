// Shared helpers for every page.
window.MT = (() => {
  const api = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  };
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
  const fmtMiles = (n) => (n == null ? '—' : Number(n).toLocaleString() + ' mi');
  const today = () => new Date().toISOString().slice(0, 10);
  const toast = (msg, ok = true) => {
    const el = document.createElement('div');
    el.className = 'maintenance-notification';
    el.textContent = msg;
    el.style.cssText = `position:fixed; bottom:24px; right:24px; background:${ok ? '#2e7d32' : '#b71c1c'}; color:#fff; padding:10px 18px; border-radius:6px; font-weight:500; z-index:9999;`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  };
  const nav = (active) => {
    const links = [['index.html', 'Fleet'], ['log.html', 'Log service'], ['entries.html', 'Entries'], ['rules.html', 'Service rules'], ['vehicles.html', 'Vehicles']];
    return `<nav class="navbar"><ul>${links.map(([href, label]) => `<li><a href="${href}" class="${active === href ? 'active' : ''}">${label}</a></li>`).join('')}</ul></nav>`;
  };
  // Live countdown: ms → "123d 04:05:06"
  const countdown = (msLeft) => {
    const neg = msLeft < 0;
    let s = Math.floor(Math.abs(msLeft) / 1000);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const pad = (n) => String(n).padStart(2, '0');
    return `${neg ? '-' : ''}${d}d ${pad(h)}:${pad(m)}:${pad(s)}`;
  };
  // Keep every [data-due-at] element ticking.
  const startTimers = () => {
    const tick = () => {
      const now = Date.now();
      document.querySelectorAll('[data-due-at]').forEach((el) => {
        const due = Number(el.dataset.dueAt);
        if (!due) return;
        const left = due - now;
        el.textContent = countdown(left);
        el.classList.toggle('overdue', left < 0);
        el.classList.toggle('soon', left >= 0 && left < 90 * 86400000);
      });
    };
    tick();
    setInterval(tick, 1000);
  };
  const levelLabel = { ok: 'OK', soon: 'Due soon', overdue: 'Overdue', unknown: 'No record', na: '—' };
  return { api, fmtDate, fmtMiles, today, toast, nav, countdown, startTimers, levelLabel };
})();
