export function toScheduleIso(date: Date): string {
  return date.toISOString();
}

export function defaultScheduleDate(hoursAhead = 1): Date {
  return new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
}

export function presetSchedule(kind: 'hour' | 'tonight' | 'tomorrow'): Date {
  const d = new Date();
  if (kind === 'hour') return defaultScheduleDate(1);
  if (kind === 'tonight') {
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d;
  }
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

export function formatScheduleLabel(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
