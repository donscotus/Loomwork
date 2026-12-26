# Loomwork

Projects and tasks for teams on Google Workspace. Next.js, TypeScript and Postgres.

Loomwork is a working name. Change it in `lib/config.ts` and `integrations/gmail-addon/appsscript.json`. Check trademarks and domains before you launch.

## What it does

- Projects with list, board, timeline, calendar and dashboard views
- Tasks with owners, dates, subtasks, dependencies, custom fields, comments, approvals, milestones and repeats
- My tasks, inbox, search, goals, status updates, rules
- Private projects, roles and invite links
- Google sign-in, Calendar sync, Drive files, Sheets export, Chat alerts, Gmail add-on
- CSV export and a small task API

## Run it on your computer

You need Node 20.9 or later and Postgres 14 or later.

```bash
npm install
cp .env.example .env.local     # fill in the four required values
npm run migrate
npm run dev                    # http://localhost:3000
```

Google features stay hidden until you add Google keys. See [docs/GOOGLE_SETUP.md](docs/GOOGLE_SETUP.md).

## Put it online

1. Create a Postgres database, on Supabase or Neon for example.
2. Import this repo into Vercel, or any host that runs Node.
3. Set the variables from `.env.example`. Set `DATABASE_SSL=require`. If the host uses its own certificate authority, put the certificate in `DATABASE_CA`.
4. Run `npm run migrate` once against the live database.
5. Call `/api/cron` on a schedule with the header `Authorization: Bearer CRON_SECRET`. `vercel.json` does this once a day on Vercel. Every 10 minutes gives faster calendar retries.
6. Open `/api/health`. It answers `{"ok":true}` when the database is ready.

Keep `ENCRYPTION_KEY` safe. If you lose it, people have to connect Google again.

## Test it

```bash
createdb loomwork_test
npm run build
npx playwright install chromium
TEST_DATABASE_URL=postgres://localhost/loomwork_test npm test
```

The tests use a stand-in for Google, so they need no keys. They never touch a real Google account.

## Task API

Create a token in Settings.

```bash
curl -X POST https://YOUR-APP/api/v1/tasks \
  -H "Authorization: Bearer loom_..." -H "Content-Type: application/json" \
  -d '{"title":"Call the supplier","due_on":"2027-01-15","assign_me":true}'
```

`GET /api/v1/tasks` lists your tasks. `GET /api/v1/projects` lists your projects.

## Where things are

| path | holds |
| --- | --- |
| `db/` | database schema |
| `lib/actions.ts` | every operation, with its input rules and who may run it |
| `lib/domain.ts` | task logic, rules, notifications |
| `lib/google.ts` | Calendar, Drive, Sheets and Chat |
| `components/`, `app/` | screens |
| `integrations/gmail-addon/` | the Gmail add-on |
| `e2e/` | tests |
| `replica/` | research notes, feature matrix, test plan and known gaps |

## Known gaps

- A task belongs to one project.
- No file uploads. Attach Drive files or links.
- Calendar sync goes one way, from the app to Google.
- No intake forms and no native mobile apps.
- Other people's changes show up within 15 seconds, not at once.
