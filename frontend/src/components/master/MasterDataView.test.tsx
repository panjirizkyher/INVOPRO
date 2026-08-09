import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import MasterDataView from './MasterDataView';
import * as apiMod from '../../lib/api';

vi.mock('../../lib/api', () => ({
  __esModule: true,
  default: {
    listMaster: vi.fn(),
    deleteMaster: vi.fn(),
    exportUrl: vi.fn(),
  },
  getToken: () => 'TK',
}));

describe('MasterDataView', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders bin rows from API', async () => {
    const api = apiMod as any;
    api.default.listMaster.mockResolvedValue({ data: [{ id: 1, bin_code: 'B1', description: 'd', rack_id: 1 }], total: 1 });

    render(<MasterDataView />);
    await waitFor(() => expect(screen.getByText('B1')).toBeInTheDocument());
    expect(api.default.listMaster).toHaveBeenCalledWith('bin', expect.objectContaining({ perPage: 200 }));
  });

  it('shows error on API failure', async () => {
    const api = apiMod as any;
    api.default.listMaster.mockRejectedValue(new Error('boom'));
    render(<MasterDataView />);
    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
  });
});
