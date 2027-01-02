import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '@/shared/database/prisma';
import { Result } from '@/shared/core/Result';
import { verifyAuditChain } from '@/shared/security/audit-hash';

export class AuditLogController {
  private buildWhere(req: Request): Prisma.AuditLogWhereInput {
    const {
      companyId,
      action,
      excludeActions,
      entity,
      userId,
      entityId,
      ipAddress,
      search,
      startDate,
      endDate,
    } = req.query;

    const where: Prisma.AuditLogWhereInput = {};
    const resolvedCompanyId = (companyId as string) || (req as any).user?.companyId;

    if (resolvedCompanyId) where.companyId = resolvedCompanyId;
    if (action) where.action = action as string;
    // Akses lintas-tenant seorang SUPER_ADMIN dicatat satu baris PER REQUEST
    // (CompanyScope.ts), jadi satu sesi penelusuran menenggelamkan tindakan
    // bisnis di halaman audit (temuan T-35). Pengecualian diminta EKSPLISIT oleh
    // pemanggil, bukan jadi bawaan server: bawaan yang menyembunyikan baris akan
    // mengubah arti jawaban bagi setiap konsumen lain, termasuk ekspor CSV —
    // dan baris yang disembunyikan diam-diam adalah kebalikan dari audit.
    // Disaring di kueri, bukan setelah halaman terambil, supaya jumlah halaman
    // dan total barisnya tetap jujur terhadap apa yang ditampilkan.
    if (!action && excludeActions) {
      const excluded = String(excludeActions).split(',').map((value) => value.trim()).filter(Boolean);
      if (excluded.length) where.action = { notIn: excluded };
    }
    if (entity) where.entity = { contains: entity as string };
    if (userId) where.userId = userId as string;
    if (entityId) where.entityId = { contains: entityId as string };
    if (ipAddress) where.ipAddress = { contains: ipAddress as string };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) {
        const end = new Date(endDate as string);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (search) {
      where.OR = [
        { action: { contains: search as string } },
        { entity: { contains: search as string } },
        { entityId: { contains: search as string } },
        { ipAddress: { contains: search as string } },
        { userAgent: { contains: search as string } },
        { oldValue: { contains: search as string } },
        { newValue: { contains: search as string } },
        { user: { email: { contains: search as string } } },
      ];
    }

    return where;
  }

  private csvEscape(value: unknown): string {
    const normalized = value === null || value === undefined ? '' : String(value);
    return `"${normalized.replace(/"/g, '""')}"`;
  }

  async findAll(req: Request, res: Response, next: NextFunction) {
    try {
      const { page = '1', limit = '50' } = req.query;
      const where = this.buildWhere(req);
      const skip = (Number(page) - 1) * Number(limit);

      const [data, total] = await Promise.all([
        prisma.auditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: Number(limit),
          include: {
            user: { select: { id: true, email: true } },
            company: { select: { id: true, name: true } },
          },
        }),
        prisma.auditLog.count({ where }),
      ]);

      res.json(Result.paginated(data, total, Number(page), Number(limit)));
    } catch (error) { next(error); }
  }

  async findById(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      const log = await prisma.auditLog.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, email: true } },
          company: { select: { id: true, name: true } },
        },
      });
      if (!log) return res.status(404).json(Result.error('Audit log not found'));
      res.json(Result.success(log));
    } catch (error) { next(error); }
  }

  /**
   * Verifikasi integritas rantai audit (anti-tamper). Menghitung ulang HMAC tiap entry
   * pada 1 company (urut createdAt asc) dan mendeteksi baris pertama yang dipalsukan.
   */
  async verifyIntegrity(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = (req.query.companyId as string) || (req as any).user?.companyId;
      const logs = await prisma.auditLog.findMany({
        where: companyId ? { companyId } : {},
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          companyId: true,
          userId: true,
          action: true,
          entity: true,
          entityId: true,
          oldValue: true,
          newValue: true,
          createdAt: true,
          hash: true,
          prevHash: true,
        },
      });

      const result = verifyAuditChain(logs);
      res.json(
        Result.success({
          totalEntries: logs.length,
          intact: result.ok,
          tamperedAt: result.tamperedAt,
        })
      );
    } catch (error) { next(error); }
  }

  async exportCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const where = this.buildWhere(req);
      const logs = await prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true } },
          company: { select: { id: true, name: true } },
        },
      });

      const header = [
        'Timestamp',
        'Company',
        'User Email',
        'Action',
        'Entity',
        'Entity ID',
        'IP Address',
        'User Agent',
        'Old Value',
        'New Value',
      ].join(',');

      const rows = logs.map((log) =>
        [
          this.csvEscape(log.createdAt.toISOString()),
          this.csvEscape(log.company?.name ?? ''),
          this.csvEscape(log.user?.email ?? ''),
          this.csvEscape(log.action),
          this.csvEscape(log.entity),
          this.csvEscape(log.entityId),
          this.csvEscape(log.ipAddress),
          this.csvEscape(log.userAgent),
          this.csvEscape(log.oldValue),
          this.csvEscape(log.newValue),
        ].join(',')
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="audit-logs.csv"');
      res.send([header, ...rows].join('\n'));
    } catch (error) {
      next(error);
    }
  }
}

export const auditLogController = new AuditLogController();
