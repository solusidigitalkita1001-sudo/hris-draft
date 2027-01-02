import { prisma } from '@/shared/database/prisma';
import { Prisma } from '@prisma/client';
import { ConflictError } from '@/shared/exceptions/AppError';
import { CreateLeaveTypeDTO, CreateLeaveRequestDTO, CreateLeaveBalanceDTO } from './leave.dto';
import { workCalendarRepository } from '@/modules/work-calendar/work-calendar.repository';

export class LeaveRepository {
  // Leave Types
  async findAllLeaveTypes(companyId: string) {
    return prisma.leaveType.findMany({ where: { companyId, deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  }

  // Pertanyaan keunikan, bukan pertanyaan bisnis: @@unique([companyId, code])
  // tidak tahu soal soft delete, jadi jenis cuti yang sudah dihapus masih
  // memegang kodenya. Tanpa menyertakan baris terhapus, create menjawab 500
  // (constraint mentah) alih-alih 409.
  async findLeaveTypeByCode(companyId: string, code: string) {
    return prisma.leaveType.findFirst({ where: { companyId, code } });
  }

  async createLeaveType(data: CreateLeaveTypeDTO) {
    return prisma.leaveType.create({ data });
  }

  // Leave Requests
  async findAllLeaveRequests(
    companyId: string,
    filters?: { employeeId?: string; status?: string; leaveTypeId?: string },
    employeeScope?: Prisma.EmployeeWhereInput,
  ) {
    const where: Prisma.LeaveRequestWhereInput = { companyId, deletedAt: null };
    if (employeeScope) where.employee = employeeScope;
    if (filters?.employeeId) where.employeeId = filters.employeeId;
    if (filters?.status) where.status = filters.status as any;
    if (filters?.leaveTypeId) where.leaveTypeId = filters.leaveTypeId;
    return prisma.leaveRequest.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, employeeNumber: true } },
        leaveType: { select: { id: true, name: true, code: true, isPaid: true } },
        /// Pengaju, untuk membedakan cuti yang diajukan karyawan sendiri dari
        /// yang diajukan HR atas namanya (T-22). Null pada baris lama.
        creator: { select: { id: true, email: true, employee: { select: { id: true, fullName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findLeaveRequestById(id: string) {
    return prisma.leaveRequest.findFirst({
      where: { id, deletedAt: null },
      include: {
        employee: { select: { id: true, fullName: true, employeeNumber: true, department: { select: { name: true } } } },
        leaveType: true,
        /// Pengaju, untuk membedakan cuti yang diajukan karyawan sendiri dari
        /// yang diajukan HR atas namanya (T-22). Null pada baris lama.
        creator: { select: { id: true, email: true, employee: { select: { id: true, fullName: true } } } },
      },
    });
  }

  /**
   * Working-day count for a leave span: employee calendar → company default
   * calendar → weekday fallback (Mon-Fri minus national holidays). The old
   * fallback counted raw calendar days including weekends and holidays,
   * over-deducting balances whenever WorkCalendarDay rows were not generated.
   */
  async countLeaveDays(employeeId: string, companyId: string, start: Date, end: Date): Promise<number> {
    const employeeCalendar = await workCalendarRepository.findEmployeeCalendar(employeeId);
    let workingDays = 0;
    if (employeeCalendar) {
      workingDays = await workCalendarRepository.countWorkingDays(employeeCalendar.id, start, end);
    }
    if (workingDays === 0) {
      const companyCalendar = await workCalendarRepository.findCompanyDefaultCalendar(companyId);
      if (companyCalendar) {
        workingDays = await workCalendarRepository.countWorkingDays(companyCalendar.id, start, end);
      }
    }
    if (workingDays > 0) return workingDays;

    const holidays = await prisma.nationalHoliday.findMany({
      where: { companyId, date: { gte: start, lte: end } },
      select: { date: true },
    });
    const holidayKeys = new Set(holidays.map((row) => row.date.toISOString().slice(0, 10)));
    let count = 0;
    for (let cursor = new Date(start); cursor.getTime() <= end.getTime(); cursor.setDate(cursor.getDate() + 1)) {
      const weekday = cursor.getDay();
      if (weekday === 0 || weekday === 6) continue;
      if (holidayKeys.has(cursor.toISOString().slice(0, 10))) continue;
      count += 1;
    }
    return Math.max(1, count);
  }

  /**
   * @param precomputedTotalDays hari kerja yang SUDAH divalidasi service (cap
   *   per jenis cuti + saldo). Diteruskan agar angka tersimpan identik dengan
   *   angka yang diuji; tanpa itu hitungan diulang di sini.
   */
  async createLeaveRequest(data: CreateLeaveRequestDTO, precomputedTotalDays?: number, createdBy?: string | null) {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    const totalDays = precomputedTotalDays ?? await this.countLeaveDays(data.employeeId, data.companyId, start, end);

    return prisma.leaveRequest.create({
      data: {
        employeeId: data.employeeId,
        companyId: data.companyId,
        leaveTypeId: data.leaveTypeId,
        startDate: start,
        endDate: end,
        totalDays,
        reason: data.reason,
        attachment: data.attachment,
        createdBy: createdBy ?? null,
      },
      include: {
        employee: { select: { id: true, fullName: true, employeeNumber: true } },
        leaveType: { select: { id: true, name: true, code: true } },
        /// Pengaju, untuk membedakan cuti yang diajukan karyawan sendiri dari
        /// yang diajukan HR atas namanya (T-22). Null pada baris lama.
        creator: { select: { id: true, email: true, employee: { select: { id: true, fullName: true } } } },
      },
    });
  }

  async updateLeaveStatus(id: string, status: string, approvedBy?: string, rejectionReason?: string) {
    const update: Prisma.LeaveRequestUpdateManyMutationInput = { status: status as any };
    if (status === 'APPROVED') { update.approvedBy = approvedBy; update.approvedAt = new Date(); }
    if (status === 'REJECTED' && rejectionReason) update.rejectionReason = rejectionReason;
    // Guarded transition: rejecting/cancelling an already-APPROVED request
    // would leave the deducted balance stranded (no reversal path exists), so
    // only PENDING requests may move to a terminal status here.
    const guarded = await prisma.leaveRequest.updateMany({
      where: status === 'APPROVED' ? { id } : { id, status: 'PENDING' },
      data: update,
    });
    if (guarded.count !== 1) {
      throw new ConflictError('Leave request is no longer pending');
    }
    return prisma.leaveRequest.findUniqueOrThrow({ where: { id } });
  }

  // Leave Balances
  /**
   * `employeeId` is a request parameter, and an absent one used to remove the
   * only condition in this query: every balance the tenant middleware allowed
   * came back, for everybody. The company and the caller's employee scope are
   * both server-derived, so an absent employeeId now narrows to whoever the
   * caller may see rather than to everyone.
   */
  async findLeaveBalances(employeeId: string | undefined, companyId: string, employeeScope: Prisma.EmployeeWhereInput) {
    return prisma.leaveBalance.findMany({
      where: {
        companyId,
        employee: { deletedAt: null, AND: [employeeScope] },
        ...(employeeId ? { employeeId } : {}),
      },
      include: { leaveType: { select: { id: true, name: true, code: true, isPaid: true } } },
    });
  }

  async upsertLeaveBalance(data: CreateLeaveBalanceDTO) {
    // Keep the total/used/remaining invariant under concurrent deductions:
    // lock the row, then recompute remaining from the locked usedDays.
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; used_days: number }>>`
        SELECT id, used_days FROM leave_balances
        WHERE employee_id = ${data.employeeId} AND leave_type_id = ${data.leaveTypeId} AND year = ${data.year}
        AND company_id = ${data.companyId}
        FOR UPDATE`;
      if (locked.length) {
        return tx.leaveBalance.update({
          where: { id: locked[0].id },
          data: {
            totalDays: data.totalDays,
            remainingDays: Math.max(0, data.totalDays - Number(locked[0].used_days)),
          },
        });
      }
      return tx.leaveBalance.create({ data: { ...data, remainingDays: data.totalDays } });
    });
  }

  /** Ambil data yang diperlukan untuk kalkulasi akrual pro-rate + carry-over. */
  async findAccrualInputs(employeeId: string, leaveTypeId: string, year: number) {
    const [employee, leaveType, previousBalance, currentBalance] = await Promise.all([
      prisma.employee.findUnique({
        where: { id: employeeId },
        select: { id: true, companyId: true, joinDate: true },
      }),
      prisma.leaveType.findUnique({
        where: { id: leaveTypeId },
        select: { id: true, companyId: true, isAnnual: true, maxDays: true },
      }),
      prisma.leaveBalance.findUnique({
        where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year: year - 1 } },
        select: { remainingDays: true },
      }),
      // The row for the year being accrued. Its presence means accrual already
      // ran, and `carryOverDays` is then the only surviving record of what was
      // carried — last year's remainingDays has since been zeroed by expiry.
      prisma.leaveBalance.findUnique({
        where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year } },
        select: { carryOverDays: true },
      }),
    ]);
    return { employee, leaveType, previousBalance, currentBalance };
  }

  /**
   * Upsert balance hasil akrual. Saat update, sisa (remainingDays) dihitung ulang
   * = totalDays - usedDays yang sudah terpakai (tidak menimpa cuti yang sudah diambil).
   */
  async upsertAccruedBalance(data: {
    employeeId: string;
    companyId: string;
    leaveTypeId: string;
    year: number;
    totalDays: number;
    carryOverDays: number;
  }) {
    return prisma.$transaction(async (tx) => {
      // FOR UPDATE: without the lock a concurrent approval's deduction between
      // this read and the write below would be silently erased.
      const locked = await tx.$queryRaw<Array<{ id: string; used_days: number }>>`
        SELECT id, used_days FROM leave_balances
        WHERE employee_id = ${data.employeeId} AND leave_type_id = ${data.leaveTypeId} AND year = ${data.year}
        AND company_id = ${data.companyId}
        FOR UPDATE`;
      const existing = locked.length ? { id: locked[0].id, usedDays: Number(locked[0].used_days) } : null;

      if (existing) {
        return tx.leaveBalance.update({
          where: { id: existing.id },
          data: {
            totalDays: data.totalDays,
            carryOverDays: data.carryOverDays,
            remainingDays: Math.max(0, data.totalDays - existing.usedDays),
          },
        });
      }

      return tx.leaveBalance.create({
        data: {
          employeeId: data.employeeId,
          companyId: data.companyId,
          leaveTypeId: data.leaveTypeId,
          year: data.year,
          totalDays: data.totalDays,
          carryOverDays: data.carryOverDays,
          usedDays: 0,
          remainingDays: data.totalDays,
        },
      });
    });
  }
}

export const leaveRepository = new LeaveRepository();
