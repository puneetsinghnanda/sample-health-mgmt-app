# HMS-47 manual run: process, time and token log

Same ticket ([HMS-47](HMS-47.md)) built by hand in one Claude Code session (Sonnet 5.5, high effort) instead of through the
AI Skill Library, using the same method: ticket, then an `impl` commit, then a `ut` commit, on its own branch.
Purpose: a baseline to compare against the TSL run of the same ticket.

## Method (mirrors the TSL stages)

| Stage | What was done | Commit |
| --- | --- | --- |
| Read | Ticket, PRD §4.3 (APT-1/2/10), `slots.ts`, `doctorService.ts` (day schedule and HMS-9 next 7 days), `DoctorDetailPage`, `BookAppointmentPage`, existing tests | n/a |
| Design | New `GET /api/doctors/:id/week?date=` returns the 7 days of the Monday-to-Sunday week. It reuses the day schedule's slot rule via one shared `slotViews` helper (REQ-9). One appointment query per week. UI: `WeekCalendar` component | n/a |
| impl a1 | API endpoint and service, web types/client, `WeekCalendar`, date helpers, styles, wired into the doctor page for Active doctors only | `318c7d0` |
| ut a1 | 8 API tests (`api/test/doctors-week.test.ts`), 6 component tests, 3 doctor-page tests; fixed the page test's fetch mock | `af5c625` |
| Verify | `npm run lint`, `typecheck`, `build`, `npm test` (API tests ran against a throwaway PostgreSQL 16) | n/a |

Acceptance criteria to tests: REQ-1/2/3/9 in `doctors-week.test.ts` and `WeekCalendar.test.tsx`; REQ-4 (week controls, past weeks
have no Free) in both; REQ-5/6 (links) in `WeekCalendar.test.tsx`; REQ-7/8 in `DoctorDetailPage.test.tsx`.

## Result

- 12 files, +390 / -6 lines (about 190 production, 200 test).
- Lint clean, typecheck clean, build OK. Tests: db 8, api 110, web 44, all passing (the 14 new tests included).
- One test failed on the first full run: my own wrong assumption about the fixed test clock (08:00, so 09:00 is not yet Past). Fixed in the test, not the code.
- Environment friction (not product work): npm cache owned by root (used a scratch cache), and Homebrew PostgreSQL needed `LC_ALL=en_US.UTF-8` and `PG_BIN` to start for the DB tests.

## Time (wall clock, from `date` in the session)

| Mark | UTC |
| --- | --- |
| First command, after reading the request | 11:22:12 |
| impl a1 committed | 11:23:27 |
| ut a1 committed (all green) | 11:24:46 |
| **Total** | **about 2 min 34 s** |

The clock started at my first command, so it excludes the model time spent before it. The two commits' own timestamps (16:53:27 and 16:54:46 IST) agree.

## Tokens

The app does not expose billed input/output tokens per session, so the exact total is not available. What it does report:

| Measure | Start | End |
| --- | --- | --- |
| This session's context tokens | 101,551 | 140,776 |
| Growth during the run | | about 39,000 |
| 5-hour plan limit used | 44% | 46% |
| Weekly plan limit used | 6% | 7% |

The 101k at the start is mostly fixed overhead (tool definitions about 28k, system tools 14k, system prompt 11k, skills 7k) plus
the earlier feature-ideas conversation. Context growth of about 39k is the closest honest figure for the work itself; it is not a billed
input+output count, since every turn re-reads the context. For the TSL comparison, read the TSL session's own usage the same way.

## Notes for comparison with TSL

- Manual run had no design/threat-model/review stages, which the TSL history suggests exist (HMS-9's tests cite a design and threat model). It is faster but less audited.
- Work was done in a separate git worktree (`manual/HMS-47`) so it could not collide with the TSL run writing to the same repository.
