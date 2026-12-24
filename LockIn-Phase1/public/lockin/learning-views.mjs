import { SUBJECTS, STUDY } from './domain.mjs';
import { PATTERNS, STATUSES, topicGroups, catalogItems, dueRevisions, learningProgress, revisionBudget, validResourceUrl } from './learning.mjs';
import { e, button } from './views.mjs';

const labels = { 'not-started': 'Not started', 'in-progress': 'In progress', completed: 'Completed' };
const option = (value, label, selected) => `<option value="${e(value)}" ${value === selected ? 'selected' : ''}>${e(label)}</option>`;
const field = (label, html) => `<label class="field"><span>${e(label)}</span>${html.replace('<select ', `<select aria-label="${e(label)}" `)}</label>`;
const input = (name, value = '', attrs = '') => `<input name="${name}" value="${e(value ?? '')}" ${attrs}>`;
const select = (name, values, chosen) => `<select name="${name}">${values.map(value => option(Array.isArray(value) ? value[0] : value, Array.isArray(value) ? value[1] : value, chosen)).join('')}</select>`;
const notes = value => field('Notes', `<textarea name="notes" maxlength="4000">${e(value ?? '')}</textarea>`);
const empty = text => `<p class="empty">${e(text)}</p>`;
const keyFor = row => row.id ?? row.topic_key;
const link = (url, text = 'Open resource') => validResourceUrl(url) ? `<a class="btn" href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(text)}</a>` : '';
const progress = p => `<span class="learning-count">${p.completed} / ${p.total} completed</span><progress value="${p.completed}" max="${p.total || 1}" aria-label="Learning completion"></progress>`;
const panel = (title, contents, className = '') => `<section class="panel learning-panel ${className}"><h2>${e(title)}</h2>${contents}</section>`;
function warning(state) {
  return state.learningError ? `<div class="message error" role="alert">Learning storage is unavailable. Your planner remains available. ${e(state.learningError)} ${button('Retry', 'learning-retry')}</div>` : '';
}
function filters(state, resource = false) {
  const filter = state.learningFilter;
  return `<form class="learning-filters" data-form="learning-filter">${field('Search', input('query', filter.query, 'type=search maxlength=160'))}${resource || state.page === 'revisions' ? field('Subject', select('subject', [['all', 'All subjects'], ...STUDY.map(key => [key, SUBJECTS[key]])], filter.subject)) : ''}${resource ? '' : field('Progress filter', select('status', [['all', 'All progress'], ...STATUSES.map(s => [s, labels[s]])], filter.status))}<button class="btn" type="submit">Apply filters</button></form>`;
}
function matches(row, filter) {
  return (filter.subject === 'all' || row.subject === filter.subject) && (filter.status === 'all' || row.status === filter.status) &&
    `${row.title} ${row.group_name ?? ''} ${row.notes ?? ''}`.toLowerCase().includes(filter.query.toLowerCase());
}
function itemCard(row, state, revision = false) {
  const due = row.next_review && row.next_review <= state.today;
  const late = row.next_review && row.next_review < state.today;
  return `<article class="learning-card"><div class="learning-card-title">${row.kind !== 'problem' && !revision ? `<input type="checkbox" class="check" data-control="learning-check" data-key="${e(keyFor(row))}" aria-label="Complete ${e(row.title)}" ${row.status === 'completed' ? 'checked' : ''} ${state.learningError ? 'disabled' : ''}>` : ''}<h3>${e(row.title)}</h3></div><p class="muted">${e(SUBJECTS[row.subject])} · ${e(row.group_name)}${row.difficulty ? ' · ' + e(row.difficulty) : ''}${row.kind === 'custom' ? ' · Your topic' : ''}</p><p>${e(labels[row.status])} · Confidence ${row.confidence}/5${row.confidence === 0 ? ' (unrated)' : ''}</p>${row.notes ? `<p class="learning-notes">${e(row.notes)}</p>` : ''}<p class="${late ? 'warn' : 'muted'}">${row.next_review ? `${late ? 'Overdue' : due ? 'Due today' : 'Next revision'}: ${e(row.next_review)} · ${row.minutes} min · Step ${row.review_stage + 1}/5` : row.review_stage === 5 ? 'Revision cycle complete' : 'No revision scheduled'}</p><div class="learning-actions">${button('Edit ' + row.title, 'learning-edit', { key: keyFor(row), disabled: !!state.learningError })}${row.url ? link(row.url, row.kind === 'custom' ? 'Topic link' : 'Problem link') : ''}${revision ? button('Recalled', 'learning-review', { key: row.id, disabled: !due || !!state.learningError }) + button('Again in 1 day', 'learning-again', { key: row.id, disabled: !due || !!state.learningError }) : ''}</div></article>`;
}
export function learningView(state) {
  const page = state.page;
  const data = state.data.learning;
  const title = { dsa: 'DSA tracker', cs: 'CS Fundamentals', design: 'System Design', stack: 'Full Stack', revisions: 'Revision Center', resources: 'Resource Vault' }[page];
  const subtitle = page === 'revisions' ? `Reviews use 1, 3, 7, 14 and 30 day intervals. Due as of ${state.today}. Recalled advances the cycle; Again restarts it.` : page === 'resources' ? 'Keep subject-wise references, links and notes in your private vault.' : 'Build confidence one topic at a time. Learning completion does not log study time.';
  const head = `<header class="section-heading"><div><h1>${title}</h1><p>${e(subtitle)}</p></div>${page === 'dsa' ? button('Log problem', 'learning-new', { disabled: !!state.learningError }) : page === 'resources' ? button('Add resource', 'resource-new', { disabled: !!state.learningError }) : ['cs', 'design', 'stack'].includes(page) ? button('Log topic', 'topic-new', { key: page, icon: 'plus', disabled: !!state.learningError }) : ''}</header>${warning(state)}`;
  if (page === 'resources') {
    const rows = (data?.resources ?? []).filter(row => matches({ ...row, status: 'all' }, { ...state.learningFilter, status: 'all' }));
    return head + filters(state, true) + (rows.length ? STUDY.map(subject => {
      const group = rows.filter(row => row.subject === subject);
      return group.length ? panel(SUBJECTS[subject], group.map(row => `<article class="learning-card"><h3>${e(row.title)}</h3><p class="learning-notes">${e(row.notes)}</p><div class="learning-actions">${link(row.url)}${button('Edit ' + row.title, 'resource-edit', { key: row.id, disabled: !!state.learningError })}</div></article>`).join('')) : '';
    }).join('') : empty('No resources match. Add your first learning resource.'));
  }
  if (page === 'revisions') {
    const all = dueRevisions(data, state.today);
    const rows = all.filter(row => matches(row, state.learningFilter));
    const future = (data?.items ?? []).filter(row => row.next_review > state.today).sort((a,b) => a.next_review.localeCompare(b.next_review));
    return head + `<p>${all.filter(row => row.next_review < state.today).length} overdue · ${all.filter(row => row.next_review === state.today).length} due today · ${future.length} upcoming</p>` + filters(state) +
      panel('Due and overdue', rows.length ? `<div class="learning-grid">${rows.map(row => itemCard(row, state, true)).join('')}</div>` : empty('No due revisions match your filters.')) +
      panel('Upcoming revisions', future.filter(row => matches(row, state.learningFilter)).map(row => itemCard(row, state)).join('') || empty('No upcoming revisions. Complete a topic or set a revision date to begin.'));
  }
  const rows = page === 'dsa' ? (data?.items ?? []).filter(row => row.subject === 'dsa') : catalogItems(data, page);
  const selected = rows.filter(row => matches(row, state.learningFilter));
  const groups = page === 'dsa' ? PATTERNS : [...new Set(rows.map(row => row.group_name))];
  const overview = panel('Learning progress', progress(learningProgress(data, page)) + (page === 'dsa' ? `<div class="pattern-progress">${PATTERNS.map(pattern => {
    const items = rows.filter(row => row.group_name === pattern);
    return `<div><strong>${e(pattern)}</strong><small>${items.filter(row => row.status === 'completed').length}/${items.length} solved</small></div>`;
  }).join('')}</div>` : '<p class="muted">Check a topic to complete it and schedule its first revision for tomorrow. Edit to add notes and confidence. Use Log topic to add something you studied that is not on the roadmap.</p>'));
  return head + overview + filters(state) + (selected.length ? groups.map(group => {
    const members = selected.filter(row => row.group_name === group);
    return members.length ? panel(group, `<div class="learning-grid">${members.map(row => itemCard(row, state)).join('')}</div>`) : '';
  }).join('') : empty(page === 'dsa' && !rows.length ? 'No problems logged yet. Log a problem to start pattern-wise tracking.' : 'No topics match your filters.'));
}
export function todayLearning(state) {
  const due = dueRevisions(state.data.learning, state.date);
  return panel('Learning and revisions', warning(state) + `<p class="muted">${due.length} revisions due by ${e(state.date)}. Suggestions share the existing subject blocks; use the study log or focus timer to record actual time.</p><div class="learning-grid">${revisionBudget(state.data, state.date).map(row => {
    const p = learningProgress(state.data.learning, row.subject);
    return `<div class="learning-card ${e(row.subject)}"><h3><a href="#${row.subject}" data-action="nav" data-key="${row.subject}" aria-label="Open ${e(SUBJECTS[row.subject])}">${e(SUBJECTS[row.subject])} ↗</a></h3>${progress(p)}<p>${row.used} / ${Math.floor(row.capacity)} available min suggested for revision</p>${row.suggested.map(item => `<p>${e(item.title)} · ${item.minutes} min</p>`).join('')}${row.deferred ? `<p class="warn">${row.deferred} due revisions do not fit this subject block.</p>` : ''}</div>`;
  }).join('')}</div><div class="learning-actions">${button('Open Revision Center', 'nav', { key: 'revisions' })}</div>`, 'today-learning');
}
export function learningModal(type, state, meta) {
  if (type === 'learning-item') {
    const row = meta.item;
    const problem = row.kind === 'problem';
    const custom = row.kind === 'custom';
    const contents = (custom ? field('Topic title', input('title', row.title, 'required maxlength=160 placeholder="What did you study?"')) + field('Group', select('group_name', topicGroups(row.subject), row.group_name)) + field('Topic link (optional)', input('url', row.url, 'type=url maxlength=2000')) : problem ? field('Problem title', input('title', row.title, 'required maxlength=160')) + field('Pattern', select('group_name', PATTERNS, row.group_name)) + field('Difficulty', select('difficulty', ['Easy', 'Medium', 'Hard'], row.difficulty)) + field('Problem URL (optional)', input('url', row.url, 'type=url maxlength=2000')) : `<p>${e(row.title)} · ${e(row.group_name)}</p>`) +
      field('Status', select('status', STATUSES.map(value => [value, labels[value]]), row.status)) + field('Confidence rating', select('confidence', [[0,'0 · Unrated'],[1,'1 · Need help'],[2,'2 · Familiar'],[3,'3 · Can explain'],[4,'4 · Can apply'],[5,'5 · Confident']], row.confidence)) +
      field(problem ? 'Approach notes' : custom ? 'What you covered' : 'Topic notes', `<textarea name="notes" maxlength="4000">${e(row.notes ?? '')}</textarea>`) + field('Next revision (optional)', input('next_review', row.next_review, 'type=date min=2000-01-01 max=2100-12-31')) +
      field('Revision estimate (minutes)', input('minutes', row.minutes, 'type=number required min=5 max=120 step=1')) + '<p class="muted">First completion schedules tomorrow if no date is set. Changing the revision date starts a new cycle.</p>';
    return [problem ? 'Problem details' : custom && !row.id ? 'Log a topic' : 'Topic details', `<form data-form="learning-item">${contents}<div class="form-actions">${row.id ? button(problem ? 'Delete problem' : custom ? 'Delete topic' : 'Reset topic progress', 'learning-delete', { key: row.id }) : ''}<button class="btn primary" type="submit">Save learning progress</button></div></form>`];
  }
  const row = meta.resource ?? {};
  return ['Resource details', `<form data-form="learning-resource">${field('Resource title', input('title', row.title, 'required maxlength=160'))}${field('Subject', select('subject', STUDY.map(key => [key, SUBJECTS[key]]), row.subject ?? 'dsa'))}${field('Resource URL', input('url', row.url, 'type=url required maxlength=2000'))}${notes(row.notes)}<div class="form-actions">${row.id ? button('Delete resource', 'resource-delete', { key: row.id }) : ''}<button class="btn primary" type="submit">Save resource</button></div></form>`];
}
