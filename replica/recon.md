# Recon map: Asana (web)

Scope: team work tracking. Projects, tasks, project views, personal task list, notifications, goals, rules, reporting, Google Workspace.
For: small teams on Google Workspace.
Date: 2026-12-26. Method: public pages only. No account, page source or private API was used, and no screenshots were saved.

## Sources

| # | source | URL |
| --- | --- | --- |
| 1 | feature list | https://help.asana.com/s/article/all-asana-features |
| 2 | feature overview | https://asana.com/features.md |
| 3 | pricing | https://asana.com/pricing |
| 4 | public API docs | https://developers.asana.com/docs/object-hierarchy |
| 5 | Google Workspace page | https://asana.com/google-workspace.md |
| 6 | Workspace Marketplace listing | https://workspace.google.com/marketplace/app/asana/1032199425885 |

## Core loop

A team turns work into tasks with one owner and one date, then sees the same tasks in the view each person prefers.

## Screens

| ID | screen | route | purpose | states |
| --- | --- | --- | --- | --- |
| S01 | Sign up / sign in | /signup, /login | enter with email or Google | empty, error |
| S02 | Create workspace | /onboarding | name the workspace | empty, error |
| S03 | Accept invite | /invite/[token] | join a workspace | valid, expired |
| S04 | Home | /home | today's work and projects | empty, filled |
| S05 | My tasks | /tasks | personal list by due date | empty, filled |
| S06 | Inbox | /inbox | notifications | empty, unread, read |
| S07 | Projects | /projects | all projects with status and progress | empty, filled |
| S08 | Project list | /p/[id]?view=list | sections and rows | empty, filled, filtered |
| S09 | Project board | ?view=board | columns, drag and drop | empty, filled |
| S10 | Project timeline | ?view=timeline | bars and dependencies | empty, filled |
| S11 | Project calendar | ?view=calendar | month grid | empty, filled |
| S12 | Project dashboard | ?view=dashboard | counts and charts | empty, filled |
| S13 | Project overview | ?view=overview | brief, members, status updates | empty, filled |
| S14 | Project automation and fields | ?view=setup | rules, custom fields, Google | empty, filled |
| S15 | Task pane | ?task=[id] | all task detail | loading, filled, no access |
| S16 | Goals | /goals | targets and progress | empty, filled |
| S17 | People | /team | members, roles, invites | filled, no permission |
| S18 | Settings | /settings | profile, Google, API tokens | connected, not connected |
| S19 | Search | overlay | find tasks and projects | empty, results |

## Flows

```
F01 Start a team        S01 -> S02 -> S04
F02 Run a project       S07 -> S08 -> S15 -> S09   edge: long names, no sections, two people editing
F03 Do my work          S05 -> S15 -> complete     edge: blocked by a dependency
F04 Get told            S15 comment or assign -> S06
F05 Bring in a teammate S17 -> S03 -> S04          edge: expired link, wrong role
F06 Connect Google      S18 -> Google consent -> S18  edge: refused scope, revoked token
F07 Automate            S14 -> S09 move -> rule runs   edge: rule loops
F08 Report              S12, S13, export            edge: empty project
```

## Data model (inferred from source 4)

User n-n Workspace. Workspace 1-n Project, Goal. Project 1-n Section, Task, Rule, Field, Status update.
Task has one assignee, many followers, comments, attachments, subtasks, dependencies. Confidence: high.
Upstream lets a task live in many projects. This build keeps one project per task. See features.csv.

## Out of scope

Their integration marketplace, their mobile apps, their AI features, their brand, copy and artwork.

## Size

Screens 19, flows 8, entities 20. Hard parts: ordering under concurrent edits, Google sync, access control. Size: L, cut to the core.

## Feature matrix

See features.csv and parity.md.
