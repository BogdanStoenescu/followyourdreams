'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getPasswordErrors } from '../lib/password.js';
import { oneYearAfter } from '../lib/item-domain.js';
import AccountControls from './account-controls.js';
import Billing from './account/billing.js';
import Brand from './brand.js';
import Dashboard from './dashboard.js';
import TreeDashboard from './tree-dashboard.js';
import ActionsDashboard from './actions-dashboard.js';
import GoalsProgressDashboard from './goals-progress-dashboard.js';

const levels = ['dream', 'objective', 'goal', 'action'];
const plural = { dream: 'Dreams', objective: 'Objectives', goal: 'Goals', action: 'Actions' };

function itemPath(item) {
  return `/${item.type === 'dream' ? 'dreams' : 'items'}/${encodeURIComponent(item.id)}`;
}

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function recurrenceLabel(recurrence) {
  if (recurrence.unit === 'week_target' || recurrence.unit === 'month_target') {
    return `${recurrence.interval} per ${recurrence.unit === 'week_target' ? 'week' : 'month'}`;
  }
  return `Every ${recurrence.interval} ${recurrence.unit}${recurrence.interval === 1 ? '' : 's'}`;
}

function occurrenceLabel(occurrence, recurrence) {
  const date = new Intl.DateTimeFormat(undefined, { timeZone: recurrence.timezone, dateStyle: 'medium' });
  if (occurrence.periodEnd) {
    const end = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'medium' })
      .format(new Date(`${occurrence.periodEnd}T00:00:00Z`));
    return `${date.format(new Date(occurrence.scheduledAt))} – ${end} · Occurrence ${occurrence.occurrenceNumber}`;
  }
  return new Intl.DateTimeFormat(undefined, { timeZone: recurrence.timezone, dateStyle: 'medium', timeStyle: 'short' })
    .format(new Date(occurrence.scheduledAt));
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body
      ? { 'Content-Type': 'application/json', ...options.headers }
      : options.headers
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return result;
}

