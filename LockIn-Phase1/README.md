# LockIn · Phases 1–4

A private placement-prep planner for college, study and gym, with DSA tracking, learning roadmaps, revision planning and a resource vault. The schedule begins Wednesday, 23 December 2026, using Asia/Kolkata. New accounts begin with zero activity.

## Existing LockIn-test project

The project URL and public publishable key are configured in ignored `.env.local`. The Phase 1 SQL migration is already applied: **do not rerun it**. Server cookies and session refresh use the existing `lib/supabase.ts` and `proxy.ts`; the original planner and authentication flow are retained.

Apply each new migration once, in order, to LockIn-test using its SQL Editor or your established migration workflow:

1. [202612210001_phase_two.sql](supabase/migrations/202612210001_phase_two.sql): additive learning/catalog/resource schema and guarded RPC. Already confirmed applied by the user.
2. [202612210002_phase_two_url_constraints.sql](supabase/migrations/202612210002_phase_two_url_constraints.sql): additive URL-validation constraints. Also confirmed applied by the user; the final hosted integration rerun passed.
3. [202612210003_phase_three.sql](supabase/migrations/202612210003_phase_three.sql) adds recovery and exam plans, catch-up sessions, blocking event metadata and focus receipts.
4. [202612210004_phase_three_focus_edit.sql](supabase/migrations/202612210004_phase_three_focus_edit.sql) corrects focus history edits.
5. [202612210005_phase_four.sql](supabase/migrations/202612210005_phase_four.sql) adds weekly review storage, dated reporting and account backup/restore.
6. [202612210006_ai_coach.sql](supabase/migrations/202612210006_ai_coach.sql) adds AI Coach chats and quotas (see AI Coach below).
7. [202612240001_custom_topics.sql](supabase/migrations/202612240001_custom_topics.sql) lets CS Fundamentals, System Design and Full Stack save topics you log yourself. Apply it before deploying the app version with **Log topic**; until then, saving a logged topic fails with “Choose a roadmap topic.”

The migrations preserve Phase 1 tables and user data. Apply them through the signed-in project dashboard or your database migration workflow.

With Node.js 22 or later:

```powershell
npm.cmd ci
npm.cmd run dev
```

For a production preview:

```powershell
npm.cmd run build
npm.cmd run start -- --hostname 127.0.0.1 --port 3001
```

Keep this terminal running. A second server on the same port will fail with EADDRINUSE; use the already-running instance or stop the instance you started before restarting it.

## Fresh project setup

Only for an empty project, apply all migrations in filename order. Copy `.env.example` to `.env.local` and configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The integration scripts intentionally target the authorized LockIn-test project and will refuse another project URL.

Enable email authentication. Set the Supabase Site URL and redirect allowlist to the app's origin and `/auth/confirm` path. With email confirmation enabled, the confirmation email link is:

```text
{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email
```

The callback also accepts a PKCE code. Use one consistent hostname. For deployment, configure the deployed origin, its callback allowlist and the same two public environment variables. No deployment changes are part of Phase 2.

## Using the app

- **Today:** timetable, study missions, study logs, streaks, notes, rest days and commitments, plus learning progress and revision suggestions. Suggestions share existing subject time after logged minutes; deferred work is flagged. Completing learning or reviewing never logs time automatically.
- **Timetable, Calendar, Weekly progress, Focus timer and Gym tracker:** Phase 1 workflows remain available, including dated timetable versions and overrides, retained started missions, manual logs, timer recovery and exercise tracking.
- **DSA tracker:** log problems by pattern, difficulty and status. Add an approach, optional URL, confidence and revision date. Pattern summaries count completed problems from your own log. Edit or delete individual problems.
- **CS Fundamentals:** checklist groups for OS, DBMS, Computer Networks and OOP. Mark completion or edit a topic's notes, confidence and revision estimate. Use **Log topic** on CS Fundamentals, System Design or Full Stack to add something you studied that is not on the roadmap: choose its group (or Other), and it joins that group, the progress count and the revision cycle.
- **System Design:** LLD, HLD, design patterns and case studies, using the same progress and confidence controls.
- **Full Stack:** web foundations, frontend, backend, delivery and five project milestones.
- **Revision Center:** first completion schedules a review after 1 day unless a date is supplied. Recalled then schedules 3, 7, 14 and 30 days from the actual review. The fifth successful review completes the cycle. Again restarts at 1 day. Due/overdue/upcoming views use the current Kolkata date. Manually changing the next date restarts the cycle. Resetting a topic removes its progress and revisions.
- **Resource Vault:** save subject-wise HTTP/HTTPS links and notes; search, edit or delete them. Embedded URL credentials and unsafe schemes are rejected.
- **Schedule tools:** open Today to preview recovery or exam adjustments, review schedule conflicts and reschedule a missed session. Edit the proposed time or duration before saving.
- **Focus:** configure short and long breaks and the number of focus sessions before a long break. Add an optional topic label. The current timer can be recovered in the same browser, and saved entries sync through Supabase.
- **Analytics:** pick a Kolkata week or month to compare planned study time with recorded seconds. Subject totals include actual time distribution and learning completion. Consistency counts completed required missions on closed days. The 53-week heatmap uses recorded study logs and has a date inspector and daily table.
- **Weekly review:** set a minute target for each study subject and save a reflection and next week’s goals. Targets can be updated for the selected week.
- **Backups:** download version 1 JSON or CSV from the authenticated session. Both formats cover the same account records. CSV uses one row per record with JSON in a quoted field so notes, dates and nested planner data round trip. Choose a file in Backups, select a restore mode, and review the transaction preview. Merge inserts missing records and keeps existing IDs. Replace requires typing `RESTORE` and restores the workspace in one transaction. Export a current copy before replacing data.

