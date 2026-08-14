/**
 * Environment configuration with fail-fast validation.
 * No secret ever falls back to a hardcoded default.
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isTest = process.env.NODE_ENV === 'test';

/** Secrets that MUST come from the environment. No fallbacks. */
const REQUIRED_SECRETS = ['JWT_SECRET'];

function requireSecret(name) {
  const v = process.env[name];
  if (!v || !v.trim()) {
    throw new Error(
      `[config] Missing required environment variable: ${name}. ` +
      `Set it in backend/.env (see .env.example). Refusing to start with a default secret.`
    );
  }
  if (v.length < 16) {
    throw new Error(`[config] ${name} is too short (min 16 chars).`);
  }
  return v;
}

function optional(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function num(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// In test mode we allow an injected ephemeral secret so suites don't need a real .env.
if (isTest && !process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'test-only-secret-not-for-production';
}

for (const s of REQUIRED_SECRETS) requireSecret(s);

export const config = {
  env: optional('NODE_ENV', 'development'),
  isProduction: optional('NODE_ENV', 'development') === 'production',
  isTest,

  port: num('PORT', 4000),

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: optional('JWT_EXPIRES_IN', '12h'),
  },

  db: {
    // test suites override this with an isolated file
    file: optional('DB_FILE', path.resolve(__dirname, '../../wipms.db')),
    // 005G: driver switch. 'sqlite' (dev/test, default) | 'pg' (production, 1000-user)
    driver: optional('DB_DRIVER', 'sqlite'),
    pg: {
      host: optional('PGHOST', 'localhost'),
      port: num('PGPORT', 5432),
      user: optional('PGUSER', 'wipms'),
      password: optional('PGPASSWORD', ''),
      database: optional('PGDATABASE', 'wipms'),
      max: num('PGPOOL_MAX', 10),
    },
  },

  cors: {
    // explicit allowlist; '*' only permitted outside production
    origins: optional('CORS_ORIGINS', 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },

  rateLimit: {
    windowMs: num('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    max: num('RATE_LIMIT_MAX', 200),
    authWindowMs: num('AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
    authMax: num('AUTH_RATE_LIMIT_MAX', 500), // 500/15m — proteksi brute-force dasar, tak mengganggu staff di belakang 1 IP kantor
  },

  upload: {
    dir: optional('UPLOAD_DIR', path.resolve(__dirname, '../../uploads')),
    maxBytes: num('UPLOAD_MAX_BYTES', 5 * 1024 * 1024),
    allowedMime: optional(
      'UPLOAD_ALLOWED_MIME',
      'image/jpeg,image/png,image/webp,application/pdf'
    ).split(',').map((s) => s.trim()).filter(Boolean),
  },

  gemini: {
    // optional feature: absent key disables the endpoint, never a hardcoded default
    key: optional('GEMINI_KEY', ''),
    model: optional('GEMINI_MODEL', 'gemini-2.0-flash'),
  },
};

export default config;
