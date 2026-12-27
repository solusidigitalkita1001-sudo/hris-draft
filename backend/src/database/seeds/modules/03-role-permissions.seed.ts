import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function seedRolePermissions(): Promise<void> {
  console.log('Seeding role-permission assignments...');

  // Get all roles and permissions
  const roles = await prisma.role.findMany();
  const permissions = await prisma.permission.findMany();

  const roleMap = new Map(roles.map((r) => [r.code, r.id]));
  // Seed 02 membuat semua role sistem; kalau salah satunya hilang, gagal
  // bersuara jauh lebih baik daripada menetapkan izin ke role undefined.
  const requireRole = (code: string): string => {
    const id = roleMap.get(code);
    if (!id) throw new Error(`Role ${code} belum ter-seed; jalankan seed roles lebih dulu`);
    return id;
  };

  // SUPER_ADMIN - all permissions
  const superAdminId = requireRole('SUPER_ADMIN');
  const allPermIds = permissions.map((p) => p.id);
  await assignPermissionsToRole(superAdminId, allPermIds);

  // GROUP_ADMIN - almost all except super admin specific
  const groupAdminId = requireRole('GROUP_ADMIN');
  const groupAdminPerms = permissions
    .filter((p) => !['auth:impersonate'].includes(p.code))
    .map((p) => p.id);
  await assignPermissionsToRole(groupAdminId, groupAdminPerms);

  // COMPANY_ADMIN
  const companyAdminId = requireRole('COMPANY_ADMIN');
  const companyAdminPerms = permissions
    .filter((p) =>
      [
        'user:create', 'user:read', 'user:update',
        'audit-log:read',
        // Announcement: admin may draft, edit and publish.
        'announcement:read', 'announcement:create', 'announcement:update', 'announcement:approve',
        'employee:create', 'employee:read', 'employee:update', 'employee:delete', 'employee:export', 'employee:read-sensitive',
        'org:create', 'org:read', 'org:update',
        'att:read', 'att:approve', 'att:export',
        'leave:create', 'leave:read', 'leave:update', 'leave:approve', 'leave:export',
        'work-calendar:create', 'work-calendar:read', 'work-calendar:update', 'work-calendar:delete',
        'permission-request:read', 'permission-request:update',
        'employee-loan:read', 'employee-loan:update',
        'payroll:read', 'payroll:approve', 'payroll:export',
        'benefit:create', 'benefit:read', 'benefit:update', 'benefit:delete',
        'performance:create', 'performance:read', 'performance:update', 'performance:approve',
        'training:create', 'training:read', 'training:update', 'training:delete',
        'rbac:read',
        'dash:read', 'dash:export',
        'report:create', 'report:read', 'report:export',
        'travel:create', 'travel:read', 'travel:update', 'travel:approve', 'travel:process',
        'workflow:create', 'workflow:read', 'workflow:update', 'workflow:delete', 'workflow:approve',
        'document:create', 'document:read', 'document:update', 'document:delete',
        'settings:read', 'settings:update',
        'ewa:create', 'ewa:read', 'ewa:update', 'ewa:approve', 'ewa:disburse', 'ewa:export',
        'da:create', 'da:read', 'da:update', 'da:delete', 'da:approve', 'da:process', 'da:export',
        'asset:read', 'asset:create', 'asset:update', 'asset:delete',
      ].includes(p.code)
    )
    .map((p) => p.id);
  await assignPermissionsToRole(companyAdminId, companyAdminPerms);

  // HR_MANAGER
  const hrManagerId = requireRole('HR_MANAGER');
  const hrManagerPerms = permissions
    .filter((p) =>
      [
        'employee:create', 'employee:read', 'employee:update', 'employee:export', 'employee:read-sensitive',
        'org:read',
        // Announcement: drafting and publishing is HR management's own work.
        'announcement:read', 'announcement:create', 'announcement:update', 'announcement:approve',
        'att:read', 'att:approve', 'att:export',
        'leave:create', 'leave:read', 'leave:update', 'leave:approve', 'leave:export',
        'work-calendar:create', 'work-calendar:read', 'work-calendar:update',
        'permission-request:read', 'permission-request:update',
        'employee-loan:read', 'employee-loan:update',
        // HR management prepares the run; approval and release belong to
        // other roles so the separation of duties payroll already enforces
        // (creator != approver != disburser) can actually be satisfied.
        'payroll:read', 'payroll:export', 'payroll:process', 'payroll:correct',
        'helpdesk:read', 'helpdesk:update',
        'timesheet:read', 'timesheet:approve',
        'benefit:read',
        'performance:create', 'performance:read', 'performance:update',
        'training:create', 'training:read', 'training:update',
        'rec:create', 'rec:read', 'rec:update', 'rec:approve',
        'dash:read',
        'report:create', 'report:read', 'report:export',
        'travel:create', 'travel:read', 'travel:update', 'travel:approve', 'travel:process',
        'workflow:create', 'workflow:read', 'workflow:update', 'workflow:approve',
        'document:create', 'document:read', 'document:update',
        'ewa:read', 'ewa:approve', 'ewa:export',
        'da:read', 'da:approve', 'da:process', 'da:export',
        // Register aset dikelola HR/GA; penghapusan dari register tetap admin.
        'asset:read', 'asset:create', 'asset:update',
      ].includes(p.code)
    )
    .map((p) => p.id);
  await assignPermissionsToRole(hrManagerId, hrManagerPerms);

  // HR_STAFF
  const hrStaffId = requireRole('HR_STAFF');
  const hrStaffPerms = permissions
    .filter((p) =>
      [
        'employee:create', 'employee:read', 'employee:update',
        'org:read',
        // Announcement: staff prepare the draft; publishing stays with a
        // manager, because an announcement reaches everyone at once and cannot
        // be unsent.
        'announcement:read', 'announcement:create', 'announcement:update',
        'att:read',
        'leave:read',
        'work-calendar:read',
        'permission-request:read',
        'employee-loan:read',
        'travel:create', 'travel:read',
        'workflow:read',
        'document:create', 'document:read',
        'ewa:read',
        'da:read', 'da:process',
        // Helpdesk adalah pekerjaan harian staf HR: memegang antrian dan
        // menjawab tiket.
        'helpdesk:read', 'helpdesk:update',
        // Serah terima aset harian (assign/return/transfer) juga kerja staf.
        'asset:read', 'asset:update',
      ].includes(p.code)
    )
    .map((p) => p.id);
  await assignPermissionsToRole(hrStaffId, hrStaffPerms);

  // MANAGER
  const managerId = requireRole('MANAGER');
  const managerPerms = permissions
    .filter((p) =>
      [
        'employee:read',
        'org:read',
        'att:read', 'att:approve',
        // Jam proyek anak buah disetujui atasannya — orang yang tahu jam itu nyata.
        'timesheet:read', 'timesheet:approve',
        'leave:read', 'leave:approve',
        'work-calendar:read',
        'permission-request:read', 'permission-request:update',
        'employee-loan:read', 'employee-loan:update',
        'dash:read',
        'travel:create', 'travel:read', 'travel:approve', 'travel:process',
        'workflow:read', 'workflow:approve',
        'document:read',
        'ewa:read',
        'da:read', 'da:approve', 'da:process',
      ].includes(p.code)
    )
    .map((p) => p.id);
  await assignPermissionsToRole(managerId, managerPerms);

  // EMPLOYEE — self service only. Deliberately WITHOUT `payroll:read`: that
  // permission authorizes company-wide payroll reads (the salary list, any
  // payslip, any annual tax recap), and combined with a role that had no data
  // scope configured it let every employee read every colleague's salary. The
  // self-service paths need no such grant — they take the employee id from the
  // session: own payslips (`/payroll/payslips`, `/payroll/payslips/my/*`), the
  // own salary nested in the own profile, the own THR and the own tax recap.
  const employeeId = requireRole('EMPLOYEE');
  const employeePerms = permissions
    .filter((p) =>
      [
        'employee:read',
        'org:read',
        'att:read',
        'leave:create', 'leave:read',
        'travel:create', 'travel:read',
        'workflow:read',
        'document:create', 'document:read',
        'ewa:create', 'ewa:read', 'ewa:update',
        'da:create', 'da:read', 'da:update',
      ].includes(p.code)
    )
    .map((p) => p.id);
  await assignPermissionsToRole(employeeId, employeePerms);

  // FINANCE — releases money, and nothing else about payroll. It deliberately
  // does NOT hold payroll:process or payroll:approve: the point of the role is
  // that the person who releases a payment is not the person who prepared or
  // approved it.
  const financeId = roleMap.get('FINANCE');
  if (financeId) {
    const financePerms = permissions
      .filter((p) =>
        [
          'payroll:read', 'payroll:export', 'payroll:disburse',
          'report:read', 'report:export',
          'dash:read',
        ].includes(p.code)
      )
      .map((p) => p.id);
    await assignPermissionsToRole(financeId, financePerms);
  }

  console.log('  ✓ Role-permission assignments completed');
}

async function assignPermissionsToRole(roleId: string, permissionIds: string[]) {
  await prisma.rolePermission.deleteMany({ where: { roleId } });

  if (permissionIds.length > 0) {
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({
        roleId,
        permissionId,
      })),
    });
  }
}
