(function (modules) {
  const { MONTHS_FULL } = modules.config;
function futureDateStr(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}


function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS_FULL[m - 1]} ${y}`;
}

function parseApptDateTime(appt) {
  const [y, m, d] = (appt.date || '2026-12-01').split('-').map(Number);
  const [hh, mm] = (appt.time || '09:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

function isPastAppt(appt) {
  if (appt.done) return false;
  return parseApptDateTime(appt).getTime() < Date.now();
}

function getDaysDiff(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

function getStatusBadge(appt) {
  if (appt.done) return { label: 'Hecha', cls: '' };
  if (isPastAppt(appt)) return { label: 'Por revisar', cls: 'week' };
  const diff = getDaysDiff(appt.date);
  if (diff === 0) return { label: 'Hoy', cls: 'today' };
  if (diff === 1) return { label: 'Mañana', cls: 'today' };
  if (diff > 1 && diff <= 7) return { label: 'Esta semana', cls: 'week' };
  return { label: `En ${diff} días`, cls: '' };
}
  modules.utils = Object.freeze({ futureDateStr, esc, formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge });
})(window.GaleniaModules || (window.GaleniaModules = {}));