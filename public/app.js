const levels = ['dream', 'objective', 'goal', 'action'];
const plural = { dream: 'Dreams', objective: 'Objectives', goal: 'Goals', action: 'Actions' };
const $ = selector => document.querySelector(selector);
let items = [];
let currentId = null;
let editingId = null;

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : {}
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function showMessage(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

function node(tag, content, className) {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  if (className) element.className = className;
  return element;
}

function showLogin() {
  $('#login').hidden = false;
  $('#workspace').hidden = true;
  $('#logout').hidden = true;
}

async function refresh() {
  try {
    items = await request('/api/items');
    $('#login').hidden = true;
    $('#workspace').hidden = false;
    $('#logout').hidden = false;
    render();
  } catch (error) {
    if (error.message === 'Sign in required') showLogin();
    else showMessage($('#message'), error.message);
  }
}

function render() {
  const parent = items.find(item => item.id === currentId);
  if (currentId && !parent) currentId = null;
  const activeParent = items.find(item => item.id === currentId);
  const childType = activeParent ? levels[levels.indexOf(activeParent.type) + 1] : 'dream';
  const breadcrumbs = $('#breadcrumbs');
  breadcrumbs.replaceChildren();
  const chain = [];
  for (let item = activeParent; item; item = items.find(candidate => candidate.id === item.parentId)) chain.unshift(item);
  for (const [label, id] of [['Dashboard', null], ...chain.map(item => [item.title, item.id])]) {
    const button = node('button', label, 'breadcrumb');
    button.addEventListener('click', () => { currentId = id; render(); });
    breadcrumbs.append(button);
  }
  $('#section-label').textContent = activeParent ? activeParent.type : 'YOUR DASHBOARD';
  $('#section-title').textContent = activeParent ? activeParent.title : 'Your dreams, in motion';
  $('#section-description').textContent = activeParent
    ? activeParent.description || `Build your ${activeParent.type} one step at a time.`
    : 'Start with a dream, then break it down into objectives, goals and actions.';
  $('#add-item').hidden = !childType;
  if (childType) $('#add-item').textContent = `Add ${childType}`;
  const summary = $('#summary');
  summary.replaceChildren();
  if (activeParent) {
    summary.append(node('span', activeParent.status, `badge ${activeParent.status}`));
    summary.append(node('span', `${Math.round(activeParent.progress)}% complete`));
    const edit = node('button', 'Edit details', 'secondary');
    edit.addEventListener('click', () => openEditor(activeParent));
    summary.append(edit);
  }
  const container = $('#items');
  container.replaceChildren();
  const visible = items.filter(item => item.parentId === currentId);
  if (!visible.length && childType) {
    container.append(node('p', `No ${plural[childType].toLowerCase()} yet. Add one to get started.`, 'empty'));
  }
  for (const item of visible) {
    const card = node('article', undefined, 'card');
    const top = node('div', undefined, 'card-top');
    top.append(node('span', item.type, 'eyebrow'), node('span', item.status, `badge ${item.status}`));
    card.append(top, node('h3', item.title));
    if (item.description) card.append(node('p', item.description, 'description'));
    const progress = document.createElement('progress');
    progress.max = 100;
    progress.value = item.progress;
    progress.setAttribute('aria-label', `${item.title} progress`);
    card.append(progress, node('p', `${Math.round(item.progress)}% complete${item.dueDate ? ` · Due ${item.dueDate}` : ''}`, 'meta'));
    const actions = node('div', undefined, 'card-actions');
    if (item.type !== 'action') {
      const open = node('button', `View ${plural[levels[levels.indexOf(item.type) + 1]].toLowerCase()}`);
      open.addEventListener('click', () => { currentId = item.id; render(); });
      actions.append(open);
    }
    const edit = node('button', item.type === 'action' ? 'Update action' : 'Edit', 'secondary');
    edit.addEventListener('click', () => openEditor(item));
    actions.append(edit);
    card.append(actions);
    container.append(card);
  }
}

function openEditor(item = null) {
  editingId = item?.id ?? null;
  const parent = items.find(entry => entry.id === currentId);
  const type = item?.type ?? (parent ? levels[levels.indexOf(parent.type) + 1] : 'dream');
  $('#editor-title').textContent = `${item ? 'Edit' : 'Add'} ${type}`;
  showMessage($('#editor-message'));
  const form = $('#item-form');
  form.reset();
  form.elements.title.value = item?.title ?? '';
  form.elements.description.value = item?.description ?? '';
  form.elements.dueDate.value = item?.dueDate ?? '';
  form.elements.priority.value = item?.priority ?? 'medium';
  form.elements.completed.checked = item?.completed ?? false;
  $('#completed-label').hidden = !item || type !== 'action';
  $('#delete-item').hidden = !item;
  $('#dependency-section').hidden = !item;
  const dependencies = $('#dependencies');
  dependencies.replaceChildren();
  if (item) {
    const candidates = items.filter(candidate => candidate.id !== item.id);
    if (!candidates.length) dependencies.append(node('p', 'No other items available.', 'meta'));
    for (const candidate of candidates) {
      const label = node('label', undefined, 'check');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.name = 'dependency';
      checkbox.value = candidate.id;
      checkbox.checked = item.dependencies.includes(candidate.id);
      label.append(checkbox, document.createTextNode(`${candidate.title} (${candidate.type}, ${candidate.status})`));
      dependencies.append(label);
    }
  }
  $('#editor').showModal();
}

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  showMessage($('#message'));
  const form = event.currentTarget;
  const data = new FormData(form);
  try {
    await request('/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(data)) });
    form.reset();
    await refresh();
  } catch (error) { showMessage($('#message'), error.message); }
});

