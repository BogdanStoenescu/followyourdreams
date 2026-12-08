'use client';

import Link from 'next/link';
import { summarizeItems } from '../lib/item-domain.js';

const categories = [
  { type: 'dream', label: 'Dreams' },
  { type: 'objective', label: 'Objectives' },
  { type: 'goal', label: 'Goals' },
  { type: 'action', label: 'Actions' }
];

export default function Dashboard({ items, onAddDream }) {
  const summary = summarizeItems(items);
  const dreams = items.filter(item => item.type === 'dream');

  return (
    <section className="dashboard">
      <div className="dashboard-hero">
        <div className="dashboard-intro">
          <p className="eyebrow">Your dashboard</p>
          <h2>Your dreams, in motion</h2>
          <p>See the big picture, then choose a dream to explore your plan.</p>
        </div>
        <div className="dashboard-video">
          <p className="eyebrow">What is a dream?</p>
          <video controls playsInline preload="metadata" width="1920" height="1080" aria-label="What is a dream?">
            <source src="/what_is_a_dream.mp4" type="video/mp4" />
            Your browser does not support video playback. <a href="/what_is_a_dream.mp4">Download the video</a>.
          </video>
        </div>
      </div>
      <div className="dashboard-stats" aria-label="Workspace overview">
        {categories.map(({ type, label }) => (
          <Link className="dashboard-stat" href={`/categories/${type}`} key={type}>
            <p>{label}</p>
            <strong>{summary[type].total}</strong>
            <span>{summary[type].done} done</span>
          </Link>
        ))}
      </div>
      <div className="section-heading dashboard-dreams-heading">
        <div>
          <p className="eyebrow">Where it begins</p>
          <h2>Your dreams</h2>
          <p>Choose a dream to see its objectives, goals and actions.</p>
        </div>
        <button type="button" onClick={onAddDream}>Add dream</button>
      </div>
      {dreams.length ? (
        <div className="cards">
          {dreams.map(dream => (
            <Link key={dream.id} href={`/dreams/${encodeURIComponent(dream.id)}`} className="card dream-card">
              <div className="card-top"><span className="eyebrow">Dream</span><span className={`badge ${dream.status}`}>{dream.status}</span></div>
              <h3>{dream.title}</h3>
              {dream.description && <p className="description">{dream.description}</p>}
              <div className="dream-card-progress">
                <progress max="100" value={dream.progress} aria-label={`${dream.title} progress`} />
                <p className="meta">{Math.round(dream.progress)}% complete{dream.dueDate ? ` · Due ${dream.dueDate}` : ''}</p>
              </div>
              <span className="dream-card-link">Explore dream <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty dashboard-empty">
          <h3>Every plan starts with a dream.</h3>
          <p>Add your first dream, then break it down into objectives, goals and actions.</p>
          <button type="button" onClick={onAddDream}>Add your first dream</button>
        </div>
      )}
    </section>
  );
}
