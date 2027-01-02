import type { LeaveRequest } from '@/services/leave.service';

/**
 * Nama pengaju, HANYA bila pengajuan itu dibuat oleh orang lain.
 *
 * `createdBy` null berarti barisnya lahir sebelum kolom itu ada (T-22), bukan
 * berarti diajukan sendiri — karena itu baris lama tidak diberi label apa pun
 * alih-alih diklaim sebagai pengajuan mandiri.
 */
export function requestedByLabel(request: Pick<LeaveRequest, 'employeeId' | 'createdBy' | 'creator'>): string {
  const creator = request.creator;
  if (!request.createdBy || !creator) return '';
  if (creator.employee?.id === request.employeeId) return '';
  return creator.employee?.fullName || creator.email || '';
}
