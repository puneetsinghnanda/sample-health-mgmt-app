import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Picker } from '../components/Picker';

const OPTIONS = [
  { id: 1, label: 'Test Doctor 001 (D-0001)' },
  { id: 2, label: 'Test Doctor 002 (D-0002)' },
];

describe('Picker (HMS-49)', () => {
  it('HMS-49 REQ-10, REQ-11, REQ-20 (AC-12): a search field with option rows below; choosing one still calls onChange', async () => {
    const search = vi.fn(async (q: string) => OPTIONS.filter((o) => o.label.includes(q)));
    const onChange = vi.fn();
    render(<Picker id="field-doctorId" label="Doctor" value={undefined} search={search} onChange={onChange} />);
    const input = screen.getByRole('searchbox', { name: 'Search doctor' });
    expect(input.id).toBe('field-doctorId');
    expect(input.classList.contains('picker-search')).toBe(true);
    fireEvent.change(input, { target: { value: '002' } });
    const option = await screen.findByRole('button', { name: 'Test Doctor 002 (D-0002)' });
    expect(option.classList.contains('picker-option')).toBe(true);
    expect(option.classList.contains('link')).toBe(false);
    expect(search).toHaveBeenLastCalledWith('002');
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith(2, 'Test Doctor 002 (D-0002)');
  });

  it('HMS-49 REQ-11 (AC-13): a chosen value shows its label and "Change", which clears the choice as before', () => {
    const onChange = vi.fn();
    render(<Picker label="Doctor" value={1} selectedLabel="Test Doctor 001 (D-0001)" search={async () => OPTIONS} onChange={onChange} />);
    expect(screen.getByText('Test Doctor 001 (D-0001)')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChange).toHaveBeenCalledWith(undefined, '');
  });

  it('HMS-49 REQ-11 (AC-14): a search with no matches still says "No matches"', async () => {
    render(<Picker label="Patient" value={undefined} search={async () => []} onChange={() => undefined} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search patient' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('No matches')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('HMS-49 REQ-9 edge: a field error still shows under the picker', () => {
    render(<Picker label="Doctor" value={undefined} search={async () => []} onChange={() => undefined} error="Choose a doctor" />);
    expect(screen.getByText('Choose a doctor').classList.contains('field-error')).toBe(true);
  });
});
