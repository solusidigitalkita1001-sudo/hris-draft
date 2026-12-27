import type { Prisma } from '@prisma/client';
import { ForbiddenError } from '@/shared/exceptions/AppError';

// `relation` may be a dot path when the company lives more than one hop away
// (e.g. WorkflowConditionRule -> stage -> template.companyId).
const PARENT_SCOPES: Record<string, { relation: string; foreignKey: string }> = {
  WorkflowInstanceStep: { relation: 'instance', foreignKey: 'instanceId' },
  WorkflowInstanceLog: { relation: 'instance', foreignKey: 'instanceId' },
  ExpenseApproval: { relation: 'claim', foreignKey: 'claimId' },
  LoanInstallment: { relation: 'loan', foreignKey: 'loanId' },
  WorkCalendarDay: { relation: 'calendar', foreignKey: 'calendarId' },
  TrainingSession: { relation: 'course', foreignKey: 'courseId' },
  ExitClearance: { relation: 'resignation', foreignKey: 'resignationId' },
  InterviewFeedback: { relation: 'interview', foreignKey: 'interviewId' },
  FeedbackResponse: { relation: 'feedbackRequest', foreignKey: 'requestId' },
  PayslipComponent: { relation: 'payslip', foreignKey: 'payslipId' },
  BenefitDeduction: { relation: 'payslip', foreignKey: 'payslipId' },
  EmployeeSalaryComponent: { relation: 'employeeSalary', foreignKey: 'employeeSalaryId' },
  WorkflowStage: { relation: 'template', foreignKey: 'templateId' },
  WorkflowConditionRule: { relation: 'stage.template', foreignKey: 'stageId' },
  // Child tables whose tenant lives on a scoped parent (defense-in-depth: a
  // direct query on these would otherwise skip the tenant middleware entirely).
  CollectiveLeaveExclusion: { relation: 'collectiveLeave', foreignKey: 'collectiveLeaveId' },
  DocumentSignature: { relation: 'document', foreignKey: 'documentId' },
  DocumentSigner: { relation: 'document', foreignKey: 'documentId' },
  DocumentAccessLog: { relation: 'document', foreignKey: 'documentId' },
  SurveyQuestion: { relation: 'survey', foreignKey: 'surveyId' },
  SurveyResponse: { relation: 'survey', foreignKey: 'surveyId' },
  SurveyAnswer: { relation: 'response.survey', foreignKey: 'responseId' },
  ReviewSection: { relation: 'review', foreignKey: 'reviewId' },
  ReviewScore: { relation: 'section.review', foreignKey: 'sectionId' },
  GoalUpdate: { relation: 'goal', foreignKey: 'goalId' },
  TrainingMaterial: { relation: 'course', foreignKey: 'courseId' },
  TrainingAttendance: { relation: 'session.course', foreignKey: 'sessionId' },
  ShiftFormulaDay: { relation: 'shiftFormula', foreignKey: 'shiftFormulaId' },
  PerformanceGradeRange: { relation: 'gradeRule', foreignKey: 'gradeRuleId' },
  AnnouncementRead: { relation: 'announcement', foreignKey: 'announcementId' },
  HrTicketComment: { relation: 'ticket', foreignKey: 'ticketId' },
};

/**
 * Company-scoped models that additionally carry platform-level rows
 * (`companyId = null`) which every tenant may read. `AnnouncementRead` inherits
 * the same allowance through its announcement parent.
 *
 * `Role` belongs here because the system roles (SUPER_ADMIN … EMPLOYEE) are
 * seeded once at platform level and are meant to be shared by every tenant —
 * that is what `isSystem` means. Without the relaxation the middleware filtered
 * all of them out, so in production the Roles page and Menu Access looked
 * empty, and creating an employee account stopped silently because the screen
 * looked for a role coded EMPLOYEE that could never be found. A tenant's own
 * custom roles stay scoped by `companyId`, and writes stay exact-company, so a
 * tenant still cannot see or touch another tenant's roles.
 */
