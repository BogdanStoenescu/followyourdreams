function dateInTimezone(value, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(value));
  const part = type => parts.find(entry => entry.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function actionDateRange(date, view) {
  if (view === 'day') return { start: date, end: date };
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const start = addDays(date, -((day + 6) % 7));
  return { start, end: addDays(start, 6) };
}

export function actionsInRange(items, start, end) {
  const byId = new Map(items.map(item => [item.id, item]));
  const entries = [];
  for (const item of items) {
    if (item.type !== 'action') continue;
    if (!item.recurrence) {
      if (item.dueDate && item.dueDate >= start && item.dueDate <= end) {
        entries.push({ item, occurrence: null, date: item.dueDate });
      }
      continue;
    }
    for (const occurrence of item.occurrences) {
      const date = dateInTimezone(occurrence.availableAt ?? occurrence.scheduledAt, item.recurrence.timezone);
      const periodEnd = occurrence.periodEnd
        ? [occurrence.periodEnd, byId.get(item.parentId)?.dueDate].filter(Boolean).sort()[0]
        : date;
      if (date <= end && periodEnd >= start) entries.push({ item, occurrence, date });
    }
  }
  if (start === end) {
    const week = actionDateRange(start, 'week');
    const included = new Set(entries.map(entry => entry.occurrence?.id).filter(Boolean));
    for (const item of items) {
      if (item.type !== 'action' || !item.recurrence) continue;
      const weeklyTarget = item.recurrence.unit === 'week_target';
      const weeklySchedule = item.recurrence.unit === 'week';
      if (!weeklyTarget && !weeklySchedule) continue;
      for (const occurrence of item.occurrences) {
        if (included.has(occurrence.id) || occurrence.completed || occurrence.skipped) continue;
        const date = dateInTimezone(occurrence.availableAt ?? occurrence.scheduledAt, item.recurrence.timezone);
        const periodEnd = occurrence.periodEnd
          ? [occurrence.periodEnd, byId.get(item.parentId)?.dueDate].filter(Boolean).sort()[0]
          : date;
        const overlapsWeek = date <= week.end && periodEnd >= week.start;
        const overdueThisWeek = weeklySchedule && date < start && date >= week.start;
        if ((weeklyTarget && overlapsWeek) || overdueThisWeek) {
          entries.push({ item, occurrence, date });
          included.add(occurrence.id);
        }
      }
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.item.title.localeCompare(b.item.title));
}

export function actionsUpTo(items, end) {
  const entries = actionsInRange(items, '0000-01-01', end);
  for (const item of items) {
    if (item.type === 'action' && !item.recurrence && item.startDate &&
        item.startDate <= end && item.dueDate && item.dueDate > end) {
      entries.push({ item, occurrence: null, date: item.dueDate });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.item.title.localeCompare(b.item.title));
}
