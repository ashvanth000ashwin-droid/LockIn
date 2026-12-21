# LockIn product specification and implementation plan

**Planning baseline · 20 December 2026**  
**First scheduled day · Wednesday, 23 December 2026 · Asia/Kolkata**

LockIn is a private placement-prep planner and activity log for a third-year AI & Data Science student. Each evening starts with a clear view of what fits around college, gym and dinner. The app tracks what was planned, what was done and what needs another pass.

## 1. Default schedule

| Day | 9:30–10:30 PM rotation |
| --- | --- |
| Monday | Full Stack |
| Tuesday | System Design |
| Wednesday | Full Stack |
| Thursday | System Design |
| Friday | Full Stack |
| Saturday | Full Stack |
| Sunday | System Design |

| Time in Kolkata | Block | Default duration |
| --- | --- | ---: |
| 5:30–6:00 PM | Rest | 30 min |
| 6:00–7:00 PM | DSA | 60 min |
| 7:00–9:00 PM | Gym | 120 min |
| 9:00–9:30 PM | Dinner | 30 min |
| 9:30–10:30 PM | Full Stack or System Design | 60 min |
| 10:30–11:00 PM | CS Fundamentals | 30 min |

A full standard week plans **17 h 30 min** of study. DSA gets 7 h, CS Fundamentals 3 h 30 min, Full Stack 4 h and System Design 3 h. The partial launch week has 12 h 30 min across Wednesday through Sunday. Before 23 December, show the upcoming plan and empty progress. The schedule editor supports adding, reordering, deleting and changing recurring blocks, weekday rotation, start times and durations. Changes default to the selected effective date and preview their impact. A dated override changes one occurrence.

## 2. Revised feature specification

