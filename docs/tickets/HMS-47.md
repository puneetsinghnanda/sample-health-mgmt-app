# HMS-47 Show a doctor's week as a calendar grid on the doctor page

As front-desk staff, I want to see a doctor's whole week as a calendar grid, so that I can spot open time at a glance and book into it without opening each day.

The doctor page shows the doctor's details, weekly availability, upcoming appointments, day schedule (PRD DOC-3), No-shows in the last 30 days (HMS-7) and a "Next 7 days" summary (HMS-9). The day schedule shows one day's slots, booked and free (APT-1, APT-10). There is no view that shows the slots of several days together.

Acceptance criteria:
1. The doctor page has a section "Week calendar" showing 7 day columns (Monday to Sunday, hospital time zone) and one row per slot time, for the week that contains the selected date. It opens on the current week.
2. Each cell shows the slot as Booked (with the patient's name), Free, or Past. A slot is Booked or Free exactly as the day schedule shows it for that day (APT-2, APT-10); slots that have already passed show as Past.
3. A day or time outside the doctor's availability for that weekday shows as an empty, unavailable cell.
4. "Previous week", "Next week" and "This week" controls change the week shown. Weeks in the past can be viewed but have no Free cells.
5. Clicking a Free cell opens the existing booking page with that doctor, date and start time already chosen. Clicking a Booked cell opens that appointment's detail page.
6. A day column header links to the day schedule for that date.
7. An inactive doctor shows no "Week calendar" section.
8. The rest of the doctor page is unchanged.
9. The calendar needs no new data store: any new API endpoint reuses the slot logic behind `GET /api/doctors/:id/slots` and is covered by a test that names its requirement ID.
