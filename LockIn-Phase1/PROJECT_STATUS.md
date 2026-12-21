# LockIn project status

**21 December 2026 · Phase 4 complete and verified · stopped for final review**

Phase 1 preview and integration are approved. Phase 2 is implemented in the existing Next.js / Supabase application and browser preview. The schedule still starts on 23 December 2026 in Asia/Kolkata. See Phase 3 below for the current review status.

## Phase 2 delivered

- **DSA tracker:** problem create/edit/delete; 14 problem patterns with solved totals; Easy/Medium/Hard difficulty; not-started/in-progress/completed status; approach notes; optional problem URL; confidence rating; revision date and estimated revision duration; search and status filter.
- **CS Fundamentals:** 24 checklist topics across OS, DBMS, Computer Networks and OOP, with notes, confidence 0–5 and completion progress.
- **System Design:** 18 topics across LLD, HLD, design patterns and case studies, using the same progress, notes and confidence model.
- **Full Stack:** 21 structured topics across web foundations, frontend, backend, delivery and five portfolio project milestones.
- **Revision Center:** initial review in 1 day, followed by 3, 7, 14 and 30 days after each actual review. Recalled advances the cycle; Again resets to 1 day. Fifth recalled review finishes the cycle. Due, overdue and upcoming views, subject/status/search filters, editable revision dates and estimated minutes. Stale requests cannot advance a cycle twice.
- **Resource Vault:** private subject-wise HTTP/HTTPS links and notes, with create/edit/delete and search/subject filters. Resource links open with noopener/noreferrer.
- **Today:** subject learning completion and due revision suggestions fitted to remaining subject minutes after logged time. Completed study blocks, rest days and unscheduled subjects receive no revision allocation; excess work is flagged for a later block. Suggestions never add timetable blocks, study minutes or mission completions. Actual time still uses the Phase 1 log or focus timer.
- **Preview compatibility:** the existing browser storage upgrades in place and preserves timetable, missions, logs, events, gym and timer data. Roadmap definitions begin with zero completed activity.

## Database and preservation

- `202612200001_phase_one.sql` was not rerun or changed. Existing Phase 1 tables, authentication helpers, proxy and RPC remain in place.
- `202612210001_phase_two.sql` adds the 63-row shared read-only roadmap catalog, owner-scoped learning and resource tables, indexes, RLS and a separate `lockin_learning_action` RPC. The user confirmed applying it successfully to LockIn-test.
- `202612210002_phase_two_url_constraints.sql` adds two URL-validation constraints without rewriting or deleting records. The user confirmed applying it successfully to LockIn-test. Isolated PostgreSQL verification and the final hosted validation rerun both passed.
- Authenticated users have SELECT only on owner-scoped tables; mutations require the guarded RPC. Owners come from auth.uid(), not request fields. Fixed search paths, server-side validation, profile-row serialization and expected revisions protect writes.
- Phase 1 before/after snapshots were unchanged for both test users in live integration. Existing learning/vault baselines were also restored after the tests. Only unique test fixtures were deleted; account profiles/default schedules remain.
- No service-role key was requested or used, and credential values were not printed. Local environment files, dependency cache and test outputs are ignored.
- The only shared Phase 1 UI helper adjustment gives select controls explicit accessible names. The previously verified API origin guard is retained; the route now dispatches learning actions to the new RPC.

## Verification — 21 December 2026

| Check | Result |
| --- | --- |
| `npm run build` | Passed on the final source: optimized build, TypeScript and generation of all five pages. |
| `npm test` | 12 passed: 6 Phase 1 domain/persistence regressions, 5 learning/revision/budget tests and 1 PostgreSQL integration test covering all migrations. |
| PostgreSQL migration integration | Passed with PGlite (PostgreSQL WASM): existing Phase 1 data retained, catalog parity, RLS, denied writes, foreign IDs, stale requests, topic validation and all five server review intervals. Includes the URL-constraint follow-up. |
| `npm run test:integration` | 15 live Phase 1 Auth/RLS checks passed again against LockIn-test, including both production cookie-session flows; exit code 0. |
| `npm run test:integration:phase2` | 16 live Phase 2 checks passed against LockIn-test: both accounts, refresh, catalog parity, CRUD, RLS, direct-write denial, forged owner/foreign IDs, validation, concurrent stale edits, revision advancement, production API dispatch, Phase 1 snapshots and fixture cleanup. Final hosted rerun passed with the follow-up URL constraints, including rejection of embedded URL credentials; exit code 0. |
| `node tests/auth-guards.integration.mjs` | 4 passed: configured production page, anonymous API 401, foreign-origin 403, invalid email confirmation redirect. |
| `npm run test:browser` | 3 Playwright/headless Edge journeys passed: full Phase 1 workflow; Phase 2 CRUD, roadmaps, confidence, revision queue, budget and resources; 390px navigation/theme/no-overflow and desktop layout. No uncaught browser errors in workflow checks. |
| `npm run test:browser:live` | 1 authenticated production browser journey passed: cookie login, persisted problem/notes/confidence, reload, Again scheduling, Today integration, unchanged Phase 1 snapshot, baseline restoration and sign-out. |
| Visual artifacts | `LockIn-Phase1/test-results/phase-two-mobile.png` and `phase-two-desktop.png`. Preview-only screenshots contain no account credentials. |
| Separate local Supabase pgTAP suite | Not run; no local Supabase CLI/Docker runtime. No pgTAP pass is claimed. Migration behavior and RLS were instead verified in isolated PostgreSQL and hosted authenticated API tests. |

