-- UX redesign: remember when a doctor's weekly availability was last changed (shown on the dashboard's
-- "Needs attention" list for bookings that no longer fit, DOC-7). Null until the first change.
ALTER TABLE doctor ADD COLUMN availability_changed_at timestamptz;
