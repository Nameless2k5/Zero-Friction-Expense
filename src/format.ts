const vndFormatter = new Intl.NumberFormat('vi-VN');

export function formatVnd(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${vndFormatter.format(abs)} ₫`;
}

export function formatVndPlain(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${vndFormatter.format(abs)}`;
}

export function formatCompactVnd(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const tr = abs / 1_000_000;
    const str = Number.isInteger(tr)
      ? String(tr)
      : tr.toFixed(tr >= 10 ? 1 : 2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
    return `${sign}${str}tr`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const str = Number.isInteger(k)
      ? String(k)
      : k.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sign}${str}k`;
  }
  return `${sign}${Math.round(abs)}₫`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getLocalMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const parts = monthKey.split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const month = Number(parts[1]) || 1;
  return { year, month };
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const d = new Date(year, month - 1 + delta, 1);
  return getLocalMonthKey(d);
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y || new Date().getFullYear(), (m || 1) - 1, d || 1);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d);
}

export function getWeekBounds(dateKey: string): { startKey: string; endKey: string } {
  const d = parseDateKey(dateKey);
  // ISO / Vietnam week starts on Monday (0 = Mon ... 6 = Sun)
  const mondayOffset = (d.getDay() + 6) % 7;
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return {
    startKey: getLocalDateKey(start),
    endKey: getLocalDateKey(end),
  };
}

export function formatShortDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${pad2(d || 1)}/${pad2(m || 1)}`;
}

export function formatFullDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${pad2(d || 1)}/${pad2(m || 1)}/${y || ''}`;
}

export function formatMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `Tháng ${month}/${year}`;
}

const WEEKDAY_NAMES = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export function formatDayHeader(dateKey: string, todayKey: string = getLocalDateKey()): string {
  if (dateKey === todayKey) return 'Hôm nay';

  const [ty, tm, td] = todayKey.split('-').map(Number);
  const yesterday = new Date(ty, tm - 1, td - 1);
  if (dateKey === getLocalDateKey(yesterday)) return 'Hôm qua';

  const [y, m, d] = dateKey.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const weekday = WEEKDAY_NAMES[dateObj.getDay()] ?? '';
  return `${weekday}, ${pad2(d)}/${pad2(m)}`;
}

export function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