## Limits and next review

- Roadmaps are curated definitions; no external problem bank, automatic resource imports or AI confidence assessment is included. DSA progress measures logged problems, not coverage of an external catalog.
- Revision intervals are anchored to the actual review date in Asia/Kolkata. Manual date edits restart the interval cycle. There are no background reminders or push notifications in Phase 2.
- Revision estimates are suggestions within the remaining subject budget, not reserved calendar events. Unsized manual logs retain the Phase 1 minute-based accounting limits.
- Phase 2 retained the weekly calendar, prospective rest-day edits and existing reporting. See Phase 3 below for schedule and focus changes.
- The production build and all listed checks target local production/preview plus the explicitly authorized LockIn-test project. No other Supabase projects were modified.
- Phase 2 was completed and approved. Its historical verification is recorded above.

## Phase 3 — schedule and focus

Phase 2 was approved before implementation. Phase 3 adds recovery days, exam preparation, conflict review, catch-up sessions, long breaks and focus session management to the existing app.

- Recovery starts with 15 minutes each for DSA and CS Fundamentals. Budgets, minimums and available hours are editable. The preview shows changed blocks, shortages, unplaced work and possible catch-up times. Rest days and started or completed missions retain precedence.
- Exam plans have a date, preparation range, subject, topics, priority, total effort and daily reserve. Preview before committing changes, edit the remaining range or remove future allocations. Each date can have one exam allocation. Recovery plans take precedence when the two modes intersect.
- Schedule conflicts report overlap duration and offer an editable free slot or shorter block when one fits. Blocking calendar events can cross Kolkata midnight. The recurring timetable previews dated conflicts for its first seven days. Dated approvals recheck slot occupancy in PostgreSQL.
- A missed required session can be rescheduled into a free slot. The original stays in missed-session history, and the catch-up is optional for streak and consistency. Today lists the last seven days and the selected historical date.
- Focus adds long-break cycles, a topic label and editable dated study entries. Active timer state is shared across tabs in the same browser. Pending focus writes survive reload, retry after reconnect and use an atomic receipt in PostgreSQL. A receipt also prevents an old retry from recreating a deleted log. Timers retain the existing Kolkata midnight split.
- Both additive Phase 3 migrations are applied to LockIn-test. The follow-up qualifies a focus log column that conflicted with a function variable. The isolated PostgreSQL suite verifies successful owner edits, denial of foreign edits and replay after deletion. The live rerun verifies the corrected RPC response for absent or inaccessible entries.

| Verification | Result |
| --- | --- |
| Production build | Passed with TypeScript checks. |
| Node tests | 16 passed, including isolated PostgreSQL migration and RLS tests, midnight splitting and deleted-session replay. |
| Preview browser | Five journeys passed, covering Phase 1 and 2 workflows, recovery and exam previews, conflicts, catch-up, mobile layout, paused state across tabs and focus history. |
| Hosted regressions | Four HTTP Auth guard checks, 15 Phase 1 checks and 16 Phase 2 live checks passed. The authenticated Phase 2 browser journey also passed. |
| Phase 3 hosted checks | Seven groups passed after both migrations. Checks cover authentication, planner ownership, denied direct writes, the focus edit guard, cookie API access and preservation of existing data after fixture cleanup. |

The hosted run takes place before the 23 December study start date. Focus timing and partial-session recording were exercised in browser and isolated tests with controlled dates. Active timers are local to a browser, and saved sessions synchronize through Supabase. Phase 3 was then approved.

## Phase 4 — analytics, reviews and portability

Phase 3 was approved before implementation.

- Weekly and monthly reports use Kolkata dates and reconcile actual seconds with stored study logs. They show effective planned hours, per-subject hours and share, mission completion, learning progress, required-session consistency and missed work. The 53-week heatmap and its date inspector show recorded activity.
- Weekly reviews persist subject minute targets, reflection and next week’s goals. Changes use expected revisions. Review targets compare against the week containing the selected date, including from the monthly view.
- Version 1 JSON and CSV cover the same stored workspace records. Account exports omit Auth and use owner-bound validation. Server preview uses the restore transaction and rolls it back. Merge inserts missing records. Replace requires explicit confirmation and rolls back entirely if validation fails. Browser preview has a separate replace-only format.
- The additive migration `202612210005_phase_four.sql` adds owner-scoped weekly reviews and guarded reporting and backup routines. No existing tables are rebuilt by the migration. The migration is applied and verified in LockIn-test.
- Root and application ignore rules cover private environment files, the historical ZIP, Vercel metadata and generated backups. Git ignore behavior was checked in an isolated repository with representative file names. The example env template remains eligible for source control.
- README includes the exact GitHub commands, Vercel project settings, Supabase callback configuration and deployment smoke checks. Source is prepared for deployment. A GitHub push and hosted Vercel deployment are separate release steps.

