/**
 * Validation boundary — no external dependency (STEP: no new packages
 * beyond Vitest). Small schema runner, rejects before the service layer.
 */
import { ValidationError } from '../utils/errors.js';

const isNil = (v) => v === undefined || v === null || v === '';

const RULES = {
  required: (v) => (isNil(v) ? 'wajib diisi' : null),

  string: (v) => (isNil(v) || typeof v === 'string' ? null : 'harus berupa teks'),

  email: (v) =>
    isNil(v) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? null : 'format email tidak valid',

  int: (v) =>
    isNil(v) || Number.isInteger(Number(v)) ? null : 'harus berupa bilangan bulat',

  positiveInt: (v) =>
    isNil(v) || (Number.isInteger(Number(v)) && Number(v) > 0)
      ? null
      : 'harus bilangan bulat lebih dari 0',

  number: (v) => (isNil(v) || Number.isFinite(Number(v)) ? null : 'harus berupa angka'),

  minLength: (n) => (v) =>
    isNil(v) || String(v).length >= n ? null : `minimal ${n} karakter`,

  maxLength: (n) => (v) =>
    isNil(v) || String(v).length <= n ? null : `maksimal ${n} karakter`,
};

function resolveRule(rule) {
  if (typeof rule === 'function') return rule;
  if (RULES[rule]) return RULES[rule];
  // support "fn:arg" syntax e.g. minLength:3
  const idx = typeof rule === 'string' ? rule.indexOf(':') : -1;
  if (idx > -1) {
    const name = rule.slice(0, idx);
    const arg = rule.slice(idx + 1);
    if (RULES[name] && RULES[name].length >= 1) return RULES[name](arg);
  }
  return null;
}

/**
 * schema: { field: [rule, ...] }  where rule is a key of RULES, "fn:arg", or a function
 * source: 'body' | 'params' | 'query'
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const data = req[source] || {};
    const errors = {};

    for (const [field, rules] of Object.entries(schema)) {
      for (const rule of rules) {
        const fn = typeof rule === 'function' ? rule : resolveRule(rule);
        if (!fn) continue;
        const msg = fn(data[field]);
        if (msg) {
          errors[field] = msg;
          break;
        }
      }
    }

    if (Object.keys(errors).length) {
      return next(new ValidationError('Data yang dikirim tidak valid.', errors));
    }
    return next();
  };
}

export { RULES };
export default { validate, RULES };
