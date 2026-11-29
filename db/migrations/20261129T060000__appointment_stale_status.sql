-- HMS-34: a Scheduled appointment not completed or rescheduled within 24h after its start becomes Stale.
-- The inline CHECKs of 20261016T090300__create_appointments.sql carry Postgres's default names.
ALTER TABLE appointment DROP CONSTRAINT appointment_status_check;
ALTER TABLE appointment ADD CONSTRAINT appointment_status_check
  CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'STALE'));

ALTER TABLE appointment_event DROP CONSTRAINT appointment_event_event_check;
ALTER TABLE appointment_event ADD CONSTRAINT appointment_event_event_check
  CHECK (event IN ('BOOKED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED', 'NO_SHOW', 'STALE'));
