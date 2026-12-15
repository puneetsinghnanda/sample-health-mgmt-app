import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Slot } from '../api/types';
import { SlotPicker } from '../components/SlotPicker';

const slot = (label: string, state: Slot['state']): Slot => ({ label, state, start: `2026-10-19T${label}:00+05:30`, end: '' });

describe('SlotPicker (APT-1)', () => {
  it('APT-1: only free slots can be chosen', () => {
    const onSelect = vi.fn();
    render(<SlotPicker slots={[slot('09:00', 'PAST'), slot('09:15', 'BOOKED'), slot('09:30', 'FREE')]} selected={undefined} onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: '09:00' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: '09:15' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: '09:30' }));
    expect(onSelect).toHaveBeenCalledWith('2026-10-19T09:30:00+05:30');
  });

  it('HMS-49 REQ-12 (AC-15): selected, booked and past differ by text and shape, not colour alone', () => {
    const { container } = render(
      <SlotPicker
        slots={[slot('09:00', 'PAST'), slot('09:15', 'BOOKED'), slot('09:30', 'FREE'), slot('09:45', 'FREE')]}
        selected="2026-10-19T09:30:00+05:30"
        onSelect={() => undefined}
      />,
    );
    const past = screen.getByRole('button', { name: '09:00' });
    const booked = screen.getByRole('button', { name: '09:15' });
    const selected = screen.getByRole('button', { name: '09:30' });
    const free = screen.getByRole('button', { name: '09:45' });
    expect(past.textContent).toBe('09:00Past');
    expect(past).toHaveProperty('disabled', true);
    expect(booked.textContent).toBe('09:15Booked');
    expect(booked).toHaveProperty('disabled', true);
    expect(booked.querySelector('.slot-time')).not.toBeNull();
    expect(selected.textContent).toContain('✓');
    expect(selected.getAttribute('aria-pressed')).toBe('true');
    expect(selected.classList.contains('slot-selected')).toBe(true);
    // a free slot that is not chosen carries no marker and no state word
    expect(free.textContent).toBe('09:45');
    expect(free.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.slot-mark')).toHaveLength(1);
  });

  it('HMS-49 REQ-12 edge: with nothing selected no slot shows a check mark', () => {
    render(<SlotPicker slots={[slot('09:30', 'FREE')]} selected={undefined} onSelect={() => undefined} />);
    expect(screen.getByRole('button', { name: '09:30' }).textContent).not.toContain('✓');
  });

  it('says so when the doctor has no availability that day', () => {
    render(<SlotPicker slots={[]} selected={undefined} onSelect={() => undefined} />);
    expect(screen.getByText(/no availability/)).toBeTruthy();
  });
});
