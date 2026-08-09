import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ImportWizard from './ImportWizard';
import * as apiMod from '../../lib/api';

vi.mock('../../lib/api', () => ({
  __esModule: true,
  default: {
    importPreview: vi.fn(),
    importConfirm: vi.fn(),
    exportUrl: vi.fn(),
  },
  getToken: () => 'TK',
}));

describe('ImportWizard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows preview and confirm imports valid rows', async () => {
    const api = apiMod as any;
    api.default.importPreview.mockResolvedValue({ jobId: 7, total: 2, valid: 2, invalid: 0, errors: [] });
    api.default.importConfirm.mockResolvedValue({ jobId: 7, imported: 2, status: 'COMPLETED' });

    render(<ImportWizard />);
    const file = new File(['x'], 't.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByText('Preview'));

    await waitFor(() => expect(api.default.importPreview).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Confirm Import')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Confirm Import'));
    await waitFor(() => expect(screen.getByText(/Berhasil import 2 baris/)).toBeInTheDocument());
    expect(api.default.importConfirm).toHaveBeenCalledWith('bin', 7);
  });

  it('blocks confirm when invalid rows present', async () => {
    const api = apiMod as any;
    api.default.importPreview.mockResolvedValue({ jobId: 8, total: 1, valid: 0, invalid: 1, errors: [{ row: 2, field: 'rack_code', message: 'not found' }] });

    render(<ImportWizard />);
    const file = new File(['x'], 't.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByText('Preview'));

    await waitFor(() => expect(screen.getByText(/Perbaiki baris invalid/)).toBeInTheDocument());
    expect(api.default.importConfirm).not.toHaveBeenCalled();
  });
});
