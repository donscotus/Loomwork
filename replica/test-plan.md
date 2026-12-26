# Test plan

18 automated tests in `e2e/`, all passing on 2026-12-26. They run against a real Postgres database and a stand-in for Google.

| flow | covered by |
| --- | --- |
| F01, F03 | ui.spec: sign up, make a project, add a task, finish it |
| F02 | ui.spec: drag a card. api.spec: order under many moves |
| F04 | ui.spec: inbox. api.spec: mentions, approvals |
| F05 | ui.spec: invite link. api.spec: roles |
| F06 | api.spec: Google sign-in, calendar, Sheets, Chat, revoked access |
| F07 | ui.spec and api.spec: rules |
| F08 | api.spec: CSV |
| all screens | axe accessibility scan and no sideways scroll at 1440 and 390 px |

Not tested: real Google accounts, the Drive picker window, the Gmail add-on inside Gmail, real email, Safari and Firefox, heavy load.
