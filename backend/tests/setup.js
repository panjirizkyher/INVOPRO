/**
 * Test bootstrap: isolated database, never the production wipms.db.
 * Must run before any src/ module is imported (see vitest.config.js setupFiles).
 */
import fs from 'fs';
import path from 'path';
import os from 'os';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wipms-test-'));
const testDbPath = path.join(tmpDir, 'test.db');

process.env.NODE_ENV = 'test';
process.env.DB_PATH = testDbPath;
process.env.JWT_SECRET = 'test-only-secret-at-least-16-chars-long';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.GEMINI_KEY = '';

globalThis.__WIPMS_TEST_DB__ = testDbPath;
globalThis.__WIPMS_TEST_DIR__ = tmpDir;

process.on('exit', () => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});
