jest.mock('@/shared/database/prisma', () => {
  const makeMockModel = () => ({
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({}),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    delete: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    upsert: jest.fn().mockResolvedValue({}),
    count: jest.fn().mockResolvedValue(0),
    aggregate: jest.fn().mockResolvedValue({}),
    groupBy: jest.fn().mockResolvedValue([]),
  });

  const internalStore = new Map<string | symbol, any>();

  const prismaMock: any = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '$use') return jest.fn();
        if (prop === '$on') return jest.fn();
        if (prop === '$connect') return jest.fn().mockResolvedValue(true);
        if (prop === '$disconnect') return jest.fn().mockResolvedValue(true);
        if (prop === '$transaction')
          return jest.fn().mockImplementation(async (cb: any) => cb(prismaMock));
        if (prop === '$queryRaw') return jest.fn().mockResolvedValue([]);
        if (prop === '$executeRaw') return jest.fn().mockResolvedValue(0);
        if (typeof prop === 'symbol') {
          if (prop === Symbol.iterator) return (undefined as any);
          if (prop === Symbol.toStringTag) return 'PrismaClient';
          return undefined as any;
        }
        if (prop === 'then' || prop === 'catch' || prop === 'finally') {
          return undefined as any;
        }
        if (!internalStore.has(prop)) {
          internalStore.set(prop, makeMockModel());
        }
        return internalStore.get(prop);
      },
      set: (_target, prop, value) => {
        internalStore.set(prop, value);
        return true;
      },
      has: (_target, prop) => {
        return internalStore.has(prop);
      },
    }
  );

  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
    prismaRead: prismaMock,
    testDatabaseConnection: jest.fn().mockResolvedValue(true),
    disconnectDatabase: jest.fn().mockResolvedValue(true),
  };
});

// Run advisory-lock operations directly against the mocked prisma (the Proxy's
// $queryRaw returns [] so the real GET_LOCK check would falsely time out).
jest.mock('@/shared/database/advisory-lock', () => ({
  withDatabaseAdvisoryLock: (_ns: string, _key: string, op: (tx: any) => any) =>
    op(require('@/shared/database/prisma').default), // eslint-disable-line @typescript-eslint/no-require-imports -- jest.mock factories are hoisted above imports; require is required inside the factory
}));

import { leaveService } from '@/modules/leave/leave.service';
import { employeeLoanService } from '@/modules/employee-loan/employee-loan.service';
import { travelExpenseService } from '@/modules/travel-expense/travel-expense.service';
import { workCalendarService } from '@/modules/work-calendar/work-calendar.service';
import { attendanceService } from '@/modules/attendance/attendance.service';
import { workflowEngineRepository } from '@/modules/workflow-engine/workflow-engine.repository';
import prisma from '@/shared/database/prisma';
import { NotFoundError, ForbiddenError } from '@/shared/exceptions/AppError';
import {
  runAs,
  userCompanyA,
  userCompanyB,
  userEmployeeA,
  userSuperAdmin,
  userGroupAdmin,
  COMPANY_A_ID,
  COMPANY_B_ID,
  EMPLOYEE_A_ID,
  EMPLOYEE_B_ID,
  USER_A_ID,
  USER_B_ID,
  USER_SUPERADMIN_ID,
  clearAllPrismaMocks,
  buildWorkflowInstance,
} from '../helpers/setupTestApp';

