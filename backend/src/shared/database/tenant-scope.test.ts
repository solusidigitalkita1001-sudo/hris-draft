import type { Prisma } from '@prisma/client';
import { enforceTenantScope, assertTenantCompanyContext } from './tenant-scope';
import { ForbiddenError } from '@/shared/exceptions/AppError';
function params(action: Prisma.PrismaAction, args: Record<string, unknown>, model: Prisma.MiddlewareParams['model'] = 'Employee'): Prisma.MiddlewareParams {
  return { model, action, args, dataPath: [], runInTransaction: false };
}
describe('tenant constraint enforcement', () => {
  it.each(['findMany', 'findUnique', 'count', 'aggregate', 'groupBy', 'updateMany', 'deleteMany'] as const)(
    'intersects forged company filters for %s', async action => {
      const request = params(action, { where: { id: 'foreign', companyId: { in: ['A', 'B'] }, OR: [{ companyId: 'B' }] }, data: { firstName: 'Name' } });
      await enforceTenantScope(request, 'A');
      expect(request.args.where).toEqual({ id: 'foreign', companyId: { in: ['A', 'B'] }, OR: [{ companyId: 'B' }], AND: [{ companyId: 'A' }] });
    },
  );
  it('retains caller AND constraints without allowing them to replace the active company', async () => {
    const request = params('findFirst', { where: { AND: { companyId: 'B' } } });
    await enforceTenantScope(request, 'A');
    expect(request.args.where.AND).toEqual([{ companyId: 'B' }, { companyId: 'A' }]);
  });
  it.each(['create', 'update', 'updateMany'] as const)('rejects cross-company %s payloads', async action => {
    await expect(enforceTenantScope(params(action, { data: { companyId: 'B' } }), 'A')).rejects.toThrow();
    await expect(enforceTenantScope(params(action, { data: { companyId: { set: 'B' } } }), 'A')).rejects.toThrow();
    await expect(enforceTenantScope(params(action, { data: { company: { connect: { id: 'B' } } } }), 'A')).rejects.toThrow();
  });
  it('injects company into creates and validates every createMany row', async () => {
    const request = params('create', { data: { firstName: 'Name' } });
    await enforceTenantScope(request, 'A');
    expect(request.args.data.companyId).toBe('A');
    await expect(enforceTenantScope(params('createMany', { data: [{ companyId: 'A' }, { companyId: 'B' }] }), 'A')).rejects.toThrow();
  });
  it('checks both upsert branches', async () => {
    await expect(enforceTenantScope(params('upsert', { where: { id: 'id' }, create: { companyId: 'B' }, update: {} }), 'A')).rejects.toThrow();
    await expect(enforceTenantScope(params('upsert', { where: { id: 'id' }, create: {}, update: { companyId: 'B' } }), 'A')).rejects.toThrow();
  });
  it.each([
    ['WorkflowInstanceStep', 'instance'], ['WorkflowInstanceLog', 'instance'], ['ExpenseApproval', 'claim'],
    ['LoanInstallment', 'loan'], ['WorkCalendarDay', 'calendar'], ['TrainingSession', 'course'],
    ['ExitClearance', 'resignation'], ['InterviewFeedback', 'interview'], ['FeedbackResponse', 'feedbackRequest'],
    ['PayslipComponent', 'payslip'], ['BenefitDeduction', 'payslip'], ['EmployeeSalaryComponent', 'employeeSalary'],
    ['WorkflowStage', 'template'],
  ] as const)('scopes %s through its parent relation', async (model, relation) => {
    const request = params('findMany', { where: {} }, model);
    await enforceTenantScope(request, 'A');
    expect(request.args.where.AND).toEqual([{ [relation]: { companyId: 'A' } }]);
  });
  it('scopes WorkflowConditionRule through a nested relation path', async () => {
    const request = params('findMany', { where: {} }, 'WorkflowConditionRule');
    await enforceTenantScope(request, 'A');
    expect(request.args.where.AND).toEqual([{ stage: { template: { companyId: 'A' } } }]);
  });
  it('allows company and platform announcements without opening another tenant', async () => {
    const announcement = params('findMany', { where: {} }, 'Announcement');
    await enforceTenantScope(announcement, 'A');
    expect(announcement.args.where.AND).toEqual([{ OR: [{ companyId: 'A' }, { companyId: null }] }]);

    const read = params('findMany', { where: {} }, 'AnnouncementRead');
    await enforceTenantScope(read, 'A');
    expect(read.args.where.AND).toEqual([{
      announcement: { OR: [{ companyId: 'A' }, { companyId: null }] },
    }]);
  });
  it.each(['TaxBracket', 'PtkpTable', 'BpjsReference', 'TerBracket'] as const)(
    'lets %s fall back to platform rows while hiding another tenant override', async model => {
      const read = params('findMany', { where: { year: { lte: 2026 } } }, model);
      await enforceTenantScope(read, 'A');
      expect(read.args.where.AND).toEqual([{ OR: [{ companyId: 'A' }, { companyId: null }] }]);

      // A forged filter cannot widen the constraint to company B.
      const forged = params('findMany', { where: { companyId: 'B' } }, model);
      await enforceTenantScope(forged, 'A');
      expect(forged.args.where.AND).toEqual([{ OR: [{ companyId: 'A' }, { companyId: null }] }]);

      await expect(
        enforceTenantScope(params('create', { data: { companyId: 'B', year: 2026 } }, model), 'A'),
      ).rejects.toThrow(ForbiddenError);
    },
  );
  /**
   * Role sistem hidup di level platform (`companyId = null`) dan memang dipakai
   * setiap tenant — itulah arti `isSystem`. Tanpa relaksasi ini middleware
   * menyaringnya habis, sehingga halaman Role dan Menu Access tampak kosong di
   * produksi dan pembuatan akun karyawan berhenti diam-diam: layar mencari role
   * berkode EMPLOYEE yang tidak pernah bisa ditemukan.
   */
  it('lets a tenant read system roles while keeping another tenant custom role hidden', async () => {
    const read = params('findMany', { where: { deletedAt: null } }, 'Role');
    await enforceTenantScope(read, 'A');
    expect(read.args.where.AND).toEqual([{ OR: [{ companyId: 'A' }, { companyId: null }] }]);

    // Filter yang dipalsukan tetap tidak bisa melebar ke tenant lain.
    const forged = params('findMany', { where: { companyId: 'B' } }, 'Role');
    await enforceTenantScope(forged, 'A');
    expect(forged.args.where.AND).toEqual([{ OR: [{ companyId: 'A' }, { companyId: null }] }]);

    // Menulis tetap persis-company: tenant tidak boleh menitipkan role ke tenant lain.
    await expect(
      enforceTenantScope(params('create', { data: { companyId: 'B', code: 'FORGED' } }, 'Role'), 'A'),
    ).rejects.toThrow(ForbiddenError);
  });

  it('does not allow a tenant to mutate a platform announcement', async () => {
    const announcement = params('update', { where: { id: 'platform' }, data: { title: 'Changed' } }, 'Announcement');
    await enforceTenantScope(announcement, 'A');
    expect(announcement.args.where.AND).toEqual([{ companyId: 'A' }]);
  });
  it('rejects parent reassignment on existing records', async () => {
    await expect(enforceTenantScope(params('update', { where: { id: 'step' }, data: { instanceId: 'foreign' } }, 'WorkflowInstanceStep'), 'A')).rejects.toThrow();
    await expect(enforceTenantScope(params('update', { where: { id: 'rule' }, data: { stageId: 'foreign' } }, 'WorkflowConditionRule'), 'A')).rejects.toThrow();
    await expect(enforceTenantScope(params('update', { where: { id: 'day' }, data: { calendarId: 'foreign' } }, 'WorkCalendarDay'), 'A')).rejects.toThrow();
  });
});

describe('mandatory active-company gate (#9 option 1)', () => {
  it.each([
    'create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert',
    'findMany', 'findUnique', 'findFirst', 'count', 'aggregate', 'groupBy',
  ] as const)('blocks company-less tenant action %s with ForbiddenError', action => {
    expect(() => assertTenantCompanyContext(undefined, 'Employee', action)).toThrow(ForbiddenError);
  });

  it('allows normal tenant enforcement only after a company is selected', () => {
    expect(() => assertTenantCompanyContext('company-A', 'Employee', 'findMany')).not.toThrow();
  });
});
