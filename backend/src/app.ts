import 'express';
export {};

import express from 'express';
import { privateFilesRouter } from '@/shared/storage/private-files';
import type { Request, Response } from 'express';
import type { IncomingMessage, ServerResponse } from 'http';
import crypto from 'crypto';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { rateLimitKey } from '@/shared/security/rate-limit-key';
import config from '@/config';
import prisma from '@/shared/database/prisma';
import { createReadinessProbe } from '@/shared/health/readiness';
import { errorHandler } from '@/shared/middleware/ErrorHandler';
import { buildOpenApiDocument } from '@/shared/openapi/generate';
import { logger } from '@/shared/logger/WinstonLogger';
import { redisCache } from '@/infrastructure/cache/RedisCache';
import { rabbitMQBroker } from '@/infrastructure/messaging/RabbitMQBroker';
import { queueManager } from '@/infrastructure/queue/QueueManager';
import { csrfProtection } from '@/shared/middleware/CsrfProtection';
import listEndpoints from 'express-list-endpoints';
import { authenticate } from '@/shared/middleware/Authenticate';
import { authorize } from '@/shared/middleware/Authorize';
import { auditMutationFallback } from '@/shared/middleware/AuditLog';

// Route imports
import authRoutes from '@/modules/auth/auth.routes';
import organizationRoutes from '@/modules/organization/organization.routes';
import rbacRoutes from '@/modules/rbac/rbac.routes';
import userRoutes from '@/modules/user/user.routes';
import payrollRoutes from '@/modules/payroll/payroll.routes';
import benefitRoutes from '@/modules/benefit/benefit.routes';
import performanceRoutes from '@/modules/performance/performance.routes';
import trainingRoutes from '@/modules/training/training.routes';
import recruitmentRoutes from '@/modules/recruitment/recruitment.routes';
import employeeRoutes from '@/modules/employee/employee.routes';
import attendanceRoutes from '@/modules/attendance/attendance.routes';
import attendanceCorrectionRoutes from '@/modules/attendance/attendance-correction.routes';
import attendanceDeviceRoutes from '@/modules/attendance/attendance-device.routes';
import webhookRoutes from '@/modules/webhook/webhook.routes';
import leaveRoutes from '@/modules/leave/leave.routes';
import onboardingRoutes from '@/modules/onboarding/onboarding.routes';
import assetRoutes from '@/modules/asset/asset.routes';
import reportsRoutes from '@/modules/reports/reports.routes';
import auditLogRoutes from '@/modules/audit-log/audit-log.routes';
import workCalendarRoutes from '@/modules/work-calendar/work-calendar.routes';
import notificationRoutes from '@/modules/notification/notification.routes';
import permissionRequestRoutes from '@/modules/permission-request/permission-request.routes';
import employeeLoanRoutes from '@/modules/employee-loan/employee-loan.routes';
import travelExpenseRoutes from '@/modules/travel-expense/travel-expense.routes';
import workflowEngineRoutes from '@/modules/workflow-engine/workflow-engine.routes';
import documentManagementRoutes from '@/modules/document-management/document-management.routes';
import letterRoutes from '@/modules/letter/letter.routes';
import administrationRoutes from '@/modules/administration/administration.routes';
import companySettingsRoutes from '@/modules/company-settings/company-settings.routes';
import customFieldRoutes from '@/modules/custom-field/custom-field.routes';
import helpdeskRoutes from '@/modules/helpdesk/helpdesk.routes';
import engagementRoutes from '@/modules/engagement/engagement.routes';
import timesheetRoutes from '@/modules/timesheet/timesheet.routes';
import careersRoutes from '@/modules/careers/careers.routes';
import ewaRoutes from '@/modules/ewa/ewa.routes';
import dailyActivityRoutes from '@/modules/daily-activity/daily-activity.routes';
import announcementRoutes from '@/modules/announcement/announcement.routes';

const app = express();

// ==================== Security Middleware ====================

// Trust proxy for rate limiting behind Nginx
app.set('trust proxy', 1);

// Task 1.6 (SEC-013): per-request CSP nonce. Replaces 'unsafe-inline' so any
// inline style/script must carry this nonce.
app.use((_req: Request, res: Response, next) => {
  res.locals.nonce = crypto.randomBytes(16).toString('base64');
  next();
});

// helmet types its directive callbacks with Node's http types; res carries the
// Express locals at runtime.
const nonce = (_req: IncomingMessage, res: ServerResponse) =>
  `'nonce-${(res as unknown as Response).locals.nonce}'`;

