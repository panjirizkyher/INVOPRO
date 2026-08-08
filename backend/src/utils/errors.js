/**
 * Application error taxonomy.
 * Every error carries a machine code + a user-facing Indonesian message.
 * Raw SQL / stack traces never reach the client.
 */

export class AppError extends Error {
  constructor(message, { code = 'INTERNAL_ERROR', status = 500, details = null, cause = null } = {}) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
    this.cause = cause;
    this.isOperational = true;
    Error.captureStackTrace?.(this, new.target);
  }
}

/** 400 — malformed or invalid payload */
export class ValidationError extends AppError {
  constructor(message = 'Data yang dikirim tidak valid.', details = null) {
    super(message, { code: 'VALIDATION_ERROR', status: 400, details });
  }
}

/** 401 — not authenticated */
export class AuthenticationError extends AppError {
  constructor(message = 'Sesi tidak valid. Silakan login kembali.', code = 'UNAUTHENTICATED') {
    super(message, { code, status: 401 });
  }
}

/** 403 — authenticated but not permitted */
export class AuthorizationError extends AppError {
  constructor(message = 'Anda tidak memiliki akses untuk tindakan ini.', details = null) {
    super(message, { code: 'FORBIDDEN', status: 403, details });
  }
}

/** 404 */
export class NotFoundError extends AppError {
  constructor(message = 'Data tidak ditemukan.', code = 'NOT_FOUND') {
    super(message, { code, status: 404 });
  }
}

/** 409 — state conflict (ticket already claimed, illegal transition) */
export class ConflictError extends AppError {
  constructor(message = 'Terjadi konflik status data.', code = 'CONFLICT', details = null) {
    super(message, { code, status: 409, details });
  }
}

/** 422 — business rule rejected an otherwise well-formed request */
export class BusinessRuleError extends AppError {
  constructor(message = 'Aturan bisnis tidak terpenuhi.', code = 'BUSINESS_RULE_VIOLATION', details = null) {
    super(message, { code, status: 422, details });
  }
}

/** 500 — data layer failure; original error is logged, never returned */
export class DatabaseError extends AppError {
  constructor(message = 'Terjadi kesalahan pada penyimpanan data.', cause = null) {
    super(message, { code: 'DATABASE_ERROR', status: 500, cause });
  }
}