$('#logout').addEventListener('click', async () => {
  try {
    await request('/api/logout', { method: 'POST' });
    items = [];
    currentId = null;
    showLogin();
  } catch (error) { showMessage($('#message'), error.message); }
});

$('#add-item').addEventListener('click', () => openEditor());
$('#close-editor').addEventListener('click', () => $('#editor').close());

$('#item-form').addEventListener('submit', async event => {
  event.preventDefault();
  showMessage($('#editor-message'));
  const form = event.currentTarget;
  const data = {
    title: form.elements.title.value, description: form.elements.description.value,
    dueDate: form.elements.dueDate.value, priority: form.elements.priority.value
  };
  if (editingId && !$('#completed-label').hidden) data.completed = form.elements.completed.checked;
  if (!editingId) {
    const parent = items.find(item => item.id === currentId);
    data.type = parent ? levels[levels.indexOf(parent.type) + 1] : 'dream';
    data.parentId = parent?.id ?? null;
  }
  try {
    await request(editingId ? `/api/items/${editingId}` : '/api/items', {
      method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(data)
    });
    $('#editor').close();
    await refresh();
  } catch (error) { showMessage($('#editor-message'), error.message); }
});

$('#dependency-form').addEventListener('submit', async event => {
  event.preventDefault();
  showMessage($('#editor-message'));
  const ids = new FormData(event.currentTarget).getAll('dependency');
  try {
    await request(`/api/items/${editingId}/dependencies`, { method: 'PUT', body: JSON.stringify({ ids }) });
    $('#editor').close();
    await refresh();
  } catch (error) { showMessage($('#editor-message'), error.message); }
});

$('#delete-item').addEventListener('click', async () => {
  if (!confirm('Delete this item and all its descendants? This cannot be undone.')) return;
  try {
    await request(`/api/items/${editingId}`, { method: 'DELETE' });
    if (currentId === editingId) currentId = items.find(item => item.id === editingId)?.parentId ?? null;
    $('#editor').close();
    await refresh();
  } catch (error) { showMessage($('#editor-message'), error.message); }
});

refresh();
