'use client';

import Link from 'next/link';
import { useState } from 'react';

function TreeNode({ item, childrenByParent, collapsed, onToggle }) {
  const children = childrenByParent.get(item.id) ?? [];
  const expanded = !collapsed.has(item.id);
  const content = (
    <>
      <span className="tree-node-top"><span className="eyebrow">{item.type}</span><span className={`badge ${item.status}`}>{item.status}</span></span>
      <strong className="tree-node-title">{item.title}</strong>
      <span className="tree-node-progress">{Math.round(item.progress)}% complete</span>
      {children.length > 0 && <span className="tree-node-toggle">{expanded ? '−' : '+'} {children.length} {children.length === 1 ? 'child' : 'children'}</span>}
    </>
  );

  return (
    <li>
      {children.length ? (
        <button type="button" className="tree-node" aria-expanded={expanded} onClick={() => onToggle(item.id)}>
          {content}
        </button>
      ) : <div className="tree-node">{content}</div>}
      {children.length > 0 && expanded && (
        <ul>
          {children.map(child => <TreeNode key={child.id} item={child} childrenByParent={childrenByParent} collapsed={collapsed} onToggle={onToggle} />)}
        </ul>
      )}
    </li>
  );
}

export default function TreeDashboard({ items }) {
  const [collapsed, setCollapsed] = useState(() => new Set());
  const childrenByParent = new Map();
  for (const item of items) {
    if (!childrenByParent.has(item.parentId)) childrenByParent.set(item.parentId, []);
    childrenByParent.get(item.parentId).push(item);
  }
  const dreams = items.filter(item => item.type === 'dream');

  function toggle(id) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="tree-dashboard">
      <div className="dashboard-intro">
        <p className="eyebrow">Tree view</p>
        <h2>Your dreams, connected</h2>
        <p>See how your dreams connect to objectives, goals and actions. Select a box to collapse or expand its branch.</p>
      </div>
      {dreams.length ? (
        <div className="tree-scroll" role="region" aria-label="Dream hierarchy diagram" tabIndex={0}>
          <ul className="tree-roots">
            {dreams.map(dream => <TreeNode key={dream.id} item={dream} childrenByParent={childrenByParent} collapsed={collapsed} onToggle={toggle} />)}
          </ul>
        </div>
      ) : (
        <div className="empty">
          <h3>No dreams to show yet.</h3>
          <p>Add a dream on the overview to start building your tree.</p>
          <Link href="/">Go to overview</Link>
        </div>
      )}
    </section>
  );
}
