import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { sampleEvents } from '../../test/msw';
import { EventPopup } from './EventPopup';

const event = sampleEvents[0]!; // M4.1 at 35.05, 140.0, depth 10 km

function rows() {
  const dialog = screen.getByRole('dialog', { name: 'Earthquake details' });
  const terms = within(dialog).getAllByRole('term').map((t) => t.textContent);
  const values = within(dialog).getAllByRole('definition').map((d) => d.textContent);
  return Object.fromEntries(terms.map((t, i) => [t, values[i]]));
}

describe('EventPopup', () => {
  it('shows magnitude, place, local time with offset, depth, distance and the USGS link', () => {
    render(<EventPopup event={event} origin={{ lat: 35.68, lon: 139.69 }} originIsMine onClose={() => {}} />);

    expect(screen.getByText('M4.1')).toBeInTheDocument();
    expect(screen.getByText('15 km SW of Kamogawa, Japan')).toBeInTheDocument();
    expect(rows()).toEqual({
      Time: '29 Nov 2026, 23:12 (your time, GMT+7)',
      Depth: '10 km',
      Distance: '75 km from your location',
    });
    const link = screen.getByRole('link', { name: 'View on USGS ↗' });
    expect(link).toHaveAttribute('href', event.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('hides the distance row in the worldwide view', () => {
    render(<EventPopup event={event} origin={null} originIsMine onClose={() => {}} />);
    expect(rows()).toEqual({ Time: '29 Nov 2026, 23:12 (your time, GMT+7)', Depth: '10 km' });
    expect(screen.queryByText('Distance')).not.toBeInTheDocument();
  });

  it('names the search point when it is not the visitor position', () => {
    render(<EventPopup event={event} origin={{ lat: 35.68, lon: 139.69 }} originIsMine={false} onClose={() => {}} />);
    expect(rows().Distance).toBe('75 km from the search point');
  });

  it('focuses the close button on open and closes on ×', async () => {
    const onClose = vi.fn();
    render(<EventPopup event={event} origin={null} originIsMine onClose={onClose} />);
    const close = screen.getByRole('button', { name: 'Close details' });
    expect(close).toHaveFocus();
    await userEvent.click(close);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('uses dark badge text below M4', () => {
    render(<EventPopup event={sampleEvents[1]!} origin={null} originIsMine onClose={() => {}} />);
    expect(screen.getByText('M2.7')).toHaveStyle({ color: '#1B2430' });
  });
});