| Area | Workflow and acceptance criteria |
| --- | --- |
| Today dashboard | Show today's timetable and missions first, with start-focus, log-minutes and mark-done actions on a mission row. Show scheduled completion, current week study time, current and longest study streak, due revisions, pending calendar tasks and progress by subject. Dates before launch show a preview. Zero activity produces an honest empty state. |
| Daily tracker | Generate DSA and CS Fundamentals on standard days, the assigned Full Stack or System Design block, and the scheduled gym block. Allow completion, actual time and daily notes. A single date can be set to standard, recovery or rest. Calendar events can be edited without editing the recurring week. |
| DSA | Add or edit problem name, LeetCode link, difficulty, pattern, status, time, approach notes and revision date. Support Unsolved, Attempted, Solved and Needs Revision. Filter by search, pattern, difficulty, status and due date. First solve date is preserved when the problem enters revision. Progress shows unique solved problems per pattern. |
| CS Fundamentals | Organize an editable checklist under Operating Systems, DBMS, Computer Networks and OOP. Each topic has notes, completion, independent revision state and self-rated confidence. |
| System Design | Organize LLD, HLD, design patterns, architecture concepts and case studies. Record status, notes, confidence and revision history by topic. |
| Full Stack | Provide ordered topic groups for HTML, CSS, JavaScript, React, backend, databases, REST APIs, authentication, Git and deployment. Project milestones use the same learning record with a milestone type. |
| Learning roadmaps | Order topic groups and topics, edit optional prerequisites and pin a next topic. Suggest the first eligible incomplete topic in the scheduled subject. Display completion and confidence independently and surface low-confidence completed topics. A prerequisite can be overridden for a daily suggestion. Test for cycles on roadmap edits. |
| Revision queue | Create one active review item per eligible DSA problem or learning topic. Show overdue, due today and upcoming, with filters and grades. A dedicated date can override the next due date. Allow snoozing and suspension. Completing a review updates the queue and its immutable grading history in one transaction. |
| Resource vault | Save a title, HTTP(S) link, resource type, tags and notes. Attach resources to subjects, learning topics or problems. Search, edit, archive and filter by type and subject. Open resources in a new tab. |
| Gym | Select Push, Pull, Legs or Rest per training day. Record completion, exercise, sets, reps and notes. Persist workouts even on unscheduled days. Workout-rest excludes gym completion from that day's applicable tasks. |
| Calendar | Switch daily, weekly and monthly views. Add, edit, complete and delete college deadlines, exams, interviews, internship commitments, custom tasks and events. Timed commitments can be marked blocking. Day agenda lists generated missions beside personal events. |
| Schedule conflicts | Flag overlapping study, gym and blocking timed events. Show the two entries and their overlap. Offer a same-day free slot, shorter block or an explicit override. Keep unresolved conflicts visible. Dates without a time contribute urgency only. Do not automatically move or delete a conflicting block. |
| Recovery mode | Set a busy date to a configurable time budget. Default to 30 min with 15 min each for DSA and CS Fundamentals. Show optional work that fits after those minimums. Offer a reschedule preview for lower-priority blocks. If both minimums cannot fit, show the shortage and offer explicit rest or a manual adjustment. |
| Exam mode | Add an exam with a date, preparation range, subjects/topics, priority and total effort. Reserve a configurable amount of study capacity during that date range. DSA and CS Fundamentals minimums remain on active days. Replace or reduce elective capacity with exam prep where needed, with a diff before applying. Unplaced work is displayed. Revert future overrides when the mode ends or is disabled. |
| Focus mode | Start from a mission or select a subject and optional topic. Configure focus, short break, long break and the interval before a long break. Start, pause, resume, stop and skip break. Completed focus segments log once and exclude break seconds. Stopping asks whether to save partial focus. Recover a running or paused session after reload. Expose session edits and deletion. |
| Analytics | Show weekly and monthly study hours, subject distribution, planned vs actual, completion trend, study activity heatmap, solves and missed sessions. Pick a period and inspect the days behind a chart. Include keyboard-accessible text or tabular summaries. Dates without any plans are excluded from consistency denominators. |
| Weekly targets and review | Edit subject-level weekly targets for minutes, completed missions or DSA solves. Show plan vs actual, achieved goals, completed topics, overdue reviews and weaknesses with insufficient evidence clearly marked. Save reflection, next week's goals and any accepted carryovers. A saved target stays attached to its week. |
| Data and accessibility | Supabase Auth and private storage, with a documented setup for Vercel. Edit and delete entries. JSON and full-workspace CSV support versioned export and validated import. Include import preview and transactional replace or merge by ID. Provide responsive sidebar, light/dark/system theme, distinct subject colors with text labels, keyboard navigation, reduced motion, and loading, empty, error and retry states. Keep core mobile actions visible near the relevant row. |

**Mobile page order.** Today, Calendar, Learn, Focus, Analytics and Settings are top-level destinations. Learn contains the subject trackers, review queue and vault. Gym and Weekly Review are reachable from Today and the sidebar. On small screens the timetable and missions share a single list, and charts and summaries stack below the daily actions.

## 3. Operational rules

### Mission generation and exceptions

1. Use Kolkata local date and the applicable schedule version. Standard mission candidates come from dated occurrences of study and gym blocks. Use a deterministic identity per owner, date and stable template key.
2. A learning mission can reference a pinned topic, due revision or next eligible roadmap topic. Pack reviews into their existing subject block first, oldest due first, within that block's time budget. DSA progression follows the user's selected pattern. A blank DSA list produces an actionable “Add or choose a problem” mission without claiming progress.
3. Apply dated exceptions and capacity limits before suggesting new work. Precedence is explicit rest, manual schedule/commitment constraints, recovery capacity, exam priority, standard rotation. Exam priority can still influence how discretionary recovery minutes are used. Gym changes do not alter the study streak calculation.
4. Generate on opening a day or date range. Each write is idempotent. Date-range plans can be previewed without creating progress or historical records. Schedule and mode changes replan unstarted applicable missions only. Preserve completed, started and explicitly moved missions. A past-date correction is explicit and reflected in affected reports.
5. Conflicts use half-open intervals: two blocks overlap when the first starts before the second ends and vice versa. Adjacency is valid. Store concrete instants so an event spanning midnight is detected on both dates. Weekly edit preview checks dated blockers and recurring block collisions across the preview range. Recheck during save to catch concurrent changes.