// Helmet security headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", nonce],
        scriptSrc: ["'self'", nonce],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", config.app.url],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// CORS
app.use(
  cors({
    origin: config.cors.origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Requested-With', 'Idempotency-Key', 'X-Payroll-Unlock-Token', 'X-Payslip-Unlock',
      // X-Client-Type switches the auth response to body tokens; the two
      // trace headers are read by ErrorHandler to correlate a client's logs.
      'X-Client-Type', 'X-Request-Id', 'X-Correlation-Id'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-Office-Timezone', 'X-Server-Date', 'Idempotency-Replayed'],
    maxAge: 86400, // 24 hours
  })
);

// Global rate limiter. Dihitung PER SESI untuk pengguna yang sudah masuk, dan
// per IP hanya untuk request anonim: satu kantor duduk di belakang satu IP
// publik, jadi penghitungan per-IP membuat karyawan saling menghabiskan jatah
// satu sama lain (audit 27 Des 2026 kena 429 hanya dengan membuka ±15 halaman).
// Rute auth tetap punya limiter ketatnya sendiri di auth.routes.ts.
const globalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.app.env === 'development' ? Number.MAX_SAFE_INTEGER : config.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.app.env === 'development',
  keyGenerator: (req) => rateLimitKey(req, req.ip ?? 'tanpa-ip'),
  handler: (req, res) => {
    // Pesan menyebut berapa lama harus menunggu; tanpa ini layar hanya berbunyi
    // "coba lagi nanti" sementara server sudah mengirim Retry-After.
    const retryAfter = Number(res.getHeader('Retry-After')) || Math.ceil(config.rateLimit.windowMs / 1000);
    res.status(429).json({
      success: false,
      code: 'TOO_MANY_REQUESTS',
      message: `Terlalu banyak permintaan. Coba lagi dalam ${retryAfter} detik.`,
      retryAfterSeconds: retryAfter,
    });
  },
});

// ==================== Body Parsing Middleware ====================
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(config.session.secret));
// Sesudah cookie-parser: kunci limiter butuh cookie sesi (lihat rate-limit-key).
app.use(globalLimiter);
app.use(csrfProtection);
app.use(auditMutationFallback);
// Private uploads are served exclusively through authorized resource controllers.
app.use('/uploads', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Use the authorized file download endpoint' });
});

