// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AdminUsersPage } from './AdminUsersPage';
import { userService } from '@/services/user.service';
import { rbacService } from '@/services/rbac.service';
import { employeeService } from '@/services/employee.service';
import { I18nProvider } from '@/i18n/provider';

vi.mock('@/services/user.service', () => ({
  userService: { getAll: vi.fn(), create: vi.fn(), update: vi.fn(), assignRoles: vi.fn(), remove: vi.fn() },
}));
vi.mock('@/services/rbac.service', () => ({ rbacService: { findAll: vi.fn() } }));
vi.mock('@/services/employee.service', () => ({ employeeService: { getEmployees: vi.fn() } }));
vi.mock('@/stores/company.store', () => ({
  useCompanyStore: () => ({ activeCompany: { id: 'company-a', name: 'Company A' } }),
}));
const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toasts }));

const role = (id: string, code: string, name: string) => ({ id, code, name, scope: 'COMPANY', priority: 0 });

function openCreateForm() {
  fireEvent.click(screen.getByRole('button', { name: /Tambah User/i }));
}

async function fillRequiredFields() {
  fireEvent.change(await screen.findByPlaceholderText('name@company.com'), {
    target: { value: 'baru@example.test' },
  });
  fireEvent.change(screen.getByPlaceholderText('Minimal 8 karakter'), {
    target: { value: 'Rahasia123!' },
  });
}

beforeEach(() => {
  vi.mocked(userService.getAll).mockResolvedValue([]);
  vi.mocked(rbacService.findAll).mockResolvedValue([
    role('role-employee', 'EMPLOYEE', 'Karyawan'),
    role('role-hr', 'HR_STAFF', 'HR Staff'),
  ] as never);
  vi.mocked(employeeService.getEmployees).mockResolvedValue({
    data: [], total: 0, page: 1, limit: 100, totalPages: 0,
  } as never);
  vi.mocked(userService.create).mockResolvedValue({ id: 'user-baru' } as never);
  vi.mocked(userService.assignRoles).mockResolvedValue(undefined as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('AdminUsersPage — pemilih role saat membuat user (T-32)', () => {
  it('menampilkan pemilih role di mode create dengan EMPLOYEE sebagai titik awal', async () => {
    render(<I18nProvider><AdminUsersPage /></I18nProvider>);
    await waitFor(() => expect(rbacService.findAll).toHaveBeenCalled());

    openCreateForm();

    // Dulu bagian ini hanya dirender saat formMode === 'edit', sehingga admin
    // membuat akun tanpa pernah melihat role yang akan diberikan. Dicari lewat
    // baris kode role ("EMPLOYEE • COMPANY"), bukan namanya: "Karyawan" juga
    // nama label field lain di form yang sama.
    await screen.findByText('EMPLOYEE • COMPANY');
    await screen.findByText('HR_STAFF • COMPANY');
    const employeeCheckbox = screen.getAllByRole('checkbox')[0] as HTMLInputElement;
    expect(employeeCheckbox.checked).toBe(true);
  });

  it('mengirim role yang dipilih, bukan selalu EMPLOYEE', async () => {
    render(<I18nProvider><AdminUsersPage /></I18nProvider>);
    await waitFor(() => expect(rbacService.findAll).toHaveBeenCalled());
    openCreateForm();
    await fillRequiredFields();

    const [employeeCheckbox, hrCheckbox] = screen.getAllByRole('checkbox');
    fireEvent.click(hrCheckbox);          // tambah HR Staff
    fireEvent.click(employeeCheckbox);    // lepas EMPLOYEE — akun HR murni

    fireEvent.click(screen.getByRole('button', { name: /Buat User/i }));

    await waitFor(() => expect(userService.assignRoles).toHaveBeenCalledWith('user-baru', {
      roleIds: ['role-hr'],
      companyId: 'company-a',
      scopeType: 'COMPANY',
    }));
  });

  it('menolak dengan pesan saat tidak ada role yang dipilih', async () => {
    render(<I18nProvider><AdminUsersPage /></I18nProvider>);
    await waitFor(() => expect(rbacService.findAll).toHaveBeenCalled());
    openCreateForm();
    await fillRequiredFields();

    fireEvent.click(screen.getAllByRole('checkbox')[0]); // lepas EMPLOYEE, tidak ada pengganti
    fireEvent.click(screen.getByRole('button', { name: /Buat User/i }));

    // Penting: BERSUARA. Versi lama form ini berhenti diam-diam saat role yang
    // dibutuhkannya tidak ada, dan itulah yang membuat tombolnya terasa mati.
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(userService.create).not.toHaveBeenCalled();
  });
});