### Revision and confidence

- Use a transparent version-one ladder with intervals **1, 3, 7, 14 and 30 days**. First completion or manual enrollment queues the first review for tomorrow. Intervals are measured from the local date of the actual review.
- Store the pending rung from 0 to 4. **Again** resets to rung 0 and schedules tomorrow. **Hard** keeps the rung and schedules after half its interval rounded up, at least one day. **Good** advances one rung and applies its interval. **Easy** advances two rungs and applies the resulting interval. Rungs cap at 4, where Good and Easy use 30 days. Snooze moves the due date without a grade; suspension removes the item from due and overdue lists until resumed.
- Confidence is a self-rating independent of solve, completion or timer events. 0 means unassessed, 1 recognize, 2 explain with prompts, 3 explain unaided, 4 apply to a new example, 5 teach and defend trade-offs. Store rating changes with dates for feedback over time. Review results can suggest a change and never overwrite the self-rating.

### Time and metrics

| Metric | Rule |
| --- | --- |
| Study time | Sum eligible actual seconds from focus segments and manual time logs. One real segment has one row. Manual adjustments should edit or supplement recorded time. For known intervals, flag overlap during entry. Problem time entered independently is a problem attribute unless explicitly linked to a study log. Gym and breaks are excluded. |
| Planned vs actual | Compare study seconds in effective plan with actual study seconds in the same Kolkata date range. Also retain the original planned target when an occurrence is deferred, waived or resized so review can explain the change. An actual log remains on the date earned. If a time interval crosses midnight, split credited seconds by Kolkata date. |
| Daily completion | Completed applicable missions divided by applicable missions for the selected date. Include gym for daily completion when scheduled. Show “Rest day” or “No scheduled missions” when applicable count is zero. |
| Weekly consistency | Completed required study missions divided by required study missions due so far in the selected week. Today enters the historical denominator when the Kolkata day closes. The UI separately shows today's progress. Exclude approved rest, optional work and work moved in advance. Show how many days used recovery mode. |
| Study streak | A standard day passes when all required study missions are completed. A recovery day passes when both approved daily minimum missions are completed. Explicit rest is neutral and adds no day. A still-open day leaves the current streak intact until cutoff and can advance it once complete. A finished missed day breaks the run. |
| Missed sessions | Count past-day required missions that were left unfinished, including genuinely missed sessions later rescheduled for catch-up. Advance-approved moves show as rescheduled. Waived and rest items are excluded. |
| Heatmap | Color by logged study minutes per Kolkata date. Zero is empty. Include an explicit legend and a labelled day detail. |
| DSA solved | Count each first-solved problem once in the period; later review grades do not produce additional solves. |

A backdated rest or recovery edit requires an explicit historical correction with a visible reason. A retrospective mode edit after the day closes should never silently clear the missed-session record. Review calculations expose the distinction between the original and corrected plan.

## 4. Database schema

Supabase Postgres is the source of truth. All user tables carry owner ID, use owner-scoped access policies and store created/updated timestamps as appropriate. UUID entities use an ID plus a unique owner/ID pair for owner-safe foreign keys. Occurrence and due dates use local DATE; real instants use TIMESTAMPTZ. Enum choices below can use PostgreSQL enums or checked text.

