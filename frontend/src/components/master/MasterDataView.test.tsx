import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import MasterDataView from './MasterDataView';
import { I18nProvider } from '../../lib/i18n';
import { ThemeProvider } from '../../lib/theme';
import * as apiMod from '../../lib/api';

vi.mock('../../lib/api', () => ({
  __esModule: true,
  default: {
    listMaster: vi.fn(),
    createMaster: vi.fn(),
    deleteMaster: vi.fn(),
    exportUrl: vi.fn(),
  },
  getToken: () => 'TK',
}));

function renderView() {
  return render(
    <ThemeProvider>
      <I18nProvider>
        <MasterDataView />
      </I18nProvider>
    </ThemeProvider>,
  );
}

describe('MasterDataView', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders warehouse rows from API (default resource)', async () => {
    const api = apiMod as any;
    api.default.listMaster.mockResolvedValue([
      { id: 1, code: 'WH01', name: '320 Main DC', location: 'Main DC', is_active: 1 },
    ]);

    renderView();
    await waitFor(() => expect(screen.getByText('320 Main DC')).toBeInTheDocument());
    expect(api.default.listMaster).toHaveBeenCalledWith('warehouse', expect.objectContaining({ perPage: 200 }));
    expect(screen.getByText('WH01')).toBeInTheDocument();
  });

  it('shows error on API failure', async () => {
    const api = apiMod as any;
    api.default.listMaster.mockRejectedValue(new Error('boom'));
    renderView();
    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
  });

  it('switching resource reloads via listMaster', async () => {
    const api = apiMod as any;
    api.default.listMaster.mockResolvedValue([]);
    renderView();
    await waitFor(() => expect(api.default.listMaster).toHaveBeenCalledWith('warehouse', expect.anything()));
    const sel = screen.getByRole('combobox') as HTMLSelectElement;
    sel.value = 'area';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => expect(api.default.listMaster).toHaveBeenCalledWith('area', expect.anything()));
  });
});
