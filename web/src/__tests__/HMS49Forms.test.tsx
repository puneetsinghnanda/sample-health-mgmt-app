import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DaySchedule, DoctorDetail, PatientDetail } from '../api/types';
import { BookAppointmentPage } from '../pages/BookAppointmentPage';
import { DoctorFormPage } from '../pages/DoctorFormPage';
import { PatientFormPage } from '../pages/PatientFormPage';

const DOCTOR: DoctorDetail = {
  id: 1, code: 'D-0001', fullName: 'Test Doctor 001',
  specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' },
  department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, status: 'ACTIVE',
  availability: [], upcoming: [], outsideAvailability: [], appointmentCount: 0,
  noShowsLast30Days: 0, noShowsWindow: { from: '2026-09-20', to: '2026-10-19' }, nextSevenDays: null,
};

const PATIENT: PatientDetail = {
  id: 2, code: 'P-000002', fullName: 'Test Patient 002', dateOfBirth: '1990-01-01', age: 36, gender: 'OTHER',
  phone: '+91 00000 00000', status: 'ACTIVE', registeredAt: '2026-10-01T04:30:00Z', email: 'user@example.com', address: null,
  emergencyContact: { name: null, phone: null },
  medicalHistory: { bloodGroup: null, allergies: [], chronicConditions: [], currentMedications: [], notes: null },
  appointments: [],
};

