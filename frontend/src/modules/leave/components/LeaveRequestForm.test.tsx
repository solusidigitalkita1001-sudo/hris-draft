// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LeaveRequestForm } from './LeaveRequestForm';
import { leaveService } from '@/services/leave.service';
import { employeeService } from '@/services/employee.service';
import { I18nProvider } from '@/i18n/provider';

vi.mock('@/services/leave.service', () => ({
  leaveService: { getTypes: vi.fn(), getBalances: vi.fn(), createRequest: vi.fn(), uploadAttachment: vi.fn() },
}));
vi.mock('@/services/employee.service', () => ({ employeeService: { getEmployees: vi.fn() } }));

const employee = (id: string, fullName: string) => ({ id, fullName, employeeNumber: `NO-${id}` });

function employees(rows: Array<{ id: string; fullName: string; employeeNumber: string }>) {
  vi.mocked(employeeService.getEmployees).mockResolvedValue({
    data: rows, total: rows.length, page: 1, limit: 100, totalPages: 1,
  } as never);
}

function renderForm(selfEmployeeId: string | null) {
  return render(
    <I18nProvider>
      <LeaveRequestForm companyId="company-a" selfEmployeeId={selfEmployeeId} onClose={() => {}} />
    </I18nProvider>
  );
}

beforeEach(() => {
  vi.mocked(leaveService.getTypes).mockResolvedValue([
    { id: 'type-annual', companyId: 'company-a', name: 'Cuti Tahunan', code: 'ANNUAL', isPaid: true, isAnnual: true, maxDays: 12, requiresAttachment: false, isActive: true } as never,
  ]);
  vi.mocked(leaveService.getBalances).mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('LeaveRequestForm — pengajuan atas nama karyawan (T-22)', () => {
  it('tidak menampilkan pemilih karyawan saat scope hanya memuat diri sendiri', async () => {
    employees([employee('emp-self', 'Diri Sendiri')]);

    renderForm('emp-self');

    // Saldo tetap dimuat untuk diri sendiri; yang tidak ada hanyalah pilihan
    // karyawan lain — karyawan biasa melihat form yang sama seperti sebelumnya.
    await waitFor(() => expect(leaveService.getBalances).toHaveBeenCalledWith('emp-self'));
    expect(screen.queryByText('Karyawan *')).toBeNull();
  });

  it('menampilkan pemilih karyawan saat scope memuat orang lain', async () => {
    employees([employee('emp-self', 'Diri Sendiri'), employee('emp-other', 'Rekan Satu')]);

    renderForm('emp-self');

    await screen.findByText('Karyawan *');
    // Pilihan awalnya tetap diri sendiri, jadi HR tidak tidak sengaja
    // mengajukan atas nama orang pertama dalam daftar.
    await waitFor(() => expect(leaveService.getBalances).toHaveBeenCalledWith('emp-self'));
    expect(screen.queryByText(/Diajukan atas nama karyawan ini/)).toBeNull();
  });

  it('akun tanpa tautan karyawan jatuh ke karyawan pertama dalam scope-nya', async () => {
    // Inilah akun HR yang dulu tidak bisa membuka form sama sekali: ia tidak
    // punya karyawan sendiri, jadi satu-satunya pengajuan yang masuk akal
    // baginya adalah atas nama orang lain.
    employees([employee('emp-other', 'Rekan Satu')]);

    renderForm(null);

    await screen.findByText('Karyawan *');
    await waitFor(() => expect(leaveService.getBalances).toHaveBeenCalledWith('emp-other'));
    await screen.findByText(/Diajukan atas nama karyawan ini/);
  });

  it('bertahan saat daftar karyawan gagal dimuat', async () => {
    vi.mocked(employeeService.getEmployees).mockRejectedValue(new Error('403'));

    renderForm('emp-self');

    // Kegagalan daftar karyawan menyempitkan form ke diri sendiri, bukan
    // mematikannya: mengajukan untuk diri sendiri tidak butuh daftar itu.
    await waitFor(() => expect(leaveService.getBalances).toHaveBeenCalledWith('emp-self'));
    expect(screen.queryByText('Karyawan *')).toBeNull();
  });
});
