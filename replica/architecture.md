# Architecture

| layer | choice | why |
| --- | --- | --- |
| web | Next.js App Router, TypeScript | one codebase for screens and API |
| database | Postgres, plain SQL through pg | runs on any host |
| sign-in | own sessions plus Google OAuth | no third-party account needed |
| jobs | a queue table, drained after each change and by cron | no extra service |
| email | Resend, optional | password reset and alerts |

Schema: `db/001_init.sql`. Two SQL functions, `can_see_project` and `can_see_task`, decide who sees what. Row level security is on with no policies, so a host's automatic API exposes nothing.

API: `POST /api/rpc/[action]`. Each action in `lib/actions.ts` lists its access level, input schema and handler.

The parts that bite: dates are plain dates, so time zones do not shift them. Moves lock the section row. Rules stop after five steps. Calendar events use the task ID, so a retry never makes a duplicate.
