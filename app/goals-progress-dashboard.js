import Link from 'next/link';
import { actionStatusByGoal } from '../lib/goal-progress.js';

export default function GoalsProgressDashboard({ items }) {
  const goals = items.filter(item => item.type === 'goal');
  const byId = new Map(items.map(item => [item.id, item]));
  const statuses = actionStatusByGoal(items);

  return (
    <section>
      <nav className="breadcrumbs" aria-label="Hierarchy">
        <Link className="breadcrumb" href="/">Dashboard</Link>
      </nav>
      <div className="section-heading">
        <div>
          <p className="eyebrow">Your goals</p>
          <h2>Goal progress</h2>
          <p>Track each goal's completed percentage and current status.</p>
          <p className="meta">The action breakdown counts each one-time action and each recurring occurrence, including future occurrences. It may differ from goal progress, which weights actions equally.</p>
        </div>
      </div>
      {goals.length ? (
        <div className="cards">
          {goals.map(goal => {
            const objective = byId.get(goal.parentId);
            const summary = statuses.get(goal.id);
            const segments = [
              { key: 'active', label: 'Active', count: summary.active },
              { key: 'done', label: 'Done', count: summary.done },
              { key: 'not-done', label: 'Not done', count: summary.notDone }
            ];
            return (
              <Link key={goal.id} href={`/items/${encodeURIComponent(goal.id)}`} className="card dream-card">
                <div className="card-top">
                  <span className="eyebrow">Goal</span>
                  <span className={`badge ${goal.status.replaceAll(' ', '-')}`}>{goal.status}</span>
                </div>
                <h3>{goal.title}</h3>
                {objective && <p className="meta">Objective: {objective.title}</p>}
                <div className="dream-card-progress">
                  <progress max="100" value={goal.progress} aria-label={`${goal.title} progress`} />
                  <p className="meta">{Math.round(goal.progress)}% complete</p>
                </div>
                <div className="goal-status-breakdown">
                  <h4>Action status breakdown</h4>
                  {summary.total ? (
                    <>
                      <div className="goal-status-bar" aria-hidden="true">
                        {segments.map(segment => (
                          <span key={segment.key} className={segment.key} style={{ width: `${100 * segment.count / summary.total}%` }} />
                        ))}
                      </div>
                      <ul className="goal-status-legend">
                        {segments.map(segment => (
                          <li key={segment.key}>
                            <span className={`goal-status-swatch ${segment.key}`} aria-hidden="true" />
                            {segment.label}: {Math.round(1000 * segment.count / summary.total) / 10}% ({segment.count})
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : <p className="meta">No actions or recurring occurrences to report yet.</p>}
                </div>
                <span className="dream-card-link">Open goal <span aria-hidden="true">→</span></span>
              </Link>
            );
          })}
        </div>
      ) : <p className="empty">No goals yet.</p>}
    </section>
  );
}