| Table | Key fields, constraints and relationships |
| --- | --- |
| profiles | user_id PK → auth.users, timezone fixed to Asia/Kolkata for v1, schedule_start, theme, recovery budget, timer settings. |
| subjects | Stable global keys dsa, cs, design, stack, gym; add exam prep via a mission referencing an existing study subject. Seed labels/settings without activity rows. |
| schedule_versions | id, owner, effective_from, plan revision. Unique owner/effective_from. Historical versions remain addressable. |
| schedule_blocks | owner, schedule_version_id, stable template_key, weekday, local_start, duration_minutes, block_kind, subject_id nullable, required flag. Unique version/weekday/template_key. Positive duration and valid kind/subject combinations. |
| day_overrides | owner, local_date, mode, recovery_budget, reason, revision. Unique owner/date. |
| block_overrides | owner, local_date, template_key, action, patched time/duration/subject or reschedule link. Unique owner/date/template_key. |
| calendar_entries | id, owner, type, local_date, starts_at/ends_at or all-day dates, title, notes, is_blocking, status. Check interval ordering. Optional linked exam plan. |
| exam_plans | id, owner, exam_event_id, prep start/end dates, priority, daily capacity reservation, estimated minutes and enabled state. Unique applied plan per owner/exam event. |
| exam_topics | owner, exam_plan_id, topic_id, rank. Unique plan/topic. |
| missions | id, owner, local_date, generation_key, source template/version and optional calendar/exam reference, planned start/end, original minutes, effective minutes, subject, kind, required, status, approved_at, completed_at, source_mission_id. Unique owner/date/generation_key. Status covers planned, completed, missed, deferred, waived. |
| mission_items | owner, mission_id, ordinal, topic_id or problem_id or revision_item_id, expected_minutes, completion. Validate at most one reference per item. |
| daily_notes | owner, local_date, notes. Unique owner/date. |
| roadmap_groups | id, owner, subject_id, name, rank. Unique group name within active subject. |
| learning_topics | id, owner, group_id, title, kind, rank, status, notes, first_completed_on, archive timestamp. |
| topic_prerequisites | owner, topic_id, prerequisite_topic_id. Composite PK; disallow self-links and validate cycles transactionally. |
| dsa_problems | id, owner, title, canonical problem URL, difficulty, pattern, status, estimated or standalone time, approach_notes, first_solved_on, archive timestamp. Partial unique owner/URL where provided and active. |
| confidence_ratings | id, owner, topic_id, rating 0–5, recorded_at. Latest rating is derived by time and ID; prior ratings remain available. |
| revision_items | id, owner, exactly one topic_id or problem_id, rung 0–4, due_on, suspended_at, revision. Partial unique indexes by owner and target. |
| revision_attempts | id, owner, item_id, reviewed_at, grade, prior and next due/rung. Unique client action ID. Review correction uses an explicit transaction. |
| resources | id, owner, URL, title, type, notes, archive timestamp. Tags can use a checked text array in v1. |
| resource_links | owner, resource_id, exactly one subject/topic/problem reference, with target-specific unique indexes. |
| focus_runs | id, owner, current phase, status, phase_ends_at, remaining_seconds if paused, config snapshot, subject, optional mission/topic, version. Partial unique index for one active run per owner. |
| study_logs | id, owner, source manual/focus, subject, optional mission/topic/problem, seconds, credited_date, optional start/end timestamps, focus_run_id, segment index, note. Unique focus run/segment/credited date for retries and midnight splitting. |
| workouts | id, owner, local_date, type, status, notes, optional gym mission_id. Unique owner/date for v1. |
| workout_exercises | id, owner, workout_id, ordinal, exercise label. |
| workout_sets | id, owner, exercise_id, ordinal, reps or rep-range text, optional weight and unit. Positive ordinal and same-owner exercise FK. |
| weekly_targets | id, owner, week_start (Monday), optional subject, measure, target and unit. Unique per week/scope/measure. |
| weekly_reviews | owner, week_start (Monday), goals achieved, topics, weaknesses, next goals, optional reviewed_at. Unique owner/week_start. |

Use owner/date indexes on missions, calendar, study logs and workouts, owner/due date on active reviews, owner/subject/status on learning topics, and owner/pattern/status on DSA. Index both directions of prerequisite and resource links where read paths require it. Reference data may be publicly readable, with no public write access. Archive a referenced learning object to preserve study history, and make permanent deletion explicit. Database cascades are reserved for true child rows and account deletion.

## 5. Architecture

