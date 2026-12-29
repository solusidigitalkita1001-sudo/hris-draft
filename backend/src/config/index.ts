import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Task 0.1 (SEC-001, SEC-002, OPS-002): validate env at bootstrap.
// Security secrets are REQUIRED with no fallback — the app must refuse to start
// rather than run on a guessable default key.
const csv = (val?: string) => (val ? val.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
const envBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z.object({
  // App
  APP_NAME: z.string().default('HRMS Enterprise API'),
  APP_PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().default('http://localhost:3000'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PREFIX: z.string().default('/api/v1'),
  // Explicit opt-in for HTTP installations; production defaults to HTTPS cookies.
  COOKIE_SECURE: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),

  // Database — required
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive().default(40),
  DB_POOL_TIMEOUT: z.coerce.number().int().positive().default(10),
  DB_SLOW_QUERY_MS: z.coerce.number().int().positive().default(2000),
  READ_REPLICA_DATABASE_URL: z.string().optional(), // Task 2.9: optional read replica

  // Redis
  REDIS_ENABLED: envBoolean.default('true'),
  REDIS_URL: z.string().default(''),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().default(6379),
  REDIS_PASSWORD: z.string().default(''),
  REDIS_DB: z.coerce.number().int().default(0),
  REDIS_KEY_PREFIX: z.string().default('hrms:'),

  // RabbitMQ
  RABBITMQ_URL: z.string().default('amqp://guest:guest@localhost:5672'),
  RABBITMQ_EXCHANGE: z.string().default('hrms.domain-events'),
  RABBITMQ_QUEUE_PREFIX: z.string().default('hrms'),
  RABBITMQ_PREFETCH: z.coerce.number().int().default(20),
  RABBITMQ_ENABLED: envBoolean.default('true'),

  // Queue
  QUEUE_ENABLED: envBoolean.optional(),
  QUEUE_DEFAULT_ATTEMPTS: z.coerce.number().int().default(3),
  QUEUE_DEFAULT_BACKOFF_MS: z.coerce.number().int().default(5000),

  // JWT — required secrets, no fallback
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  JWT_ISSUER: z.string().default('hrms-enterprise'),
  // Sliding idle window sesi (menit). Refresh ditolak bila token menganggur
  // melewati batas ini. Harus > umur access token (15m) agar pengguna aktif
  // tidak ikut terlogout; 0 menonaktifkan pemeriksaan.
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce
    .number()
    .int()
    .refine((value) => value === 0 || (value >= 16 && value <= 1440), {
      message: 'SESSION_IDLE_TIMEOUT_MINUTES must be 0 (disabled) or between 16 and 1440',
    })
    .default(30),

  // Password
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().default(12),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().default(8),
  PASSWORD_MAX_LENGTH: z.coerce.number().int().default(128),
  MAX_LOGIN_ATTEMPTS: z.coerce.number().int().default(5),
  LOCKOUT_DURATION_MINUTES: z.coerce.number().int().default(15),

  // Rate limit
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().default(900000),
  // 100/15 menit mencekik pemakaian normal: satu halaman SPA memicu 5-8
  // request, jadi satu jam kerja HR yang wajar langsung menabraknya. Dengan
  // penghitungan per sesi (lihat shared/security/rate-limit-key.ts) angka ini
  // melindungi dari penyalahgunaan tanpa menghukum pemakaian biasa.
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().default(1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().default(10),

  // CORS
  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  // Mail
  SMTP_ENABLED: z.enum(['true', 'false']).transform((value) => value === 'true').default('false'),
  SMTP_HOST: z.string().default('smtp.mailtrap.io'),
  SMTP_PORT: z.coerce.number().int().default(2525),
  SMTP_SECURE: z.enum(['true', 'false']).transform((value) => value === 'true').default('false'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('noreply@hrms.com'),
  SMTP_FROM_NAME: z.string().default('HRMS Enterprise'),
  PASSWORD_RESET_URL: z.string().url().default('http://localhost:5173/reset-password'),
  /// Where a payslip-available email points. A deep link only — it carries no
  /// credential, so opening it still costs a login and the payslip PIN.
  PAYSLIP_SELF_SERVICE_URL: z.string().url().default('http://localhost:5173/my-payslips'),
  /// Web app origin. Used to land a finished SSO login back in the browser app;
  /// only paths relative to this origin are ever redirected to.
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(60).default(15),

  // Upload
  UPLOAD_MAX_FILE_SIZE: z.coerce.number().int().default(5242880),
  UPLOAD_ALLOWED_MIMES: z.string().default('image/jpeg,image/png,image/gif,application/pdf'),
  UPLOAD_PATH: z.string().default('uploads'),

  // Logging
  LOG_LEVEL: z.string().default('debug'),
  LOG_DIR: z.string().default('logs'),

  // Security secrets — required, no fallback
  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 chars'),
  CSRF_SECRET: z.string().min(16, 'CSRF_SECRET must be at least 16 chars'),
  ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 chars (AES-256)'),
  // Rotation: the key a stored value was encrypted with before the current one.
  // Decryption falls back to it, encryption never uses it, so rotating the key
  // does not strand existing TOTP secrets or device tokens. Unset once every
  // stored value has been rewritten under the current key.
  ENCRYPTION_KEY_PREVIOUS: z.string().min(32, 'ENCRYPTION_KEY_PREVIOUS must be at least 32 chars (AES-256)').optional(),

  // Native push providers. Optional as a group: delivery is persisted as
  // BLOCKED_CONFIG until the complete provider credential set is supplied.
  FCM_PROJECT_ID: z.string().default(''),
  FCM_CLIENT_EMAIL: z.string().default(''),
  FCM_PRIVATE_KEY: z.string().default(''),
  APNS_KEY_ID: z.string().default(''),
  APNS_TEAM_ID: z.string().default(''),
  APNS_BUNDLE_ID: z.string().default(''),
  APNS_PRIVATE_KEY: z.string().default(''),
  APNS_USE_SANDBOX: z.enum(['true', 'false']).transform((value) => value === 'true').default('false'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate environment. Throws a descriptive Error listing every
 * missing/invalid variable. Exported so tests can assert failure behavior.
 */
const GUARDED_SECRET_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'SESSION_SECRET',
  'CSRF_SECRET',
  'ENCRYPTION_KEY',
] as const;

/**
 * Placeholder shapes shipped in .env/.env.example; length checks alone let them
 * straight through to production, so reject them explicitly there.
 *
 * The pattern used to be anchored at the start, which caught
 * `dev-encryption-key-…` and missed `session-secret-development-key-2024` and
 * `csrf-secret-development-key-2024` — both of which were found running in
 * production. A forgeable CSRF secret is not a cosmetic problem: the
 * double-submit token is signed with it, so anyone who knows the value can mint
 * a token that passes and the protection is gone. So the giveaway words are now
 * matched anywhere in the value.
 */
const PLACEHOLDER_SECRET_PATTERN =
  /(^(dev-|your-|test-|example|change[-_]?me))|(development|placeholder|changeme|secret-key|insecure|sample)/i;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  if (result.data.NODE_ENV === 'production') {
    const offenders = GUARDED_SECRET_KEYS.filter((key) => PLACEHOLDER_SECRET_PATTERN.test(result.data[key]));
    const problems = offenders.map(
      (key) => `  - ${key}: placeholder/dev value is not allowed in production; set a strong random secret`,
    );

    // One secret for both token types means a stolen access token is also a
    // refresh token to anything that forgets to check the `type` claim. The
    // claim is checked today, but a single compromised value should not be one
    // oversight away from an unexpirable session.
    if (result.data.JWT_ACCESS_SECRET === result.data.JWT_REFRESH_SECRET) {
      problems.push('  - JWT_REFRESH_SECRET: must differ from JWT_ACCESS_SECRET');
    }

    if (problems.length) {
      throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
    }
  }
  return result.data;
}

export function buildConfig(env: Env) {
  return {
    app: {
      name: env.APP_NAME,
      port: env.APP_PORT,
      url: env.APP_URL,
      env: env.NODE_ENV,
      apiPrefix: env.API_PREFIX,
    },
    database: {
      url: env.DATABASE_URL,
      readReplicaUrl: env.READ_REPLICA_DATABASE_URL,
      connectionLimit: env.DB_CONNECTION_LIMIT,
      poolTimeout: env.DB_POOL_TIMEOUT,
      slowQueryMs: env.DB_SLOW_QUERY_MS,
    },
    redis: {
      enabled: env.NODE_ENV !== 'test' && env.REDIS_ENABLED,
      url: env.REDIS_URL,
      host: env.REDIS_HOST,
      port: env.REDIS_PORT,
      password: env.REDIS_PASSWORD,
      db: env.REDIS_DB,
      keyPrefix: env.REDIS_KEY_PREFIX,
    },
    rabbitmq: {
      url: env.RABBITMQ_URL,
      exchange: env.RABBITMQ_EXCHANGE,
      queuePrefix: env.RABBITMQ_QUEUE_PREFIX,
      prefetch: env.RABBITMQ_PREFETCH,
      enabled: env.NODE_ENV !== 'test' && env.RABBITMQ_ENABLED,
    },
    queue: {
      enabled: env.NODE_ENV !== 'test' && (env.QUEUE_ENABLED ?? env.REDIS_ENABLED),
      defaultAttempts: env.QUEUE_DEFAULT_ATTEMPTS,
      defaultBackoffMs: env.QUEUE_DEFAULT_BACKOFF_MS,
    },
    jwt: {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
      issuer: env.JWT_ISSUER,
      sessionIdleTimeoutMinutes: env.SESSION_IDLE_TIMEOUT_MINUTES,
    },
    password: {
      saltRounds: env.BCRYPT_SALT_ROUNDS,
      minLength: env.PASSWORD_MIN_LENGTH,
      maxLength: env.PASSWORD_MAX_LENGTH,
      maxLoginAttempts: env.MAX_LOGIN_ATTEMPTS,
      lockoutDurationMinutes: env.LOCKOUT_DURATION_MINUTES,
    },
    rateLimit: {
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
      authMax: env.AUTH_RATE_LIMIT_MAX,
    },
    cors: { origins: csv(env.CORS_ORIGINS) ?? ['http://localhost:5173'] },
    mail: {
      enabled: env.SMTP_ENABLED,
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.SMTP_FROM,
      fromName: env.SMTP_FROM_NAME,
    },
    passwordReset: {
      url: env.PASSWORD_RESET_URL,
      ttlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
    },
    payslip: {
      selfServiceUrl: env.PAYSLIP_SELF_SERVICE_URL,
    },
    frontend: {
      url: env.FRONTEND_URL,
    },
    upload: {
      maxFileSize: env.UPLOAD_MAX_FILE_SIZE,
      allowedMimes: csv(env.UPLOAD_ALLOWED_MIMES) ?? [],
      uploadPath: env.UPLOAD_PATH,
    },
    logging: { level: env.LOG_LEVEL, dir: env.LOG_DIR },
    cookies: { secure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production' },
    session: { secret: env.SESSION_SECRET },
    csrf: { secret: env.CSRF_SECRET },
    encryption: { key: env.ENCRYPTION_KEY, previousKey: env.ENCRYPTION_KEY_PREVIOUS },
    push: {
      fcm: {
        projectId: env.FCM_PROJECT_ID,
        clientEmail: env.FCM_CLIENT_EMAIL,
        privateKey: env.FCM_PRIVATE_KEY.replace(/\\n/g, '\n'),
      },
      apns: {
        keyId: env.APNS_KEY_ID,
        teamId: env.APNS_TEAM_ID,
        bundleId: env.APNS_BUNDLE_ID,
        privateKey: env.APNS_PRIVATE_KEY.replace(/\\n/g, '\n'),
        sandbox: env.APNS_USE_SANDBOX,
      },
    },
  };
}

export type Config = ReturnType<typeof buildConfig>;

function initConfig(): Config {
  try {
    return buildConfig(loadEnv());
  } catch (err) {
    // Fail fast with a clear message and non-zero exit — do NOT run on defaults.
    console.error(`\n[FATAL] ${(err as Error).message}\n`);
    process.exit(1);
  }
}

export const config: Config = initConfig();

export default config;
