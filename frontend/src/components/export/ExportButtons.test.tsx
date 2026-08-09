import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExportButtons from './ExportButtons';
import * as apiMod from '../../lib/api';

vi.mock('../../lib/api', () => ({
  __esModule: true,
  default: {
    exportUrl: vi.fn(() => 'http://x/export/bin'),
  },
  getToken: () => 'TK',
}));

describe('ExportButtons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // mock fetch + DOM URL
    (globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['x'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    });
    (globalThis as any).URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
    // jsdom lacks a.click navigation side effects; stub it
    HTMLAnchorElement.prototype.click = vi.fn();
  });

  it('triggers download with auth header', async () => {
    const api = apiMod as any;
    render(<ExportButtons />);
    fireEvent.click(screen.getByText('Bin'));
    await waitFor(() => expect((globalThis as any).fetch).toHaveBeenCalled());
    const call = (globalThis as any).fetch.mock.calls[0];
    expect(call[0]).toBe('http://x/export/bin');
    expect(call[1].headers.Authorization).toBe('Bearer TK');
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });
});