Confidence ratings are self-assessed from 0 (unrated) to 5 (confident). Roadmap definitions are shared and read-only; personal completion, notes and confidence remain private.

## Browser-only preview

```powershell
node scripts/preview.mjs
```

Open http://127.0.0.1:3000. No package installation or Supabase account is needed for this mode. It uses the same interface and calculations with a separate browser-local persistence adapter. Existing preview data upgrades in place. Preview data never syncs into an authenticated account.

## Verification

Install development dependencies with `npm ci`. The browser suites default to installed Microsoft Edge; change `channel` in the Playwright configs if using a different installed browser.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

`npm test` runs Phase 1 and learning domain regressions plus isolated PostgreSQL migration/RLS tests using PGlite. The latter models Supabase roles and auth.uid; the hosted suites verify actual Supabase authentication. The preview browser suite starts its own isolated server on port 3002 and tests desktop/mobile workflows. Preview screenshots are saved under ignored `test-results/`.

For hosted tests, use two confirmed **disposable** users in LockIn-test. Save these four variables in ignored `.env.local`: `LOCKIN_TEST_EMAIL_A`, `LOCKIN_TEST_PASSWORD_A`, `LOCKIN_TEST_EMAIL_B`, `LOCKIN_TEST_PASSWORD_B`. Do not put test passwords in public variables or commit them. `.env.test.local` is an optional override for the original Phase 1 suite.

Start the production app on port 3001, leave it running, and use a second terminal:

```powershell
node tests/auth-guards.integration.mjs
npm.cmd run test:integration
npm.cmd run test:integration:phase2
npm.cmd run test:browser:live
```

Run the hosted suites sequentially so fixture/baseline assertions do not overlap. They create uniquely identified records, remove their fixtures and sign out. Phase 1 and pre-existing learning snapshots are checked for preservation. Account profiles/default schedules remain. Credentials are loaded without printing their values. The authenticated browser suite disables traces, screenshots and video.

The separate historical pgTAP suite uses a local Supabase CLI/Docker installation with `supabase start` and `supabase test db`. It has not been run in this environment; do not mistake the PostgreSQL or hosted checks for a pgTAP result.

For the Phase 3 hosted suite, start the production app with `npm.cmd run start -- --hostname 127.0.0.1 --port 3003`, then run `npm.cmd run test:integration:phase3` in a second terminal.

Use the same port for `npm.cmd run test:integration:phase4`. It compares authenticated analytics with a unique recorded study log, exercises CSV merge and dry-run replace, verifies both account snapshots after cleanup, and checks the production cookie API.

## Deploy to GitHub and Vercel

