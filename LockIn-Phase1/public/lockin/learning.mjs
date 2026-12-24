import { addDays, dayMetrics, STUDY } from './domain.mjs';

export const INTERVALS = [1, 3, 7, 14, 30];
export const PATTERNS = ['Arrays & hashing', 'Two pointers', 'Sliding window', 'Binary search', 'Linked lists', 'Stacks & queues', 'Trees', 'Heaps', 'Graphs', 'Backtracking', 'Dynamic programming', 'Greedy', 'Intervals', 'Bit manipulation'];
export const STATUSES = ['not-started', 'in-progress', 'completed'];
const tracks = {
  cs: {
    OS: ['Processes and threads', 'CPU scheduling', 'Concurrency and synchronization', 'Deadlocks', 'Virtual memory', 'File systems'],
    DBMS: ['Relational modeling and SQL', 'Keys and normalization', 'Indexes and query plans', 'Transactions and ACID', 'Isolation and locking', 'Replication and recovery'],
    'Computer Networks': ['TCP/IP layers', 'IP addressing and routing', 'TCP and UDP', 'DNS and HTTP', 'TLS and HTTPS', 'Congestion and flow control'],
    OOP: ['Classes and encapsulation', 'Inheritance and composition', 'Polymorphism and interfaces', 'Abstraction', 'SOLID principles', 'Object modeling practice'],
  },
  design: {
    LLD: ['Requirements and use cases', 'UML and object relationships', 'API and class design', 'Concurrency and error handling'],
    HLD: ['Capacity estimation', 'Load balancing and caching', 'Partitioning and replication', 'Consistency and availability', 'Queues and event-driven systems', 'Observability and reliability'],
    'Design patterns': ['Factory and builder', 'Strategy and observer', 'Adapter and decorator', 'Repository and dependency injection'],
    'Case studies': ['Design a URL shortener', 'Design a chat service', 'Design a news feed', 'Design a booking system'],
  },
  stack: {
    'Web foundations': ['Semantic HTML and accessibility', 'Responsive CSS layouts', 'JavaScript and async programming', 'TypeScript and type modeling', 'HTTP and browser fundamentals'],
    Frontend: ['React components and state', 'Forms and validation', 'Routing and data fetching', 'Frontend testing'],
    Backend: ['REST API and validation', 'Authentication and authorization', 'Database schema and migrations', 'Backend tests and error handling'],
    Delivery: ['Git and code review', 'CI and deployment', 'Monitoring and performance'],
    'Project milestones': ['Portfolio: define scope and acceptance criteria', 'Portfolio: build responsive UI', 'Portfolio: connect API and database', 'Portfolio: add authentication and tests', 'Portfolio: deploy and document'],
  },
};
export const CATALOG = Object.entries(tracks).flatMap(([subject, groups]) => Object.entries(groups).flatMap(([group_name, titles], gi) => titles.map((title, ti) => ({
  subject, group_name, title, topic_key: `${subject}-${gi}-${ti}`, kind: group_name === 'Project milestones' ? 'milestone' : 'topic',
}))));
export const emptyLearning = () => ({ items: [], resources: [] });
// Groups offered when logging your own topic in a non-DSA track.
export const topicGroups = subject => [...Object.keys(tracks[subject] ?? {}), 'Other'];
export function catalogItems(data, subject) {
  const items = data?.items ?? [];
  return CATALOG.filter(row => row.subject === subject).map(row => ({
    ...row, status: 'not-started', confidence: 0, notes: '', minutes: 15, revision: 0, review_stage: 0, next_review: null,
    ...items.find(item => item.subject === subject && item.topic_key === row.topic_key),
  })).concat(items.filter(item => item.subject === subject && item.kind === 'custom'));
}
export function learningProgress(data, subject) {
  const rows = subject === 'dsa' ? (data?.items ?? []).filter(row => row.subject === subject) : catalogItems(data, subject);
  return { total: rows.length, completed: rows.filter(row => row.status === 'completed').length, started: rows.filter(row => row.status !== 'not-started').length };
}
export function dueRevisions(data, date) {
  return (data?.items ?? []).filter(row => row.next_review && row.next_review <= date)
    .sort((a, b) => a.next_review.localeCompare(b.next_review) || a.title.localeCompare(b.title));
}
export function reviewStep(item, today, again = false) {
  if (!item.next_review || item.next_review > today) throw Error('This revision is not due yet.');
  const stage = again ? 0 : Math.min(5, item.review_stage + 1);
  return { review_stage: stage, next_review: stage === 5 ? null : addDays(today, INTERVALS[stage]), last_review: today };
}
export function validateLearningItem(item) {
  if (!STUDY.includes(item.subject) || !['problem', 'topic', 'milestone', 'custom'].includes(item.kind)) throw Error('Invalid learning subject or type.');
  if ((item.subject === 'dsa') !== (item.kind === 'problem')) throw Error('DSA entries must be problems.');
  if (!item.title?.trim() || item.title.length > 160 || !item.group_name?.trim() || item.group_name.length > 80) throw Error('Enter a title and group within the length limits.');
  if (item.subject === 'dsa' && (!PATTERNS.includes(item.group_name) || !['Easy', 'Medium', 'Hard'].includes(item.difficulty))) throw Error('Choose a problem pattern and difficulty.');
  if (item.kind === 'custom' && item.topic_key) throw Error('Invalid learning subject or type.');
  if (item.subject !== 'dsa' && item.kind !== 'custom' && !CATALOG.some(row => row.topic_key === item.topic_key && row.subject === item.subject && row.kind === item.kind && row.title === item.title && row.group_name === item.group_name)) throw Error('Choose a roadmap topic.');
  if (!STATUSES.includes(item.status) || !Number.isInteger(item.confidence) || item.confidence < 0 || item.confidence > 5 || !Number.isInteger(item.minutes) || item.minutes < 5 || item.minutes > 120 || (item.notes ?? '').length > 4000) throw Error('Check status, confidence (0–5), revision minutes (5–120) and notes.');
  if (item.url && !validResourceUrl(item.url)) throw Error('Use a complete HTTP or HTTPS URL.');
  if (item.next_review && (!/^\d{4}-\d{2}-\d{2}$/.test(item.next_review) || item.next_review < '2000-01-01' || item.next_review > '2100-12-31' || new Date(item.next_review + 'T12:00:00Z').toISOString().slice(0,10) !== item.next_review)) throw Error('Choose a valid revision date.');
}
export function validResourceUrl(value) {
  try { const url = new URL(value); return /^https?:\/\//.test(value) && !/[\s\\]/.test(value) && ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password && value.length <= 2000; }
  catch { return false; }
}
export function validateResource(row) {
  if (!STUDY.includes(row.subject) || !row.title?.trim() || row.title.length > 160 || (row.notes ?? '').length > 4000 || !validResourceUrl(row.url)) throw Error('Enter a subject, title and valid HTTP or HTTPS resource URL.');
}
// Revision suggestions consume remaining subject capacity; they never create time logs or schedule blocks.
export function revisionBudget(data, date) {
  const day = dayMetrics(data, date);
  const due = dueRevisions(data.learning, date);
  return STUDY.map(subject => {
    const planned = day.day.rest ? 0 : day.study.filter(row => row.subject === subject && !row.done).reduce((sum, row) => sum + row.minutes, 0);
    const logged = data.logs.filter(row => row.date === date && row.subject === subject).reduce((sum, row) => sum + row.seconds / 60, 0);
    let remaining = Math.max(0, planned - logged);
    const capacity = remaining;
    const queued = due.filter(row => row.subject === subject);
    const suggested = [];
    for (const row of queued) {
      if (row.minutes <= remaining) { suggested.push(row); remaining -= row.minutes; }
    }
    return { subject, capacity, used: capacity - remaining, suggested, deferred: queued.length - suggested.length };
  });
}
