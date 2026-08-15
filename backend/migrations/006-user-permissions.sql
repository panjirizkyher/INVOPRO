-- 006-user-permissions.sql
-- GRANULAR PERMISSION MATRIX (Panji): per-user override di atas role.
-- granted=1 -> tambah, granted=0 -> revoke dari role (explicit deny).
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id BIGINT NOT NULL,
  permission_id BIGINT NOT NULL,
  granted INTEGER NOT NULL DEFAULT 1,
  updated_by BIGINT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, permission_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);