const START = '2026-10-19T09:30:00+05:30';
const DAY: DaySchedule = {
  doctorId: 1, date: '2026-10-19', slotMinutes: 15, appointments: [],
  slots: [{ start: START, end: '2026-10-19T09:45:00+05:30', label: '09:30', state: 'FREE' }],
} as DaySchedule;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderAt(path: string, fetchMock: (url: string, init?: { method?: string }) => Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => fetchMock(String(url), init)));
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/appointments/new" element={<BookAppointmentPage />} />
        <Route path="/appointments/:id" element={<p>Appointment page</p>} />
        <Route path="/patients/new" element={<PatientFormPage />} />
        <Route path="/patients/:id/edit" element={<PatientFormPage />} />
        <Route path="/doctors/new" element={<DoctorFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The fieldset whose legend reads `name`. */
async function section(name: string): Promise<HTMLElement> {
  return (await screen.findByText(name, { selector: 'legend' })).closest('fieldset')!;
}

const label = (text: string) => new RegExp(`^${text}( \\*)?$`);

describe('Form sections (HMS-49)', () => {
  it('HMS-49 REQ-6, REQ-7 (AC-6): the patient edit form groups its fields under four sections, labels above controls', async () => {
    renderAt('/patients/2/edit', () => json(PATIENT));
    const personal = await section('Personal details');
    for (const f of ['Full name', 'Date of birth', 'Gender', 'Status']) expect(within(personal).getByLabelText(label(f))).toBeTruthy();
    const contact = await section('Contact');
    for (const f of ['Phone', 'Email', 'Address']) expect(within(contact).getByLabelText(label(f))).toBeTruthy();
    const emergency = await section('Emergency contact');
    for (const f of ['Emergency contact name', 'Emergency contact phone']) expect(within(emergency).getByLabelText(label(f))).toBeTruthy();
    const medical = await section('Medical history');
    for (const f of ['Blood group', 'Medical notes']) expect(within(medical).getByLabelText(label(f))).toBeTruthy();
    for (const f of ['Allergies', 'Chronic conditions', 'Current medications']) expect(within(medical).getByText(f)).toBeTruthy();
    // the label comes before its control in the field (label above field)
    const name = within(personal).getByLabelText(label('Full name'));
    const fieldLabel = name.closest('.field')!.querySelector('label')!;
    expect(fieldLabel.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Phone is not in Personal details
    expect(within(personal).queryByLabelText(label('Phone'))).toBeNull();
  });

  it('HMS-49 REQ-7 edge (AC-6): a new patient form has no Status field', async () => {
    renderAt('/patients/new', () => json({}));
    const personal = await section('Personal details');
    expect(within(personal).queryByLabelText(label('Status'))).toBeNull();
  });

  it('HMS-49 REQ-6, REQ-7 (AC-7): the doctor form groups its fields under Profile, Contact and Practice', async () => {
    renderAt('/doctors/new', () => json({ items: [] }));
    const profile = await section('Profile');
    for (const f of ['Full name', 'Specialization', 'Department']) expect(within(profile).getByLabelText(label(f))).toBeTruthy();
    const contact = await section('Contact');
    for (const f of ['Phone', 'Email']) expect(within(contact).getByLabelText(label(f))).toBeTruthy();
    const practice = await section('Practice');
    for (const f of ['Consultation fee \\(₹\\)', 'Slot length \\(minutes\\)', 'Status']) expect(within(practice).getByLabelText(label(f))).toBeTruthy();
    expect(within(practice).queryByLabelText(label('Phone'))).toBeNull();
  });

  it('HMS-49 REQ-6, REQ-7 (AC-8): the book form groups Who, When and Details', async () => {
    renderAt('/appointments/new', () => json({}));
    const who = await section('Who');
    expect(within(who).getByRole('searchbox', { name: 'Search doctor' })).toBeTruthy();
    expect(within(who).getByRole('searchbox', { name: 'Search patient' })).toBeTruthy();
    const when = await section('When');
    expect(within(when).getByLabelText(label('Date'))).toBeTruthy();
    expect(within(when).getByText('Time', { selector: 'legend' })).toBeTruthy();
    const details = await section('Details');
    expect(within(details).getByLabelText(label('Reason for visit'))).toBeTruthy();
  });
});

describe('Error summary (HMS-49)', () => {
  it('HMS-49 REQ-8, REQ-9 (AC-9): an empty book form lists each error under its field and in a linked summary', async () => {
    renderAt('/appointments/new', () => json({}));
    fireEvent.click(await screen.findByRole('button', { name: 'Book' }));
    const summary = document.querySelector('.error-summary') as HTMLElement;
    expect(summary).not.toBeNull();
    const links = within(summary).getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual(['Choose a doctor', 'Choose a patient', 'Choose a free slot']);
    // the same messages sit under their fields
    expect(document.querySelectorAll('.field-error')).toHaveLength(3);
    fireEvent.click(within(summary).getByRole('link', { name: 'Choose a patient' }));
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Search patient' }));
  });

  it('HMS-49 REQ-8, REQ-9 (AC-10): an API 400 field error shows under Phone and in the summary, with no banner', async () => {
    renderAt('/patients/new', (url, init) =>
      init?.method === 'POST'
        ? json({ error: { code: 'VALIDATION', message: 'Invalid input', fields: { phone: 'must be a valid phone number' } } }, 400)
        : json({}),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    const link = await screen.findByRole('link', { name: 'Phone: must be a valid phone number' });
    expect(link.getAttribute('href')).toBe('#field-phone');
    const phone = document.getElementById('field-phone')!;
    expect(phone.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(phone.getAttribute('aria-describedby')!)!.textContent).toBe('must be a valid phone number');
    expect(document.querySelector('.error')).toBeNull();
    expect(screen.queryByText('Invalid input')).toBeNull();
    fireEvent.click(link);
    expect(document.activeElement).toBe(phone);
  });

  it('HMS-49 REQ-9 (AC-11): a 409 with no field errors shows the banner and no summary', async () => {
    const path = `/appointments/new?doctorId=1&patientId=2&date=2026-10-19&start=${encodeURIComponent(START)}`;
    renderAt(path, (url, init) => {
      if (init?.method === 'POST') return json({ error: { code: 'CONFLICT', message: 'That slot was just booked' } }, 409);
      if (url.includes('/slots')) return json(DAY);
      if (url.includes('/api/doctors/1')) return json(DOCTOR);
      return json(PATIENT);
    });
    await screen.findByText(/Test Patient 002/);
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    expect(await screen.findByText('That slot was just booked')).toBeTruthy();
    expect(document.querySelector('.error')).not.toBeNull();
    expect(document.querySelector('.error-summary')).toBeNull();
  });

  it('HMS-49 REQ-9 edge: the doctor form summary links to the availability section', async () => {
    renderAt('/doctors/new', (url, init) =>
      init?.method === 'POST'
        ? json({ error: { code: 'VALIDATION', message: 'Invalid input', fields: { availability: 'blocks must not overlap' } } }, 400)
        : json({ items: [] }),
    );
    fireEvent.change(await screen.findByLabelText(label('Consultation fee \\(₹\\)')), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const link = await screen.findByRole('link', { name: 'Weekly availability: blocks must not overlap' });
    fireEvent.click(link);
    expect(document.activeElement).toBe(document.getElementById('field-availability'));
  });
});