const PLATFORM_FALLBACK_MODELS = new Set([
  'Announcement',
  'Role',
  'TaxBracket',
  'PtkpTable',
  'BpjsReference',
  'TerBracket',
]);

export const TENANT_WRITE_ACTIONS = new Set([
  'create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert',
]);

/** No authenticated role may read or write tenant data without a company. */
export function assertTenantCompanyContext(
  companyId: string | undefined,
  model: string,
  action: string,
): asserts companyId is string {
  if (!companyId) {
    throw new ForbiddenError(`Select an active company before accessing tenant data (${model}.${action})`);
  }
}

type Data = Record<string, unknown>;
function object(value: unknown): Data {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ForbiddenError('Invalid tenant-scoped input');
  return value as Data;
}

function enforceCompany(data: Data, companyId: string, creating: boolean) {
  if ('companyId' in data) {
    const supplied = typeof data.companyId === 'object' ? object(data.companyId).set : data.companyId;
    if (supplied !== companyId) throw new ForbiddenError('Cross-company mutation is not allowed');
  }
  if ('company' in data) {
    const relation = object(data.company);
    if (Object.keys(relation).length !== 1 || !relation.connect || object(relation.connect).id !== companyId) {
      throw new ForbiddenError('Cross-company relation is not allowed');
    }
  } else if (creating) {
    data.companyId = companyId;
  }
}

/** Intersect tenant constraints with caller filters; caller filters never grant access. */
export async function enforceTenantScope(params: Prisma.MiddlewareParams, companyId: string): Promise<void> {
  const parent = params.model ? PARENT_SCOPES[params.model] : undefined;
  const args: Data = params.args ?? {};
  params.args = args;
  // Models whose rows may also live at platform level (companyId = null) and
  // are then readable by every tenant: published platform announcements, and
  // the statutory payroll reference tables whose global rows are the fallback
  // when a company has no override. Writes stay exact-company; only seeds and
  // system jobs create platform rows, and those run unscoped by design.
  const filteredActions = new Set(['findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']);
  const mayReadPlatformRow = params.model === 'AnnouncementRead'
    || (params.model !== undefined
      && PLATFORM_FALLBACK_MODELS.has(params.model)
      && !TENANT_WRITE_ACTIONS.has(params.action));
  const companyConstraint: Data = mayReadPlatformRow
    ? { OR: [{ companyId }, { companyId: null }] }
    : { companyId };
  const tenant = parent
    ? parent.relation.split('.').reduceRight<Data>((acc, key) => ({ [key]: acc }), companyConstraint)
    : companyConstraint;
  if (filteredActions.has(params.action)) {
    const where = args.where ? object(args.where) : {};
    // Keep unique selectors at top level for Prisma WhereUniqueInput.
    const prior = where.AND === undefined ? [] : Array.isArray(where.AND) ? where.AND : [where.AND];
    args.where = { ...where, AND: [...prior, tenant] };
  }

  const checkData = async (input: unknown, creating: boolean) => {
    const data = object(input);
    if (!parent) {
      enforceCompany(data, companyId, creating);
      return;
    }
    // Parent-owned inserts are validated by their owning service/transaction.
    // A separate client lookup here cannot see a parent just inserted in that
    // transaction. Existing rows cannot be moved to a different parent.
    if (!creating && (parent.foreignKey in data || parent.relation.split('.')[0] in data)) {
      throw new ForbiddenError('Reassigning a tenant-owned parent is not allowed');
    }
  };
  if (params.action === 'create') await checkData(args.data, true);
  if (params.action === 'createMany') {
    for (const row of Array.isArray(args.data) ? args.data : [args.data]) await checkData(row, true);
  }
  if (params.action === 'update' || params.action === 'updateMany') await checkData(args.data, false);
  if (params.action === 'upsert') {
    await checkData(args.create, true);
    await checkData(args.update, false);
  }
}