1. In GitHub, create an empty **private** repository named `LockIn`. Authenticate with Git Credential Manager or `gh auth login`. The workspace already has a local `main` repository. Run the commands from the workspace root and replace `YOUR-GITHUB-OWNER` with your account or organization. [GitHub import guide](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

   ```powershell
   Set-Location 'C:\Users\ashwi\OneDrive\Documents\Desktop\LockIn'
   git status --short --ignored
   git check-ignore -- .env.local LockIn-Phase1/.env.local LockIn-Phase1/.env.test.local LockIn-Phase1/.vercel/project.json
   git ls-tree -r --name-only HEAD
   ```

   Inspect the committed paths. `LockIn-Phase1/.env.example` is the template. Then run:

   ```powershell
   git remote add origin https://github.com/YOUR-GITHUB-OWNER/LockIn.git
   git push -u origin main
   ```

2. Use the existing **LockIn-test** Supabase project for this production deployment. Its six migrations are already applied. Use its current URL and publishable key in Vercel, and keep its data and accounts in place. Configure Preview separately if you want previews to use a different project.
3. In Vercel, choose **Add New → Project**, connect GitHub and import the repository. Set **Root Directory** to `LockIn-Phase1`, **Framework Preset** to **Next.js**, **Install Command** to `npm ci`, and **Build Command** to `npm run build`. Leave the output directory at the Next.js default. The package requires Node 22 or later. [Vercel Git deploy guide](https://vercel.com/docs/git) · [Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
4. In **Environment Variables**, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for Production. Add Preview values separately if needed. Keep database passwords, Supabase service keys and `LOCKIN_TEST_*` variables on your own machine. Click **Deploy**. Redeploy after changing variables. [Vercel environment variable settings](https://vercel.com/docs/environment-variables/managing-environment-variables)
5. Copy the chosen HTTPS deployment origin. In Supabase **Authentication → URL Configuration**, use that origin as the **Site URL**, and add its exact `/auth/confirm` URL under **Redirect URLs**. Add the corresponding URL for any preview you intend to use, and keep local callbacks if needed. If confirmation email is enabled, use the `RedirectTo` token-hash template above. [Supabase Auth redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls)
6. On the deployed origin, sign in with an existing Supabase account you control. Load Today and Analytics, refresh to check session persistence, download a backup, preview an import, and sign out. If you also want to exercise the email confirmation callback, use a separate account with an inbox you control and verify that the link returns to the production origin.

## Remaining limits

- Account backups restore only into the account that exported them. Browser preview has a separate file scope and supports replace. Git and Vercel instructions assume the repository root is the parent of `LockIn-Phase1`.
- Import requests are capped at 3.5 MB including their JSON envelope. Very large workspaces need a separate administrative export and restore workflow. [Vercel function payload limits](https://vercel.com/docs/functions/limitations)
- Workspace backups cover persisted application data and omit authentication, browser preferences and active focus timers. A merge preserves existing records and does not reconcile divergent schedule versions. A validated replace is the exact restoration path.
- Weekly targets measure minutes by subject. Learning progress shows current completion, and older learning records do not supply historical first-solve counts. The accessibility audit covers employed automated rules, keyboard checks and tested viewports.

## AI Coach · AI-1 and AI-2

AI Coach is available from the sidebar in the authenticated app. It streams study coaching, technical explanations and mock interviews using Groq’s `openai/gpt-oss-120b`. Chats can be created, renamed, deleted and reopened. The interface renders headings, emphasis, lists, safe links and code blocks. Browser-only preview shows the entry point without calling Groq. [Groq model documentation](https://console.groq.com/docs/model/openai/gpt-oss-120b)

For a separate development Supabase database, apply the existing migrations in order followed by [202612210006_ai_coach.sql](supabase/migrations/202612210006_ai_coach.sql). The AI RPC is available in LockIn-test and passed live release testing. The migration enables RLS on the two public chat tables and the private quota ledger. Set `GROQ_API_KEY` in the ignored app-local `.env.local`. Run `npm.cmd run dev`, sign in and open **AI Coach**. The application uses the Supabase publishable key.

Each reply sends the current prompt and up to eight previous chat messages. **Include my study summary with replies** defaults to off. When enabled, Groq receives a compact snapshot of Today’s blocks and mission status, 14 days of daily study totals, weekly minute targets, DSA patterns and selected problem titles, roadmap completion and confidence, due revisions, and the next 14 days of scheduled commitments and exam prep. Commitment titles, links, notes, account identity, calendar descriptions, backup data and reflections are excluded from automatic context. Email addresses and web links in study titles are redacted. Prompts and replies are stored in private Supabase chat tables. Workspace backups retain their existing format and exclude AI chats.

The per-account limit is three reply attempts per rolling minute and 15 per rolling day. Shared limits are eight per minute and 60 per day. Limits apply before Groq is called, and a provider failure still counts as an attempt. Prompts are capped at 2,000 characters, completion requests at 1,250 tokens, and each chat at 200 messages. AI can read the selected summary and write chat history. It has no planner, learning, calendar, or backup mutation tools.

Verification uses `npm.cmd test` for the isolated PostgreSQL migration, ownership, throttling and streaming tests and `npm.cmd run test:browser` for the mobile AI interface with stubbed API responses. For the live suite, build with `npm.cmd run build`, then run `npm.cmd run test:ai:release` to launch a local production server on port 3004. This test uses the configured disposable LockIn-test accounts and one real Groq response. It verifies the study total, chat persistence, account isolation, HTTP 429 and mobile layout, then cleans up its own fixtures. Quota attempts remain counted for their rolling window.

For the approved AI release, open the existing LockIn project in **Vercel → Settings → Environment Variables** and add `GROQ_API_KEY` to **Production** before pushing. Keep both existing Supabase variables pointed at LockIn-test. Use the current Next.js project settings and push the verified `main` commit with `git push origin main`. If the variable is added after a deployment starts, redeploy from Vercel. Once the new deployment is ready, sign in to [LockIn](https://lockin07.vercel.app), open **AI Coach**, send a short message and refresh to check the saved reply. [Vercel environment variable settings](https://vercel.com/docs/environment-variables/managing-environment-variables)

Review [PROJECT_STATUS.md](PROJECT_STATUS.md) for observed results and limits.
