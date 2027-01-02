import api from './api';

export interface LeaveType {
  id: string;
  companyId: string;
  name: string;
  code: string;
  description?: string;
  isPaid: boolean;
  isAnnual: boolean;
  maxDays: number;
  requiresAttachment: boolean;
  isActive: boolean;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  companyId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  attachment?: string;
  status: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  employee?: { id: string; fullName: string; employeeNumber: string };
  leaveType?: { id: string; name: string; code: string; isPaid: boolean };
  /** User yang membuat pengajuan; null pada baris yang lahir sebelum kolomnya ada. */
  createdBy?: string | null;
  creator?: { id: string; email: string; employee?: { id: string; fullName: string } | null } | null;
  createdAt: string;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  totalDays: number;
  usedDays: number;
  remainingDays: number;
  leaveType?: { id: string; name: string; code: string; isPaid: boolean };
}

export interface WorkflowStep {
  id: string;
  level: number;
  name: string;
  status: string;
  approverId?: string | null;
  approverRoleCode?: string | null;
  actedBy?: string | null;
  actedAt?: string | null;
  comment?: string | null;
  isCurrent?: boolean;
}

export interface WorkflowInstance {
  id: string;
  status: string;
  steps: WorkflowStep[];
  logs: Array<Record<string, unknown>>;
  template?: { id: string; name: string; approvalType: string };
}

export type WorkflowAction = 'APPROVE' | 'REJECT' | 'ESCALATE';

export interface UploadedLeaveAttachment {
  fileName: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
}

class LeaveService {
  async getTypes(companyId: string): Promise<LeaveType[]> {
    const r = await api.get('/leave/types', { params: { companyId } });
    return r.data.data;
  }

  async getRequests(companyId: string, params?: Record<string, string>): Promise<LeaveRequest[]> {
    const r = await api.get('/leave', { params: { companyId, ...params } });
    return r.data.data;
  }

  async getRequest(id: string): Promise<LeaveRequest> {
    const r = await api.get(`/leave/${id}`);
    return r.data.data;
  }

  async createRequest(data: Partial<LeaveRequest>): Promise<LeaveRequest> {
    const r = await api.post('/leave', data);
    return r.data.data;
  }

  /** Unggah lampiran cuti (POST /leave/attachments); URL hasilnya disimpan ke field attachment. */
  async uploadAttachment(file: File): Promise<UploadedLeaveAttachment> {
    const formData = new FormData();
    formData.append('attachment', file);
    const r = await api.post('/leave/attachments', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return r.data.data;
  }

  /** Batalkan pengajuan cuti sendiri yang masih pending (PATCH /leave/:id/cancel). */
  async cancelRequest(id: string): Promise<LeaveRequest> {
    const r = await api.patch(`/leave/${id}/cancel`);
    return r.data.data;
  }

  async approveRequest(id: string): Promise<LeaveRequest> {
    const r = await api.patch(`/leave/${id}/approve`);
    return r.data.data;
  }

  async rejectRequest(id: string, reason?: string): Promise<LeaveRequest> {
    const r = await api.patch(`/leave/${id}/reject`, { reason });
    return r.data.data;
  }

  async getWorkflow(id: string): Promise<WorkflowInstance> {
    const r = await api.get(`/leave/${id}/workflow`);
    return r.data.data;
  }

  async submitWorkflowAction(
    id: string,
    action: WorkflowAction,
    comment?: string
  ): Promise<{ leaveRequest: LeaveRequest; workflowInstance: WorkflowInstance }> {
    const r = await api.patch(`/leave/${id}/workflow-action`, { action, comment });
    return r.data.data;
  }

  async getBalances(employeeId: string): Promise<LeaveBalance[]> {
    const r = await api.get('/leave/balances/employee', { params: { employeeId } });
    return r.data.data;
  }
}

export const leaveService = new LeaveService();