- **Vercel + Next.js App Router.** Server-render the authenticated shell and date-range queries. Client components handle checklists, timetable editors, dialogs, timers and Recharts. TypeScript models and form validators are shared. Tailwind, Lucide and a compact token set provide consistent responsive layouts.
- **Supabase Auth + Postgres.** Cookie-based authentication for server rendering and PostgreSQL row-level security on every personal table. Scope FK checks to owners, and use authorized database functions or scoped transactions for multi-row operations. Publish only the Supabase publishable key to the browser. Version migrations alongside generated types.
- **Domain rules.** Pure TypeScript modules for schedule recurrence, collision and capacity calculations, mission candidates, interval grading, streaks and analytics. Explicit dates are function inputs. Store actual activity separately from estimates. Use a single implementation of each rule for dashboard and reports.
- **Safe writes.** Use unique generation/segment keys and expected row versions. Persist grading and mission edits atomically. Preserve unsaved editor state on retry. Keep the timer's short-lived state in browser storage by account and record authoritative study segments in Postgres. On reconnect, replay only pending timer log writes with the original segment keys.
- **Timekeeping.** A running timer renders from phase end and carries remaining seconds through pause. On return to the tab, reconcile once using elapsed wall time, cap counted focus to the configured segment and wait for the next explicit work start. Prevent duplicate completions across tabs with the idempotent commit and a version check. More general offline editing and accountless mode are optional later work.
- **Backups.** Export a versioned workspace envelope as JSON or one portable CSV with collection, record ID and payload columns; also offer flat reporting CSVs as appropriate. Validate schema, dates, identity, IDs and references, then preview counts and issues. Import uses one owner-scoped transaction and regenerates IDs when cloning entries. Export excludes login credentials and runtime tokens.
- **Operational documentation.** Include Supabase migration order, local seed procedure, Auth redirect setup, environment-variable template, Vercel configuration and a smoke-test checklist. Seed only schedule and curriculum starter content. Follow official [Next.js setup](https://nextjs.org/docs/app/getting-started/installation), [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Supabase API key](https://supabase.com/docs/guides/getting-started/api-keys) guidance.

## 6. Implementation roadmap and release gates

| Phase | Build | Exit criteria |
| --- | --- | --- |
| 0 · Research and design | Complete comparison, v2 acceptance rules, schema, architecture and phased plan. | All ten references inspected, license status documented, unresolved claims labelled, and the plan checked against the original requirements plus the additions. |
| 1 · Everyday workflow | Supabase auth and core migrations, Today and daily tracker, schedule versioning, mission generation, calendar, manual study logs and basic gym. | New account opens with zero activity. Wed 23 Dec produces Full Stack, DSA, CS and gym. Repeated generation produces one set. Date navigation and edited plans preserve history. Two accounts cannot read or write each other's entries. |
| 2 · Placement learning | DSA CRUD and pattern filters, subject roadmaps, first solve tracking, due queue, confidence and resource vault. | User solves a problem, receives tomorrow's review, grades it and sees a changed due date. Duplicate grade requests log once. Status and confidence can be edited independently. Subject progress links open the correct content. |
| 3 · Focus, recovery and exams | Focus lifecycle, collision detection, proposed reschedule, recovery and exam overrides. | Test long tab suspension, paused reload, stop with partial save, duplicate writes and midnight rollover. Adjacent blocks remain valid. Overloaded days report unplaced work. Approved recovery and rest follow the streak rules. |
| 4 · Review and portability | Analytics, weekly targets and review, JSON and CSV backups, accessible responsive layouts, documentation and Vercel deployment readiness. | Dated fixture totals reconcile against logs. JSON/CSV export and re-import preserve records; invalid or cross-account imports roll back. Test full workflows on mobile and desktop and run production build, type checks, unit tests, RLS integration tests and browser journeys. |

**Browser acceptance paths.** Sign up and sign in, inspect first scheduled day, adjust a recurring plan, schedule an exam against a gym block, accept or reject the suggested move, switch a busy day to recovery, log partial and full focus, add and review a DSA problem, save a resource, log a workout, read a weekly review, export data, and restore a backup. Check 360 px and 390 px widths plus desktop, dark and light themes, keyboard use, form errors and empty results.