// ==================== Request Logging ====================
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.http(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`, {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration,
      ip: req.ip,
    });
  });
  next();
});

// ==================== Health Check ====================
const databaseReady = createReadinessProbe(() => prisma.$queryRaw`SELECT 1`);
const redisReady = createReadinessProbe(async () => {
  if (!await redisCache.ping()) throw new Error('Unavailable');
});
const rabbitReady = createReadinessProbe(async () => {
  if (!await rabbitMQBroker.isHealthy()) throw new Error('Unavailable');
});
const queueReady = createReadinessProbe(async () => {
  if (!await queueManager.isHealthy()) throw new Error('Unavailable');
});

app.get('/health/live', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ success: true });
});

app.get(['/health', '/health/ready'], async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const [databaseHealthy, redisHealthy, rabbitHealthy, queueHealthy] = await Promise.all([
    databaseReady(),
    config.redis.enabled ? redisReady() : Promise.resolve(false),
    config.rabbitmq.enabled ? rabbitReady() : Promise.resolve(false),
    config.queue.enabled ? queueReady() : Promise.resolve(false),
  ]);

  const enabledChecks = [
    databaseHealthy,
    !config.redis.enabled || redisHealthy,
    !config.rabbitmq.enabled || rabbitHealthy,
    !config.queue.enabled || queueHealthy,
  ];
  const isHealthy = enabledChecks.every(Boolean);

  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    message: isHealthy
      ? 'HRMS Enterprise API is running'
      : 'HRMS Enterprise API is degraded',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      database: databaseHealthy ? 'up' : 'down',
      redis: config.redis.enabled ? (redisHealthy ? 'up' : 'down') : 'disabled',
      rabbitmq: config.rabbitmq.enabled ? (rabbitHealthy ? 'up' : 'down') : 'disabled',
      queue: config.queue.enabled ? (queueHealthy ? 'up' : 'down') : 'disabled',
    },
  });
});

// ==================== API Routes ====================
const apiPrefix = config.app.apiPrefix;
app.use(`${apiPrefix}/private-files`, privateFilesRouter);

app.use(`${apiPrefix}/auth`, authRoutes);
app.use(`${apiPrefix}/organization`, organizationRoutes);
app.use(`${apiPrefix}/roles`, rbacRoutes);
app.use(`${apiPrefix}/users`, userRoutes);
app.use(`${apiPrefix}/payroll`, payrollRoutes);
app.use(`${apiPrefix}/benefits`, benefitRoutes);
app.use(`${apiPrefix}/performance`, performanceRoutes);
app.use(`${apiPrefix}/training`, trainingRoutes);
app.use(`${apiPrefix}/recruitment`, recruitmentRoutes);
app.use(`${apiPrefix}/employees`, employeeRoutes);
app.use(`${apiPrefix}/attendance`, attendanceRoutes);
app.use(`${apiPrefix}/attendance-corrections`, attendanceCorrectionRoutes);
app.use(`${apiPrefix}/attendance-devices`, attendanceDeviceRoutes);
app.use(`${apiPrefix}/webhooks`, webhookRoutes);
app.use(`${apiPrefix}/leave`, leaveRoutes);
app.use(`${apiPrefix}/onboarding`, onboardingRoutes);
app.use(`${apiPrefix}/assets`, assetRoutes);
app.use(`${apiPrefix}/reports`, reportsRoutes);
app.use(`${apiPrefix}/audit-logs`, auditLogRoutes);
app.use(`${apiPrefix}/work-calendars`, workCalendarRoutes);
app.use(`${apiPrefix}/notifications`, notificationRoutes);
app.use(`${apiPrefix}/permission-requests`, permissionRequestRoutes);
app.use(`${apiPrefix}/employee-loans`, employeeLoanRoutes);
app.use(`${apiPrefix}/travel-expenses`, travelExpenseRoutes);
app.use(`${apiPrefix}/workflow-engine`, workflowEngineRoutes);
app.use(`${apiPrefix}/documents`, documentManagementRoutes);
app.use(`${apiPrefix}/letters`, letterRoutes);
app.use(`${apiPrefix}/administration`, administrationRoutes);
app.use(`${apiPrefix}/company-settings`, companySettingsRoutes);
app.use(`${apiPrefix}/custom-fields`, customFieldRoutes);
app.use(`${apiPrefix}/helpdesk`, helpdeskRoutes);
app.use(`${apiPrefix}/engagement`, engagementRoutes);
app.use(`${apiPrefix}/timesheets`, timesheetRoutes);
// PUBLIK (GAP-48): halaman karier — tanpa autentikasi, lihat pagar di
// careers.routes.ts. Hanya hidup untuk tenant yang menyalakannya.
app.use(`${apiPrefix}/careers`, careersRoutes);
app.use(`${apiPrefix}/ewa`, ewaRoutes);
app.use(`${apiPrefix}/daily-activities`, dailyActivityRoutes);
app.use(`${apiPrefix}/announcements`, announcementRoutes);

// ==================== API Inventory (for mobile/integration teams) ====================
// Full route inventory (method + path + middleware names). Admin-gated: the
// surface map should not be public.
app.get(
  `${apiPrefix}/meta/endpoints`,
  authenticate,
  authorize({ resource: 'rbac', action: 'read' }),
  (_req: Request, res: Response) => {
    const endpoints = listEndpoints(app as never)
      .map((endpoint) => ({ path: endpoint.path, methods: endpoint.methods, middlewares: endpoint.middlewares }))
      .sort((a, b) => a.path.localeCompare(b.path));
    res.json({ success: true, data: { count: endpoints.length, endpoints } });
  }
);

// OpenAPI description, generated from this very router at request time so it
// cannot drift from the server. Admin-gated for the same reason as the
// inventory above.
app.get(
  `${apiPrefix}/meta/openapi.json`,
  authenticate,
  authorize({ resource: 'rbac', action: 'read' }),
  (_req: Request, res: Response) => {
    res.json(buildOpenApiDocument(app as never, {
      title: `${config.app.name} API`,
      // The package version is the only version this service actually has.
      version: process.env.npm_package_version ?? '1.0.0',
      serverUrl: `${config.app.url}${apiPrefix}`,
    }));
  }
);

// ==================== 404 Handler ====================
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: 'The requested resource was not found',
  });
});

// ==================== Global Error Handler ====================
app.use(errorHandler);

export default app;
