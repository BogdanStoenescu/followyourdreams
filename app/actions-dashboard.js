'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { actionsUpTo } from '../lib/action-dashboard.js';

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function ActionsDashboard({ items, saving, error, now, occurrenceLabel, onOccurrenceStatus, onActionStatus, onCreateAction }) {
  const [date, setDate] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [showNotDone, setShowNotDone] = useState(false);
  useEffect(() => setDate(today()), []);

  const entries = (date ? actionsUpTo(items, date) : []).filter(({ item, occurrence }) => {
    const target = occurrence ?? item;
    if (target.completed) return showDone;
    if (target.skipped) return showNotDone;
    return true;
  });
  const byId = new Map(items.map(item => [item.id, item]));

  return (
    <section className="actions-dashboard">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Your actions</p>
          <h2>Focus on what matters</h2>
          <p>Update scheduled actions without navigating your plan.</p>
        </div>
        <button type="button" onClick={onCreateAction}>Create action</button>
      </div>
      <div className="action-filters">
        <label>Date <input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        <button type="button" className="secondary" onClick={() => setDate(today())}>Today</button>
        <button type="button" className={showDone ? '' : 'secondary'} aria-pressed={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide done' : 'Show done'}</button>
        <button type="button" className={showNotDone ? '' : 'secondary'} aria-pressed={showNotDone} onClick={() => setShowNotDone(!showNotDone)}>{showNotDone ? 'Hide not done' : 'Show not done'}</button>
      </div>
      <p className="meta">Showing active actions started or due by {date}. Recurring dates use the action&apos;s saved timezone, and flexible targets belong to their entire period. One-time actions without a start date appear on their due date.</p>
      {error && <p className="alert" role="alert">{error.message}</p>}
      {date && (entries.length ? (
        <div className="action-list">
          {entries.map(({ item, occurrence }) => {
            const goal = byId.get(item.parentId);
            const unavailable = occurrence?.availableAt && new Date(occurrence.availableAt).getTime() > now &&
              !occurrence.completed && !occurrence.skipped;
            return (
              <article className="action-row" key={occurrence?.id ?? item.id}>
                <div>
                  <Link href={`/items/${encodeURIComponent(item.id)}`} className="action-title">{item.title}</Link>
                  {goal && <p className="meta">Goal: {goal.title}</p>}
                  <p className="meta">{occurrence ? `${occurrenceLabel(occurrence, item.recurrence)} (${item.recurrence.timezone})` : `Due ${item.dueDate}${item.dueTime ? ` ${item.dueTime} (${item.dueTimezone})` : ''}`}{unavailable ? ' · Available when period starts' : ''}</p>
                </div>
                <label>Status
                  <select aria-label={`Status for ${item.title}${occurrence ? `, ${occurrenceLabel(occurrence, item.recurrence)}` : ''}`}
                    value={(occurrence ?? item).completed ? 'done' : (occurrence ?? item).skipped ? 'not done' : 'active'}
                    disabled={saving || unavailable}
                    onChange={event => occurrence
                      ? onOccurrenceStatus(item.id, occurrence.id, event.target.value)
                      : onActionStatus(item.id, event.target.value)}>
                    <option value="active">Active</option><option value="done">Done</option><option value="not done">Not done</option>
                  </select>
                </label>
              </article>
            );
          })}
        </div>
      ) : <p className="empty">No actions started or due by this date.</p>)}
    </section>
  );
}