describe('CompanyScope Cross-Tenant Access Prevention (Fase A.6)', () => {
  beforeEach(() => {
    clearAllPrismaMocks();
  });

  afterEach(() => {
    clearAllPrismaMocks();
  });

  describe('Leave Module (A.1 endpoints)', () => {
    it('findLeaveRequestById company B oleh user company A non-admin → NotFoundError', async () => {
      jest.spyOn(prisma.leaveRequest, 'findUnique').mockResolvedValue({
        id: 'leave-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
        status: 'PENDING',
      } as any);

      await expect(
        runAs(userCompanyA(), () => leaveService.findLeaveRequestById('leave-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findLeaveRequestById company A oleh user company A → sukses (tidak throw)', async () => {
      const mockData = {
        id: 'leave-A-001',
        companyId: COMPANY_A_ID,
        employeeId: EMPLOYEE_A_ID,
        status: 'PENDING',
      };
      jest.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue(mockData as any);

      const result = await runAs(userCompanyA(), () =>
        leaveService.findLeaveRequestById('leave-A-001')
      );
      expect(result).toBeDefined();
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('applyWorkflowAction leave company B oleh user A → NotFound via findLeaveRequestById', async () => {
      jest.spyOn(prisma.leaveRequest, 'findUnique').mockResolvedValue({
        id: 'leave-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          leaveService.applyWorkflowAction(
            'leave-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('getLeaveWorkflow company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-leave-B',
        companyId: COMPANY_B_ID,
        referenceType: 'LEAVE_REQUEST',
        referenceId: 'leave-B-001',
      } as any);

      await expect(
        runAs(userCompanyA(), () => leaveService.getLeaveWorkflow('leave-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('getLeaveWorkflow company A oleh user A → tidak throw', async () => {
      const mockWf = {
        id: 'wf-leave-A',
        companyId: COMPANY_A_ID,
        referenceType: 'LEAVE_REQUEST',
        referenceId: 'leave-A-001',
        steps: [],
        logs: [],
        template: { id: 'tpl', name: 'tpl', approvalType: 'LEAVE_REQUEST' },
      };
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue(mockWf as any);

      const result = await runAs(userCompanyA(), () =>
        leaveService.getLeaveWorkflow('leave-A-001')
      );
      expect(result).toBeDefined();
    });
  });

  describe('Employee Loan Module (A.2)', () => {
    it('findById loan company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.loan, 'findUnique').mockResolvedValue({
        id: 'loan-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => employeeLoanService.findById('loan-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findById loan company A oleh user A → sukses', async () => {
      const mock = { id: 'loan-A-001', companyId: COMPANY_A_ID, employeeId: EMPLOYEE_A_ID };
      jest.spyOn(prisma.loan, 'findUnique').mockResolvedValue(mock as any);

      const result = await runAs(userCompanyA(), () =>
        employeeLoanService.findById('loan-A-001')
      );
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('getWorkflow loan company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-loan-B',
        companyId: COMPANY_B_ID,
        referenceType: 'LOAN_REQUEST',
        referenceId: 'loan-B-001',
      } as any);

      await expect(
        runAs(userCompanyA(), () => employeeLoanService.getWorkflow('loan-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('applyWorkflowAction loan B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.loan, 'findUnique').mockResolvedValue({
        id: 'loan-B-001',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          employeeLoanService.applyWorkflowAction(
            'loan-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('Travel Expense Trip + Claim (A.2)', () => {
    it('findTripById company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.businessTrip, 'findUnique').mockResolvedValue({
        id: 'trip-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => travelExpenseService.findTripById('trip-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findTripById company A oleh user A → sukses', async () => {
      const mock = { id: 'trip-A-001', companyId: COMPANY_A_ID, employeeId: EMPLOYEE_A_ID };
      jest.spyOn(prisma.businessTrip, 'findUnique').mockResolvedValue(mock as any);

      const result = await runAs(userCompanyA(), () =>
        travelExpenseService.findTripById('trip-A-001')
      );
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('getTripWorkflow trip B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-trip-B',
        companyId: COMPANY_B_ID,
        referenceType: 'BUSINESS_TRIP',
        referenceId: 'trip-B-001',
      } as any);

      await expect(
        runAs(userCompanyA(), () => travelExpenseService.getTripWorkflow('trip-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('applyTripWorkflowAction trip B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.businessTrip, 'findUnique').mockResolvedValue({
        id: 'trip-B-001',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          travelExpenseService.applyTripWorkflowAction(
            'trip-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('findClaimById company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.expenseClaim, 'findUnique').mockResolvedValue({
        id: 'claim-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => travelExpenseService.findClaimById('claim-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findClaimById company A oleh user A → sukses', async () => {
      const mock = { id: 'claim-A-001', companyId: COMPANY_A_ID, employeeId: EMPLOYEE_A_ID };
      jest.spyOn(prisma.expenseClaim, 'findUnique').mockResolvedValue(mock as any);

      const result = await runAs(userCompanyA(), () =>
        travelExpenseService.findClaimById('claim-A-001')
      );
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('getClaimWorkflow claim B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-claim-B',
        companyId: COMPANY_B_ID,
        referenceType: 'EXPENSE_CLAIM',
        referenceId: 'claim-B-001',
      } as any);

      await expect(
        runAs(userCompanyA(), () => travelExpenseService.getClaimWorkflow('claim-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('applyClaimWorkflowAction claim B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.expenseClaim, 'findUnique').mockResolvedValue({
        id: 'claim-B-001',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          travelExpenseService.applyClaimWorkflowAction(
            'claim-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('Shift Swap (A.3)', () => {
    it('findShiftSwapById company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.shiftSwapRequest, 'findUnique').mockResolvedValue({
        id: 'swap-B-001',
        companyId: COMPANY_B_ID,
        requesterEmployeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => workCalendarService.findShiftSwapById('swap-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findShiftSwapById company A oleh user A → sukses', async () => {
      const mock = {
        id: 'swap-A-001',
        companyId: COMPANY_A_ID,
        requesterEmployeeId: EMPLOYEE_A_ID,
      };
      jest.spyOn(prisma.shiftSwapRequest, 'findFirst').mockResolvedValue(mock as any);

      const result = await runAs(userCompanyA(), () =>
        workCalendarService.findShiftSwapById('swap-A-001')
      );
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('applyShiftSwapWorkflowAction swap B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.shiftSwapRequest, 'findUnique').mockResolvedValue({
        id: 'swap-B-001',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          workCalendarService.applyShiftSwapWorkflowAction(
            'swap-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            null,
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('getShiftSwapWorkflow swap B oleh user A → NotFoundError (via scope check)', async () => {
      jest.spyOn(prisma.shiftSwapRequest, 'findUnique').mockResolvedValue({
        id: 'swap-B-001',
        companyId: COMPANY_B_ID,
      } as any);
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-swap-B',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => workCalendarService.getShiftSwapWorkflow('swap-B-001'))
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('Overtime Request (A.3)', () => {
    it('findOvertimeById company B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.overtimeRequest, 'findUnique').mockResolvedValue({
        id: 'ot-B-001',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => attendanceService.findOvertimeById('ot-B-001'))
      ).rejects.toThrow(NotFoundError);
    });

    it('findOvertimeById company A oleh user A → sukses', async () => {
      const mock = { id: 'ot-A-001', companyId: COMPANY_A_ID, employeeId: EMPLOYEE_A_ID };
      jest.spyOn(prisma.overtimeRequest, 'findFirst').mockResolvedValue(mock as any);

      const result = await runAs(userCompanyA(), () =>
        attendanceService.findOvertimeById('ot-A-001')
      );
      expect(result.companyId).toBe(COMPANY_A_ID);
    });

    it('applyOvertimeWorkflowAction ot B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.overtimeRequest, 'findUnique').mockResolvedValue({
        id: 'ot-B-001',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          attendanceService.applyOvertimeWorkflowAction(
            'ot-B-001',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'ok' }
          )
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('getOvertimeWorkflow ot B oleh user A → NotFoundError', async () => {
      jest.spyOn(prisma.overtimeRequest, 'findUnique').mockResolvedValue({
        id: 'ot-B-001',
        companyId: COMPANY_B_ID,
      } as any);
      jest.spyOn(prisma.workflowInstance, 'findFirst').mockResolvedValue({
        id: 'wf-ot-B',
        companyId: COMPANY_B_ID,
      } as any);

      await expect(
        runAs(userCompanyA(), () => attendanceService.getOvertimeWorkflow('ot-B-001'))
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('Workflow Engine Module', () => {
    it('findInstanceById instance company B oleh user A non-admin → NotFoundError', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-instance-B',
        companyId: COMPANY_B_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        template: { stages: [] },
        steps: [],
        logs: [],
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          workflowEngineRepository.findInstanceById('wf-instance-B')
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('findInstanceById instance company A oleh user A → tidak throw', async () => {
      const wf = buildWorkflowInstance({ id: 'wf-instance-A', companyId: COMPANY_A_ID });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        template: { stages: [] },
        steps: [],
        logs: [],
      } as any);

      const result = await runAs(userCompanyA(), () =>
        workflowEngineRepository.findInstanceById('wf-instance-A')
      );
      expect(result).toBeDefined();
    });

    it('applyAction self approve (requesterId===userId non SUPER) → ForbiddenError', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-instance-B-2',
        companyId: COMPANY_B_ID,
        requesterId: USER_B_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        steps: [
          {
            id: 'step-1',
            level: 1,
            isCurrent: true,
            status: 'PENDING',
            approverRoleCode: 'HR_STAFF',
          },
        ],
      } as any);

      await expect(
        runAs(userCompanyB(), () =>
          workflowEngineRepository.applyAction(
            'wf-instance-B-2',
            USER_B_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'self-approve' }
          )
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it('applyAction non-approver role → ForbiddenError "not allowed to act"', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-instance-A-2',
        companyId: COMPANY_A_ID,
        requesterId: USER_B_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        steps: [
          {
            id: 'step-1',
            level: 1,
            isCurrent: true,
            status: 'PENDING',
            approverRoleCode: 'MANAGER',
            approverId: 'some-other-user',
          },
        ],
      } as any);

      await expect(
        runAs(userCompanyA(['EMPLOYEE']), () =>
          workflowEngineRepository.applyAction(
            'wf-instance-A-2',
            USER_A_ID,
            ['EMPLOYEE'],
            { action: 'APPROVE', comment: 'x' }
          )
        )
      ).rejects.toThrow(ForbiddenError);
    });
  });

  describe('SUPER_ADMIN/GROUP_ADMIN selected-company access', () => {
    it('SUPER_ADMIN with company B active can read leave company B', async () => {
      const mock = {
        id: 'leave-B-002',
        companyId: COMPANY_B_ID,
        employeeId: EMPLOYEE_B_ID,
      };
      jest.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue(mock as any);

      const result = await runAs(userSuperAdmin(COMPANY_B_ID), () =>
        leaveService.findLeaveRequestById('leave-B-002')
      );
      expect(result).toBeDefined();
      expect(result.companyId).toBe(COMPANY_B_ID);
    });

    it('GROUP_ADMIN access findLoanById company B → TIDAK throw', async () => {
      const mock = { id: 'loan-B-002', companyId: COMPANY_B_ID, employeeId: EMPLOYEE_B_ID };
      jest.spyOn(prisma.loan, 'findUnique').mockResolvedValue(mock as any);

      const result = await runAs(userGroupAdmin(), () =>
        employeeLoanService.findById('loan-B-002')
      );
      expect(result).toBeDefined();
    });

    it('SUPER_ADMIN with company B active can read workflow company B', async () => {
      const wf = buildWorkflowInstance({ id: 'wf-B-sa', companyId: COMPANY_B_ID });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        template: { stages: [] },
        steps: [],
        logs: [],
      } as any);

      const result = await runAs(userSuperAdmin(COMPANY_B_ID), () =>
        workflowEngineRepository.findInstanceById('wf-B-sa')
      );
      expect(result).toBeDefined();
    });

    it('GROUP_ADMIN access findTripById company B → TIDAK throw', async () => {
      const mock = { id: 'trip-B-002', companyId: COMPANY_B_ID, employeeId: EMPLOYEE_B_ID };
      jest.spyOn(prisma.businessTrip, 'findUnique').mockResolvedValue(mock as any);

      const result = await runAs(userGroupAdmin(), () =>
        travelExpenseService.findTripById('trip-B-002')
      );
      expect(result).toBeDefined();
    });
  });

  describe('Self-Service IDOR Guard (create untuk orang lain)', () => {
    // Penolakannya kini NotFound, bukan Forbidden: gerbangnya pindah dari daftar
    // role ke data scope (T-22), dan `assertEmployeeInScope` memakai kontrak IDOR
    // yang sudah berlaku di modul absensi — di luar scope berarti "tidak ada",
    // sehingga jawabannya tidak mengonfirmasi bahwa karyawan itu memang ada.
    // Yang diuji tetap sama persis: karyawan non-elevated tidak bisa membuat
    // pengajuan untuk orang lain.
    it('createLeaveRequest EMPLOYEE non elevated dengan employeeId emp-B → ditolak (IDOR)', async () => {
      jest.spyOn(prisma.leaveBalance, 'findMany').mockResolvedValue([
        { leaveTypeId: 'lt-1', remainingDays: 10 } as any,
      ]);
      jest.spyOn(prisma.leaveRequest, 'create').mockResolvedValue({ id: 'new-leave' } as any);

      await expect(
        runAs(userEmployeeA(), () =>
          leaveService.createLeaveRequest({
            companyId: COMPANY_A_ID,
            employeeId: EMPLOYEE_B_ID,
            leaveTypeId: 'lt-1',
            startDate: new Date('2026-01-10T00:00:00.000Z'),
            endDate: new Date('2026-01-12T00:00:00.000Z'),
            reason: 'test',
          })
        )
      ).rejects.toThrow(NotFoundError);
    });

    it('createLeaveRequest EMPLOYEE dengan employeeId emp-A (diri) → bukan IDOR Forbidden', async () => {
      // Saldo cuti dibaca per (jenis, tahun) lewat findFirst sejak validasi saldo
      // ditegakkan di jalur create (lihat shared/leave/balance-policy).
      jest.spyOn(prisma.leaveBalance, 'findFirst').mockResolvedValue({ remainingDays: 10 } as any);
      // Complete the create path so it reaches (and passes) the IDOR guard.
      jest.spyOn(prisma.leaveType, 'findFirst').mockResolvedValue({
        id: 'lt-1', companyId: COMPANY_A_ID, name: 'Annual', requiresAttachment: false, maxDays: 12, deletedAt: null,
      } as any);
      jest.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue(null); // no overlap
      jest.spyOn(prisma.leaveRequest, 'create').mockResolvedValue({ id: 'new-leave' } as any);
      // Leave create mandates a workflow template + a successful startInstance.
      jest.spyOn(workflowEngineRepository, 'findDefaultTemplate').mockResolvedValue({ id: 'wf-tpl-1' } as any);
      jest.spyOn(workflowEngineRepository, 'startInstance').mockResolvedValue({} as any);

      // Tanggal relatif: fixture bertanggal tetap membuat test ini basi begitu
      // tanggal tsb lewat, karena aturan H-7 mewajibkan lampiran.
      // DTO cuti kini menghasilkan Date (lihat shared/validators/calendar-date).
      const startDate = new Date(`${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`);
      const endDate = new Date(`${new Date(Date.now() + 32 * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`);

      const result = await runAs(userEmployeeA(), () =>
        leaveService.createLeaveRequest({
          companyId: COMPANY_A_ID,
          employeeId: EMPLOYEE_A_ID,
          leaveTypeId: 'lt-1',
          startDate,
          endDate,
          reason: 'test',
        })
      );
      expect(result).toBeDefined();
    });

    it('createOvertime EMPLOYEE non elevated dengan employeeId emp-B → Forbidden IDOR', async () => {
      await expect(
        runAs(userEmployeeA(), () =>
          attendanceService.createOvertime({
            companyId: COMPANY_A_ID,
            employeeId: EMPLOYEE_B_ID,
            date: new Date('2026-01-10T00:00:00.000Z'),
            startTime: '18:00',
            endTime: '20:00',
            durationHours: 2,
            reason: 'lembur',
            multiplier: 1.5,
          })
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it('createOvertime EMPLOYEE dengan employeeId emp-A (diri) → bukan IDOR Forbidden', async () => {
      // The target employee is now resolved through the scoped predicate before
      // the row is written, so the self path needs the employee to be visible.
      jest.spyOn(prisma.employee, 'findFirst').mockResolvedValue({ id: EMPLOYEE_A_ID } as any);
      jest.spyOn(prisma.workflowTemplate, 'findFirst').mockResolvedValue(null);
      jest.spyOn(prisma.overtimeRequest, 'findFirst').mockResolvedValue(null); // no duplicate
      jest.spyOn(prisma.overtimeRequest, 'create').mockResolvedValue({ id: 'ot-new' } as any);
      // createOvertime runs inside withDatabaseAdvisoryLock; the file-level mock
      // of that module (see top) runs the operation directly against the mocked
      // prisma, so overtimeRequest.findFirst→null (default) and create→spy apply.

      const result = await runAs(userEmployeeA(), () =>
        attendanceService.createOvertime({
          companyId: COMPANY_A_ID,
          employeeId: EMPLOYEE_A_ID,
          date: new Date('2026-01-10T00:00:00.000Z'),
          startTime: '18:00',
          endTime: '20:00',
          durationHours: 2,
          reason: 'lembur',
          multiplier: 1.5,
        })
      );
      expect(result).toBeDefined();
    });
  });

  describe('Self-Approval Guard (requester === approver)', () => {
    it('applyAction APPROVE dengan requesterId === userId non SUPER → ForbiddenError', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-self-1',
        companyId: COMPANY_A_ID,
        requesterId: USER_A_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        steps: [
          {
            id: 'step-1',
            level: 1,
            isCurrent: true,
            status: 'PENDING',
            approverRoleCode: 'HR_STAFF',
          },
        ],
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          workflowEngineRepository.applyAction(
            'wf-self-1',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'APPROVE', comment: 'approve sendiri' }
          )
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it('applyAction REJECT dengan requesterId === userId non SUPER → ForbiddenError', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-self-2',
        companyId: COMPANY_A_ID,
        requesterId: USER_A_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        steps: [
          {
            id: 'step-1',
            level: 1,
            isCurrent: true,
            status: 'PENDING',
            approverRoleCode: 'HR_STAFF',
          },
        ],
      } as any);

      await expect(
        runAs(userCompanyA(), () =>
          workflowEngineRepository.applyAction(
            'wf-self-2',
            USER_A_ID,
            ['HR_STAFF'],
            { action: 'REJECT', comment: 'reject sendiri' }
          )
        )
      ).rejects.toThrow(ForbiddenError);
    });

    it('applyAction APPROVE own request remains forbidden for SUPER_ADMIN', async () => {
      const wf = buildWorkflowInstance({
        id: 'wf-self-sa',
        companyId: COMPANY_A_ID,
        requesterId: USER_SUPERADMIN_ID,
      });
      jest.spyOn(prisma.workflowInstance, 'findUnique').mockResolvedValue({
        ...wf,
        steps: [
          {
            id: 'step-1',
            level: 1,
            isCurrent: true,
            status: 'PENDING',
            approverRoleCode: 'SUPER_ADMIN',
          },
        ],
      } as any);

      await expect(
        runAs(userSuperAdmin(), () =>
          workflowEngineRepository.applyAction(
            'wf-self-sa',
            USER_SUPERADMIN_ID,
            ['SUPER_ADMIN'],
            { action: 'APPROVE', comment: 'sa approve' }
          )
        )
      ).rejects.toThrow(ForbiddenError);
    });
  });
});
