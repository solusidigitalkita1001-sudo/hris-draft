// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminAuditLogPage } from './AdminAuditLogPage';
import { auditLogService } from '@/services/audit-log.service';
import { I18nProvider } from '@/i18n/provider';

vi.mock('@/services/audit-log.service', () => ({
  auditLogService: { getAll: vi.fn(), exportCsv: vi.fn() },
}));
vi.mock('@/stores/company.store', () => ({
  useCompanyStore: () => ({ activeCompany: { id: 'company-a', name: 'Company A' } }),
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const lastCall = () => vi.mocked(auditLogService.getAll).mock.calls.at(-1)?.[0];

// Halaman ini memakai useNavigate untuk membuka detail baris, jadi ia butuh
// router di sekelilingnya.
const renderPage = () => render(
  <MemoryRouter><I18nProvider><AdminAuditLogPage /></I18nProvider></MemoryRouter>
);

beforeEach(() => {
  vi.mocked(auditLogService.getAll).mockResolvedValue({
    data: [],
    meta: { page: 1, limit: 50, total: 0, totalPages: 1 },
  } as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('AdminAuditLogPage — banjir akses lintas-tenant (T-35)', () => {
  it('mengecualikan SUPER_ADMIN_TENANT_ACCESS secara bawaan', async () => {
    renderPage();

    // Disaring di kueri, bukan setelah halaman terambil: kalau tidak, jumlah
    // halaman akan berbohong tentang apa yang sebenarnya ditampilkan.
    await waitFor(() => expect(lastCall()?.excludeActions).toBe('SUPER_ADMIN_TENANT_ACCESS'));
  });

  it('memunculkannya kembali lewat sakelar, tanpa menyentuh pencatatannya', async () => {
    renderPage();
    await waitFor(() => expect(auditLogService.getAll).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan akses lintas-tenant' }));

    // Auditor tetap bisa melihat semuanya — barisnya tidak pernah dihapus,
    // hanya disembunyikan dari tampilan bawaan.
    await waitFor(() => expect(lastCall()?.excludeActions).toBeUndefined());
    await screen.findByRole('button', { name: 'Sembunyikan akses lintas-tenant' });
  });

  it('ekspor CSV mengikuti saringan yang sedang berlaku', async () => {
    vi.mocked(auditLogService.exportCsv).mockResolvedValue(new Blob(['x']) as never);
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.defineProperty(window, 'URL', {
      value: { createObjectURL, revokeObjectURL: vi.fn() },
      writable: true,
    });

    renderPage();
    await waitFor(() => expect(auditLogService.getAll).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /Export/i }));

    // Berkas yang berisi ribuan baris yang sengaja disembunyikan dari layar
    // bukan ekspor dari apa yang dilihat pemakainya.
    await waitFor(() => expect(vi.mocked(auditLogService.exportCsv).mock.calls.at(-1)?.[0].excludeActions)
      .toBe('SUPER_ADMIN_TENANT_ACCESS'));
  });
});
