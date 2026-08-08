/**
 * Logger with mandatory redaction.
 * Secrets must never reach stdout.
 */
import config from '../config/index.js';

const REDACT_KEYS = [
  'password', 'password_hash', 'passwordHash', 'token', 'access_token',
  'refresh_token', 'authorization', 'jwt', 'secret', 'api_key', 'apiKey',
  'gemini_key', 'geminiKey', 'JWT_SECRET', 'GEMINI_KEY',
];

const REDACTED = '[REDACTED]';

function redact(value, depth = 0) {
  if (depth > 6 || value == null) return value;
  if (typeof value === 'string') {
    // strip bearer tokens embedded in strings
    return value.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, `Bearer ${REDACTED}`);
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACT_KEYS.some((r) => k.toLowerCase() === r.toLowerCase())
        ? REDACTED
        : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function emit(level, msg, meta) {
  if (config.isTest && level === 'debug') return;
  const line = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const out = JSON.stringify(line);
  if (level === 'error') console.error(out);
  else if (level === 'warn') console.warn(out);
  else console.log(out);
}

export const logger = {
  debug: (msg, meta) => emit('debug', msg, meta),
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
  redact,
};

export default logger;