export default function Workspace({ initialDreamId = null, initialItemId = null, treeView = false, actionsView = false, goalsProgressView = false, category = null }) {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [membership, setMembership] = useState(null);
  const [currentId, setCurrentId] = useState(initialItemId ?? initialDreamId);
  const [editingId, setEditingId] = useState(null);
  const [creatingAction, setCreatingAction] = useState(false);
  const [actionParentId, setActionParentId] = useState('');
  const [authState, setAuthState] = useState('loading');
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [message, setMessage] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [editorMessage, setEditorMessage] = useState('');
  const [dreamLimitReached, setDreamLimitReached] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', dueDate: '', priority: 'medium', completed: false, skipped: false });
  const [recurrenceEnabled, setRecurrenceEnabled] = useState(false);
  const [recurrenceInterval, setRecurrenceInterval] = useState('1');
  const [recurrenceUnit, setRecurrenceUnit] = useState('day');
  const [dueTime, setDueTime] = useState('');
  const [dueTimezone, setDueTimezone] = useState('');
  const [reminderDays, setReminderDays] = useState('');
  const [occurrenceSaving, setOccurrenceSaving] = useState(false);
  const [occurrenceError, setOccurrenceError] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const dialog = useRef(null);

  async function refresh() {
    try {
      const [result, account] = await Promise.all([request('/api/items'), request('/api/auth/membership')]);
      setItems(result);
      setMembership(account.membership);
      setAuthState('signed-in');
      setMessage('');
    } catch (error) {
      if (error.status === 401) {
        setAuthState('signed-out');
        setItems([]);
        setMembership(null);
      } else {
        setAuthState('database-pending');
        setMessage(error.message);
      }
    }
  }

  useEffect(() => {
    async function initialize() {
      try {
        const session = await request('/api/auth/session');
        if (session.signedIn) {
          await refresh();
        } else {
          setAuthState('signed-out');
        }
      } catch (error) {
        setAuthState('error');
        setMessage(error.message);
      }
    }
    initialize();
  }, []);

  const activeParent = items.find(item => item.id === currentId) ?? null;
  const childType = activeParent ? levels[levels.indexOf(activeParent.type) + 1] : 'dream';
  const isCreatingDream = !editingId && !creatingAction && childType === 'dream';
  const atFreeDreamLimit = membership === 'free' && items.filter(item => item.type === 'dream').length >= 2;
  const showDreamUpgrade = isCreatingDream && (dreamLimitReached || atFreeDreamLimit);
  const editingItem = items.find(item => item.id === editingId);
  const editorType = editingId ? editingItem?.type : creatingAction ? 'action' : childType;
  const editorParent = creatingAction ? items.find(item => item.id === actionParentId) : activeParent;
  const goals = items.filter(item => item.type === 'goal');
  const childItems = items.filter(item => item.parentId === currentId);
  const flexibleTarget = ['week_target', 'month_target'].includes(recurrenceUnit);
  const canSetReminders = membership === 'paid' || membership === 'admin';
  const hasFlexibleOccurrences = (actionsView && items.some(item => ['week_target', 'month_target'].includes(item.recurrence?.unit))) ||
    childItems.some(item => ['week_target', 'month_target'].includes(item.recurrence?.unit)) ||
    (editingId && ['week_target', 'month_target'].includes(editingItem?.recurrence?.unit));
  useEffect(() => {
    if (!hasFlexibleOccurrences) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [hasFlexibleOccurrences]);
  const chain = [];
  for (let item = activeParent; item; item = items.find(candidate => candidate.id === item.parentId)) {
    chain.unshift(item);
  }
  const parentItem = chain.at(-2);

  async function signIn(event) {
    event.preventDefault();
    setMessage('');
    setAccountNotice('');
    const data = new FormData(event.currentTarget);
    const formElement = event.currentTarget;
    const password = data.get('password');
    const confirmation = data.get('confirmPassword');
    if (isSigningUp) {
      setSignupPassword(password);
      setConfirmPassword(confirmation);
      setPasswordSubmitted(true);
      if (getPasswordErrors(password).length || password !== confirmation) return;
    }
    try {
      const authResult = await request(`/api/auth/${isSigningUp ? 'signup' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify({
          email: data.get('email'),
          password,
          ...(isSigningUp ? { confirmPassword: confirmation } : {})
        })
      });
      formElement.reset();
      setSignupPassword('');
      setConfirmPassword('');
      setPasswordSubmitted(false);
      setShowPassword(false);
      if (isSigningUp && authResult.needsConfirmation) {
        router.push('/auth/check-email');
        return;
      }
      if (initialDreamId || initialItemId) {
        router.push('/');
        return;
      }
      await refresh();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function signOut() {
    try {
      await request('/api/auth/logout', { method: 'POST' });
      setCurrentId(null);
      setAuthState('signed-out');
      setItems([]);
      setMembership(null);
      if (initialDreamId || initialItemId) router.push('/');
    } catch (error) {
      setMessage(error.message);
    }
  }

  function accountDeleted(warning) {
    setItems([]);
    setMembership(null);
    setCurrentId(null);
    setIsSigningUp(false);
    setMessage('');
    setAccountNotice(warning || 'Your account has been deleted.');
    setAuthState('signed-out');
  }

  function openEditor(item = null, createAction = false) {
    setNow(Date.now());
    setEditingId(item?.id ?? null);
    setCreatingAction(createAction);
    if (createAction) setActionParentId(goals[0]?.id ?? '');
    setEditorMessage('');
    setDreamLimitReached(false);
    setForm({
      title: item?.title ?? '',
      description: item?.description ?? '',
      startDate: item?.type === 'action' && !item.recurrence ? item.startDate ?? '' : item?.startDate ?? localDate(),
      dueDate: item?.dueDate ?? '',
      priority: item?.priority ?? 'medium',
      completed: item?.completed ?? false,
      skipped: item?.skipped ?? false
    });
    setRecurrenceEnabled(!!item?.recurrence);
    setRecurrenceInterval(String(item?.recurrence?.interval ?? 1));
    setRecurrenceUnit(item?.recurrence?.unit ?? 'day');
    setDueTime(item?.dueTime ?? '');
    setDueTimezone(item?.dueTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    setReminderDays(item?.reminderDays ? String(item.reminderDays) : '');
    dialog.current?.showModal();
  }

  async function saveItem(event) {
    event.preventDefault();
    setEditorMessage('');
    const data = { ...form };
    const itemType = editorType;
    if (itemType === 'dream' && data.startDate < localDate() &&
        data.startDate !== editingItem?.startDate &&
        !window.confirm('Are you sure the start date is in the past?')) return;
    if (itemType === 'action') {
      data.dueTime = recurrenceEnabled ? null : dueTime || null;
      data.dueTimezone = recurrenceEnabled || !dueTime ? null : dueTimezone;
      data.reminderDays = reminderDays ? Number(reminderDays) : null;
      data.recurrence = recurrenceEnabled ? {
        interval: Number(recurrenceInterval),
        unit: recurrenceUnit,
        timezone: editingItem?.recurrence?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
      } : null;
      if (recurrenceEnabled) {
        delete data.completed;
        delete data.skipped;
        data.dueDate = null;
      }
      if (editingItem && (JSON.stringify(editingItem.recurrence) !== JSON.stringify(data.recurrence) ||
          (editingItem.recurrence && editingItem.startDate !== data.startDate)) &&
          !window.confirm('Changing recurrence or its start date removes occurrences outside the new schedule, including completed or skipped occurrences. Continue?')) return;
    }
    if (itemType === 'goal' && editingItem &&
        (editingItem.startDate !== data.startDate || editingItem.dueDate !== data.dueDate) &&
        items.some(item => item.parentId === editingId && item.recurrence) &&
        !window.confirm('Changing goal dates may adjust recurring action start dates and remove occurrences outside the new schedule, including completed or skipped occurrences. Continue?')) return;
    if (!editingId) {
      data.type = creatingAction ? 'action' : childType;
      data.parentId = creatingAction ? actionParentId || null : activeParent?.id ?? null;
      delete data.completed;
      delete data.skipped;
    } else if (items.find(item => item.id === editingId)?.type !== 'action') {
      delete data.completed;
      delete data.skipped;
    }
    try {
      await request(editingId ? `/api/items/${editingId}` : '/api/items', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(data)
      });
      dialog.current?.close();
      await refresh();
    } catch (error) {
      if (!editingId && itemType === 'dream' && error.message === 'Free accounts can have at most two dreams.') {
        setDreamLimitReached(true);
      } else {
        setEditorMessage(error.message);
      }
    }
  }

  function setDueDateOneYearLater() {
    try {
      const dueDate = oneYearAfter(form.startDate);
      setForm({ ...form, dueDate });
      setEditorMessage('');
    } catch (error) {
      if (error.name !== 'InputError') throw error;
      setEditorMessage(error.message);
    }
  }

  async function setOccurrenceStatus(itemId, occurrenceId, status, inEditor = false) {
    setEditorMessage('');
    setOccurrenceError(null);
    setOccurrenceSaving(true);
    try {
      await request(`/api/items/${itemId}/occurrences/${occurrenceId}`, {
        method: 'PATCH',
        body: JSON.stringify(status === 'not done' ? { skipped: true } : { completed: status === 'done' })
      });
      await refresh();
    } catch (error) {
      if (inEditor) setEditorMessage(error.message);
      else setOccurrenceError({ itemId, message: error.message });
    } finally {
      setOccurrenceSaving(false);
    }
  }

  async function setActionStatus(itemId, status) {
    setOccurrenceError(null);
    setOccurrenceSaving(true);
    try {
      await request(`/api/items/${encodeURIComponent(itemId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: status === 'done', skipped: status === 'not done' })
      });
      await refresh();
    } catch (error) {
      setOccurrenceError({ itemId, message: error.message });
    } finally {
      setOccurrenceSaving(false);
    }
  }

  async function deleteItem() {
    if (!window.confirm('Delete this item and all its descendants? This cannot be undone.')) return;
    try {
      await request(`/api/items/${editingId}`, { method: 'DELETE' });
      if (currentId === editingId) {
        const parentId = items.find(item => item.id === editingId)?.parentId ?? null;
        if (initialItemId) {
          dialog.current?.close();
          router.push(parentId ? `/items/${encodeURIComponent(parentId)}` : '/');
          return;
        }
        if (!parentId && initialDreamId) {
          dialog.current?.close();
          router.push('/');
          return;
        }
        setCurrentId(parentId);
      }
      dialog.current?.close();
      await refresh();
    } catch (error) {
      setEditorMessage(error.message);
    }
  }

  if (authState === 'loading') {
    return <main><p>Loading your workspace…</p></main>;
  }

  if (authState === 'error') {
    return (
      <>
        <header><Brand /></header>
        <main><p className="alert" role="alert">{message}</p></main>
      </>
    );
  }

  if (authState === 'database-pending') {
    return (
      <>
        <header>
          <Brand />
          <AccountControls request={request} onSignOut={signOut} onDeleted={accountDeleted} />
        </header>
        <main>
          <p className="alert" role="alert">{message}</p>
          <button onClick={refresh}>Retry</button>
        </main>
      </>
    );
  }

  return (
    <>
      <header>
        <Brand />
        {authState === 'signed-in' && (
          <div className="workspace-header-actions">
            <nav className="workspace-navigation" aria-label="Dashboard views">
              <Link href="/" aria-current={!treeView && !actionsView && !goalsProgressView && !initialDreamId && !initialItemId && !category ? 'page' : undefined}>Home</Link>
              <Link href="/actions" aria-current={actionsView ? 'page' : undefined}>Actions</Link>
              <Link href="/goals-progress" aria-current={goalsProgressView ? 'page' : undefined}>Goal progress</Link>
              <Link href="/tree" aria-current={treeView ? 'page' : undefined}>Tree view</Link>
            </nav>
            <AccountControls request={request} onSignOut={signOut} onDeleted={accountDeleted} />
          </div>
        )}
      </header>
      <main>
        {message && <p className="alert" role="alert">{message}</p>}
        {accountNotice && <p role="status">{accountNotice}</p>}
        {authState === 'signed-out' ? (
          <section className="welcome">
            <div className="intro"><h2>{isSigningUp ? 'Create your account' : 'Welcome back'}</h2><p>{isSigningUp ? 'Sign up to start turning your dreams into a plan.' : 'Sign in to turn your dreams into a plan.'}</p></div>
            <form className="panel narrow" onSubmit={signIn}>
              <label>Email <input name="email" type="email" autoComplete="email" required /></label>
              <label>
                Password
                <input key={isSigningUp ? 'signup' : 'login'} name="password" type={showPassword ? 'text' : 'password'}
                  autoComplete={isSigningUp ? 'new-password' : 'current-password'} required
                  onChange={event => { if (isSigningUp) setSignupPassword(event.target.value); }}
                  aria-describedby={isSigningUp ? 'password-requirements' : undefined}
                  aria-invalid={isSigningUp && (passwordSubmitted || !!signupPassword) && getPasswordErrors(signupPassword).length > 0} />
              </label>
              {isSigningUp && (
                <>
                  <div id="password-requirements" aria-live="polite">
                    {getPasswordErrors(signupPassword).length ? (
                      <ul className="password-requirements">
                        {getPasswordErrors(signupPassword).map(error => <li key={error}>{error}</li>)}
                      </ul>
                    ) : <p className="password-valid">Password meets the requirements.</p>}
                  </div>
                  <label>
                    Repeat password
                    <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
                      onChange={event => setConfirmPassword(event.target.value)}
                      aria-describedby="password-confirmation"
                      aria-invalid={(passwordSubmitted || !!confirmPassword) && signupPassword !== confirmPassword} />
                  </label>
                  <div id="password-confirmation" aria-live="polite">
                    {(passwordSubmitted || confirmPassword) && signupPassword !== confirmPassword &&
                      <p className="alert password-feedback">Passwords do not match.</p>}
                  </div>
                </>
              )}
              <label className="check">
                <input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} />
                Show password
              </label>
              {isSigningUp ? (
                <p className="signup-help">Already have an account? Sign in below or <Link href="/auth/forgot-password">reset your password</Link>.</p>
              ) : <Link href="/auth/forgot-password">Forgot password?</Link>}
              <button>{isSigningUp ? 'Create account' : 'Sign in'}</button>
              <button type="button" className="secondary" onClick={() => {
                setIsSigningUp(!isSigningUp);
                setShowPassword(false);
                setSignupPassword('');
                setConfirmPassword('');
                setPasswordSubmitted(false);
                setMessage('');
              }}>
                {isSigningUp ? 'I already have an account' : 'Create an account'}
              </button>
            </form>
            <div className="welcome-video">
              <p className="eyebrow">Crafting your dream into reality</p>
              <video controls playsInline preload="metadata" width="1920" height="1080" aria-label="Crafting your dream into reality">
                <source src="/crafting_your_dream_into_reality.mp4" type="video/mp4" />
                Your browser does not support video playback. <a href="/crafting_your_dream_into_reality.mp4">Download the video</a>.
              </video>
            </div>
          </section>
        ) : goalsProgressView ? (
          <GoalsProgressDashboard items={items} />
        ) : actionsView ? (
          <ActionsDashboard items={items} saving={occurrenceSaving} error={occurrenceError} now={now}
            occurrenceLabel={occurrenceLabel} onOccurrenceStatus={setOccurrenceStatus} onActionStatus={setActionStatus}
            onCreateAction={() => openEditor(null, true)} />
        ) : treeView ? (
          <TreeDashboard items={items} />
        ) : category ? (
          <section>
            <nav className="breadcrumbs" aria-label="Hierarchy">
              <Link className="breadcrumb" href="/">Dashboard</Link>
            </nav>
            <div className="section-heading">
              <div>
                <p className="eyebrow">Workspace overview</p>
                <h2>{plural[category]}</h2>
                <p>All your {plural[category].toLowerCase()} across your workspace.</p>
              </div>
            </div>
            {items.some(item => item.type === category) ? (
              <div className="cards">
                {items.filter(item => item.type === category).map(item => (
                  <Link key={item.id} href={`/items/${encodeURIComponent(item.id)}`} className="card dream-card">
                    <div className="card-top"><span className="eyebrow">{item.type}</span><span className={`badge ${item.status.replaceAll(' ', '-')}`}>{item.status}</span></div>
                    <h3>{item.title}</h3>
                    {item.description && <p className="description">{item.description}</p>}
                    <div className="dream-card-progress">
                      <progress max="100" value={item.progress} aria-label={`${item.title} progress`} />
                      <p className="meta">{Math.round(item.progress)}% complete{item.dueDate ? ` · Due ${item.dueDate}` : ''}</p>
                    </div>
                    <span className="dream-card-link">Open {item.type} <span aria-hidden="true">→</span></span>
                  </Link>
                ))}
              </div>
            ) : <p className="empty">No {plural[category].toLowerCase()} yet.</p>}
          </section>
        ) : !initialDreamId && !initialItemId ? (
          <Dashboard items={items} onAddDream={() => openEditor()} />
        ) : !activeParent ? (
          <section>
            <h2>{initialItemId ? 'Item not found' : 'Dream not found'}</h2>
            <p>This {initialItemId ? 'item' : 'dream'} may have been deleted or is not available in your account.</p>
            <Link href="/">Back to dashboard</Link>
          </section>
        ) : (
          <section>
            <nav className="breadcrumbs" aria-label="Hierarchy">
              <Link className="breadcrumb" href="/">Dashboard</Link>
              {chain.map(item => item.id === activeParent.id
                ? <span key={item.id} className="breadcrumb" aria-current="page">{item.title}</span>
                : <Link key={item.id} className="breadcrumb" href={itemPath(item)}>{item.title}</Link>)}
            </nav>
            {parentItem && <Link className="parent-link" href={itemPath(parentItem)}>← Back to {parentItem.type}: {parentItem.title}</Link>}
            <div className="current-item">
              <div className="current-item-heading">
                <div>
                  <p className="eyebrow">Current {activeParent.type}</p>
                  <h2>{activeParent.title}</h2>
                  <p>{activeParent.description || `Build your ${activeParent.type} one step at a time.`}</p>
                </div>
                <button className="secondary" aria-label={`Edit ${activeParent.type}: ${activeParent.title}`} onClick={() => openEditor(activeParent)}>Edit {activeParent.type}</button>
              </div>
              <div className="summary">
                <span className={`badge ${activeParent.status.replaceAll(' ', '-')}`}>{activeParent.status}</span>
                <span>{Math.round(activeParent.progress)}% complete</span>
              </div>
            </div>
            {childType && (
              <section className="children-section" aria-labelledby="children-heading">
                <div className="children-heading">
                  <div>
                    <p className="eyebrow">Inside this {activeParent.type}</p>
                    <h3 id="children-heading">{plural[childType]}</h3>
                    <p>{childItems.length} {childItems.length === 1 ? childType : plural[childType].toLowerCase()}</p>
                  </div>
                  <button onClick={() => openEditor()}>Add {childType}</button>
                </div>
                <div className="cards">
                  {childItems.map(item => (
                    <article key={item.id} className="card linked-card">
                      <Link className="card-content-link" href={itemPath(item)} aria-label={`Open ${item.type}: ${item.title}`}>
                        <div className="card-top"><span className="eyebrow">{item.type}</span><span className={`badge ${item.status.replaceAll(' ', '-')}`}>{item.status}</span></div>
                        <h3>{item.title}</h3>
                        {item.description && <p className="description">{item.description}</p>}
                        <progress max="100" value={item.progress} aria-label={`${item.title} progress`} />
                        <p className="meta">{Math.round(item.progress)}% complete{item.dueDate ? ` · Due ${item.dueDate}${item.dueTime ? ` ${item.dueTime} (${item.dueTimezone})` : ''}` : ''}{item.recurrence ? ` · ${recurrenceLabel(item.recurrence)}` : ''}</p>
                      </Link>
                      {item.recurrence && (
                        <div className="card-occurrences">
                          <h4>Next pending occurrences</h4>
                          {item.occurrences.filter(occurrence => !occurrence.completed && !occurrence.skipped).slice(0, 3).map(occurrence => (
                            <label key={occurrence.id}>
                              <span>{occurrenceLabel(occurrence, item.recurrence)}{occurrence.availableAt && new Date(occurrence.availableAt).getTime() > now && ' (available when period starts)'}</span>
                              <select aria-label={`Status for ${occurrenceLabel(occurrence, item.recurrence)}`} value="active"
                                disabled={occurrenceSaving || (occurrence.availableAt && new Date(occurrence.availableAt).getTime() > now)}
                                onChange={event => setOccurrenceStatus(item.id, occurrence.id, event.target.value)}>
                                <option value="active">Active</option><option value="done">Done</option><option value="not done">Not done</option>
                              </select>
                            </label>
                          ))}
                          {!item.occurrences.some(occurrence => !occurrence.completed && !occurrence.skipped) && <p className="meta">No pending occurrences.</p>}
                          {occurrenceError?.itemId === item.id && <p className="alert" role="alert">{occurrenceError.message}</p>}
                        </div>
                      )}
                      <div className="card-actions">
                        {item.type !== 'action' && <Link className="card-view-link" href={itemPath(item)}>View {plural[levels[levels.indexOf(item.type) + 1]].toLowerCase()}</Link>}
                        <button className="secondary" aria-label={`Edit ${item.type}: ${item.title}`} onClick={() => openEditor(item)}>{item.type === 'action' ? 'Edit' : `Edit ${item.type}`}</button>
                      </div>
                    </article>
                  ))}
                  {!childItems.length &&
                    <p className="empty">No {plural[childType].toLowerCase()} yet. Add one to get started.</p>}
                </div>
              </section>
            )}
          </section>
        )}
      </main>
      <dialog ref={dialog} aria-labelledby="item-editor-heading" aria-describedby={editingItem || activeParent || creatingAction ? 'item-editor-context' : undefined}>
        <div className="dialog-heading">
          <div>
            <h2 id="item-editor-heading">{editingId ? `Edit ${editorType}` : `Add ${creatingAction ? 'action' : childType}`}</h2>
            {editingItem ? <p id="item-editor-context" className="dialog-context">{editingItem.title}</p> :
              (creatingAction || activeParent) && <p id="item-editor-context" className="dialog-context">
                {creatingAction ? 'Choose a goal for this action.' : `Inside ${activeParent.type}: ${activeParent.title}`}
              </p>}
          </div>
          <button className="secondary" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {showDreamUpgrade ? (
          <section className="dream-upgrade">
            <p role="status">The Free plan includes up to two dreams. Choose a plan to add another.</p>
            <Billing />
          </section>
        ) : (
          <>
            {editorMessage && <p className="alert" role="alert">{editorMessage}</p>}
            {creatingAction && (goals.length ? (
              <label>Goal
                <select required value={actionParentId} onChange={event => setActionParentId(event.target.value)}>
                  <option value="">Choose a goal</option>
                  {goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
              </label>
            ) : <p className="meta">Create a goal on your <Link href="/">dashboard</Link> before adding an action.</p>)}
            <form onSubmit={saveItem}>
              <label>Title <input maxLength="200" required value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
              <label>Description <textarea maxLength="5000" rows="3" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
              <label>Start date <input type="date" required={editorType !== 'action' || recurrenceEnabled}
                min={editorType === 'action' && recurrenceEnabled ? (editingItem ? items.find(item => item.id === editingItem.parentId) : editorParent)?.startDate ?? undefined : undefined}
                max={editorType === 'action' && recurrenceEnabled ? (editingItem ? items.find(item => item.id === editingItem.parentId) : editorParent)?.dueDate ?? undefined : undefined}
                value={form.startDate ?? ''} onChange={event => setForm({ ...form, startDate: event.target.value })} /></label>
              {editorType === 'action' && (
                <>
                  <label className="check"><input type="checkbox" checked={recurrenceEnabled} onChange={event => setRecurrenceEnabled(event.target.checked)} /> Recurring action</label>
                  {recurrenceEnabled && (
                    <>
                      <div className="form-row">
                        <label>{flexibleTarget ? 'Number of occurrences' : 'Repeat every'} <input type="number" min="1" max="100000" step="1" required value={recurrenceInterval} onChange={event => setRecurrenceInterval(event.target.value)} /></label>
                        <label>Schedule <select value={recurrenceUnit} onChange={event => setRecurrenceUnit(event.target.value)}><option value="hour">Hours</option><option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option><option value="week_target">Times per week (flexible)</option><option value="month_target">Times per month (flexible)</option></select></label>
                      </div>
                      <p className="meta">{flexibleTarget ? 'Complete occurrences on any day within each period after the action starts. Partial periods are prorated and rounded up; weeks start Monday.' : 'Occurrences start at midnight on the action start date and continue through the goal due date.'} Timezone: {editingItem?.recurrence?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
                    </>
                  )}
                </>
              )}
              <div className="form-row">
                {!(editorType === 'action' && recurrenceEnabled) && <div className="due-date-field">
                  <label>Due date <input type="date" required={editorType === 'dream' || (!!editingId && (editorType !== 'action' || !!dueTime || !!reminderDays))} value={form.dueDate} onChange={event => setForm({ ...form, dueDate: event.target.value })} />
                    {!editingId && editorType !== 'dream' && <span className="meta">Leave blank to use the parent&apos;s due date.</span>}
                  </label>
                  <button type="button" className="secondary" onClick={setDueDateOneYearLater}>Set due date one year after start</button>
                </div>}
                <label>Priority <select value={form.priority} onChange={event => setForm({ ...form, priority: event.target.value })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
              </div>
              {editorType === 'action' && (
                <>
                  {!recurrenceEnabled && (
                    <label>Due time (optional) <input type="time" required={!!reminderDays} value={dueTime} onChange={event => setDueTime(event.target.value)} />
                      <span className="meta">Timezone: {dueTimezone}</span>
                    </label>
                  )}
                  <label>Email reminder
                    <select value={reminderDays} onChange={event => setReminderDays(event.target.value)}>
                      <option value="">None</option>
                      <option value="1" disabled={!canSetReminders || (recurrenceEnabled && flexibleTarget)}>1 day before</option>
                      <option value="7" disabled={!canSetReminders || (recurrenceEnabled && flexibleTarget)}>1 week before</option>
                    </select>
                  </label>
                  {!canSetReminders && <p className="meta">Reminders are available to paid and admin accounts.{editingItem?.reminderDays ? ' This reminder is paused until your membership is upgraded.' : ''}</p>}
                  {recurrenceEnabled && flexibleTarget && <p className="meta">Reminders are not available for flexible weekly or monthly targets. Select None to save.</p>}
                  {recurrenceEnabled && !flexibleTarget && <p className="meta">A separate email is sent before each pending occurrence.</p>}
                </>
              )}
              {editingId && editorType === 'action' && !recurrenceEnabled &&
                <label>Status
                  <select value={form.completed ? 'done' : form.skipped ? 'not done' : 'active'}
                    onChange={event => setForm({ ...form, completed: event.target.value === 'done', skipped: event.target.value === 'not done' })}>
                    <option value="active">Active</option><option value="done">Done</option><option value="not done">Not done</option>
                  </select>
                </label>}
              <button disabled={creatingAction && !actionParentId}>Save details</button>
            </form>
            {editingItem?.recurrence && (
              <section className="editor-section">
                <h3>Occurrences</h3>
                <p>Set the status of each occurrence separately. Dates and times are shown in {editingItem.recurrence.timezone}.</p>
                <div className="occurrence-list">
                  {editingItem.occurrences.map(occurrence => (
                    <label key={occurrence.id}>
                      <span>{occurrenceLabel(occurrence, editingItem.recurrence)}</span>
                      <select value={occurrence.completed ? 'done' : occurrence.skipped ? 'not done' : 'active'}
                        disabled={occurrenceSaving || (!occurrence.completed && !occurrence.skipped && occurrence.availableAt && new Date(occurrence.availableAt).getTime() > now)}
                        onChange={event => setOccurrenceStatus(editingItem.id, occurrence.id, event.target.value, true)}>
                        <option value="active">Active</option><option value="done">Done</option><option value="not done">Not done</option>
                      </select>
                    </label>
                  ))}
                </div>
              </section>
            )}
            {editingId && <button className="danger" onClick={deleteItem}>Delete item</button>}
          </>
        )}
      </dialog>
    </>
  );
}