| Verification | Result |
| --- | --- |
| Production build | Passed with TypeScript checks. |
| Node and isolated PostgreSQL | 19 passed, including exact recorded totals, cross-owner rejection, invalid-restore rollback, merge and replace. |
| Browser and accessibility | Nine preview journeys and two authenticated browser journeys passed, including JSON and CSV round trips, analytics, weekly reviews, account-backup preview, and Phase 1–3 regressions. Automated WCAG A/AA rule checks and 360 px overflow checks passed across all workspace pages. Additional report and backup checks cover 390 px, desktop and keyboard navigation. |
| Hosted Auth/RLS | Four production HTTP guards and all Phase 1–4 hosted suites passed. Phase 4 reconciled a 1,859-second fixture log, verified private access for both accounts and confirmed both snapshots after cleanup. |
| Git ignore verification | Passed for environment files, test artifacts, backups, archives and Vercel metadata. |

Weekly targets use minutes. Older learning entries lack dated first-solve history. Restore requests, including the JSON envelope, are limited to 3.5 MB. Exports are same-account workspace copies and omit Supabase credentials, Auth users, browser preferences and in-progress focus timers. Full replace was exercised in isolated PostgreSQL. Browser preview has separate storage. Accessibility results cover the tested pages, rules and viewport sizes.

## Production release preparation

Phase 4 was approved. The local Git repository was initialized on main. The release build passed, all 61 candidate files were screened without printing credential values, and Git ignore checks passed for env files, database dumps, backups, archives, Vercel metadata and browser test output. The example env template remains eligible for Git.

Production will use the existing LockIn-test Supabase project. All six previously applied migrations and existing accounts remain in place. The GitHub and Vercel runbook is in the application README. Vercel production is live at https://lockin07.vercel.app. An existing LockIn-test account passed deployed login, cookie session, Today, Analytics, backup dry run and sign-out. The unauthenticated API guard and invalid confirmation callback also passed. The Supabase dashboard redirect settings and a valid email confirmation still need verification.

## LockIn AI — AI-1 and AI-2

AI Coach is implemented for local review. Its responsive interface supports streaming, Markdown and code blocks, conversation creation, rename, deletion, paging, recovery after interruption, and rate-limit feedback. Conversations and messages are private to the authenticated owner. Chat persistence is separate from the existing workspace backup format.

The server-only Groq integration uses `openai/gpt-oss-120b` and `GROQ_API_KEY`. The model was confirmed in official Groq documentation and via the configured account’s model endpoint. A real streamed synthetic request succeeded without sending workspace data.

Personalization is opt-in. Its read-only, owner-filtered summary contains Kolkata timetable and mission status, study totals, weekly targets, DSA patterns and recent problems, roadmaps and confidence, due revisions, and upcoming commitment times and exam preparation. It omits account identity, notes, reflections, private calendar descriptions and resource links. There is no action or tool that allows Groq to write study data.

The additive AI migration introduces private chat tables and a quota ledger. Every AI app request requires an authenticated cookie session and exact origin. Quota reservations happen before provider calls and survive chat deletion. Limits are 3 requests per minute and 15 per day per owner, with shared limits of 8 per minute and 60 per day. Prompts, history, context and output are bounded.

The AI migration passed isolated PostgreSQL tests. The live release results are recorded below.

Verification passed: 22 Node and isolated PostgreSQL tests, 10 Playwright journeys, Next.js production build, local AI API guards (anonymous 401 and foreign-origin 403), and one real Groq streaming smoke test. The authenticated coach browser journey used stubbed AI responses. The Groq key was absent from all 27 browser-served assets checked, and .env.local is ignored by Git. AI-2 is ready for review.

### AI-2 release verification

The AI migration is available in LockIn-test. The reviewed SQL explicitly enables RLS on the two public chat tables and the private quota ledger. Its delete statements run only inside the AI function for an owner-selected chat or expired quota entries. The migration itself preserves existing application records. The isolated database suite verified quota-ledger RLS, forbidden direct access, and per-account and shared daily limits.

The local production build passed all 22 regression tests. The live Playwright suite passed against LockIn-test and Groq. It verified multiple real streamed deltas, a personalized recommendation with the exact DSA seconds from recorded data, saved responses after reload, 360 px and 390 px layouts, cross-account denial through both API and RLS, and a pre-provider HTTP 429. The temporary log and chat were removed, and both accounts’ existing workspace and conversation snapshots matched afterward.

AI-2 is prepared for the existing Vercel deployment. The release commit is local. Production needs the server-side GROQ_API_KEY and a deployment of the commit. AI-3 is outside this release.

### AI Coach Markdown fix

Streaming and saved replies share a GFM renderer, with HTML sanitization and locally bundled syntax highlighting. A desktop and mobile browser test compares the markup before stream completion with the saved and reloaded reply. The same fixture verifies that Groq delta decoding and PostgreSQL readback preserve the Markdown. The fix requires only an application deploy.
