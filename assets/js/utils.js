(function (modules) {
  const { MONTHS_FULL } = modules.config;
const MEMBER_COLOR_DISTANCE_THRESHOLD = 20;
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

function normalizeHexColor(color) {
  return typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)
    ? color.toUpperCase()
    : null;
}

function colorToLab(hex) {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;

  const [red, green, blue] = normalized.slice(1).match(/.{2}/g)
    .map(channel => parseInt(channel, 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const [x, y, z] = [
    (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047,
    red * 0.2126729 + green * 0.7151522 + blue * 0.072175,
    (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / 1.08883
  ].map(value => value > 216 / 24389 ? Math.cbrt(value) : ((24389 / 27) * value + 16) / 116);

  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function areColorsSimilar(firstColor, secondColor) {
  const first = colorToLab(firstColor);
  const second = colorToLab(secondColor);
  if (!first || !second) return false;
  const distance = Math.sqrt(first.reduce((sum, component, index) => sum + (component - second[index]) ** 2, 0));
  return distance <= MEMBER_COLOR_DISTANCE_THRESHOLD;
}

  modules.utils = Object.freeze({
    futureDateStr, esc, formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge,
    normalizeHexColor, areColorsSimilar
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));