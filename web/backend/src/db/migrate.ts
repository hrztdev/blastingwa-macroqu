import { sql } from './index';
import { hashPassword, generateApiToken } from '../lib/crypto';

export async function runMigrations() {
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(64) UNIQUE NOT NULL,
      full_name VARCHAR(128),
      password_hash TEXT NOT NULL,
      role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('owner', 'admin', 'user')),
      status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended')),
      api_token VARCHAR(128) UNIQUE NOT NULL,
      balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
      deposit_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
      total_sent INTEGER NOT NULL DEFAULT 0,
      bank_method VARCHAR(24) DEFAULT 'bank',
      bank_name VARCHAR(64),
      bank_account_number VARCHAR(64),
      bank_account_name VARCHAR(128),
      bank_locked BOOLEAN NOT NULL DEFAULT FALSE,
      admin_badge VARCHAR(64),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(128);`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS bank_method VARCHAR(24) DEFAULT 'bank';`;

  await sql`
    CREATE TABLE IF NOT EXISTS rooms (
      id SERIAL PRIMARY KEY,
      creator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(120) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'closed' CHECK (status IN ('open', 'closed')),
      rate_per_msg NUMERIC(12, 2) NOT NULL DEFAULT 100,
      delay_seconds INTEGER NOT NULL DEFAULT 15,
      max_followers INTEGER NOT NULL DEFAULT 20,
      rules_note TEXT,
      watch_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      watch_phone VARCHAR(32),
      watch_message TEXT,
      watch_mode VARCHAR(16) NOT NULL DEFAULT 'idle',
      watch_interval_minutes INTEGER NOT NULL DEFAULT 15,
      telegram_chat_id BIGINT UNIQUE,
      telegram_group_title VARCHAR(160),
      shift_started_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      closed_at TIMESTAMPTZ
    );
  `;

  await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS rules_note TEXT;`;
  await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS watch_enabled BOOLEAN NOT NULL DEFAULT FALSE;`;
  await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS watch_message TEXT;`;
  await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS watch_mode VARCHAR(16) NOT NULL DEFAULT 'idle';`;
  await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS watch_interval_minutes INTEGER NOT NULL DEFAULT 15;`;

  await sql`
    CREATE TABLE IF NOT EXISTS room_followers (
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (room_id, user_id)
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS templates (
      id SERIAL PRIMARY KEY,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      title VARCHAR(120) NOT NULL DEFAULT 'Template',
      content TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS devices (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_code VARCHAR(128) NOT NULL,
      last_room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
      sent_today INTEGER NOT NULL DEFAULT 0,
      last_reset_date DATE NOT NULL DEFAULT CURRENT_DATE,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, device_code)
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS queue (
      id BIGSERIAL PRIMARY KEY,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      phone VARCHAR(32) NOT NULL,
      target_name VARCHAR(120),
      var1 VARCHAR(255),
      var2 VARCHAR(255),
      var3 VARCHAR(255),
      var4 VARCHAR(255),
      var5 VARCHAR(255),
      var6 VARCHAR(255),
      var7 VARCHAR(255),
      var8 VARCHAR(255),
      var9 VARCHAR(255),
      var10 VARCHAR(255),
      custom_message TEXT,
      status VARCHAR(16) NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'processing', 'sent', 'non_wa', 'failed')),
      assigned_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_device_code VARCHAR(128),
      claimed_at TIMESTAMPTZ,
      reported_at TIMESTAMPTZ,
      error_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS target_name VARCHAR(120);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var1 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var2 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var3 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var4 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var5 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var6 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var7 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var8 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var9 VARCHAR(255);`;
  await sql`ALTER TABLE queue ADD COLUMN IF NOT EXISTS var10 VARCHAR(255);`;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_queue_claim
      ON queue (room_id, status, id)
      WHERE status = 'ready';
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_queue_report_24h
      ON queue (assigned_user_id, reported_at DESC)
      WHERE reported_at IS NOT NULL;
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS watch_sessions (
      id BIGSERIAL PRIMARY KEY,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_code VARCHAR(128) NOT NULL,
      watch_phone VARCHAR(32) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'expired')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      done_at TIMESTAMPTZ
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_watch_lookup
      ON watch_sessions (room_id, user_id, device_code, status);
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS balance_logs (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      wallet_type VARCHAR(24) NOT NULL CHECK (wallet_type IN ('balance', 'deposit_balance')),
      delta NUMERIC(14, 2) NOT NULL,
      balance_after NUMERIC(14, 2) NOT NULL,
      ref_type VARCHAR(32) NOT NULL,
      ref_id BIGINT,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS owner_payment_accounts (
      id SERIAL PRIMARY KEY,
      account_type VARCHAR(24) NOT NULL DEFAULT 'bank',
      bank_name VARCHAR(64) NOT NULL,
      account_number VARCHAR(64) NOT NULL,
      account_name VARCHAR(128) NOT NULL,
      note TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`ALTER TABLE owner_payment_accounts ADD COLUMN IF NOT EXISTS account_type VARCHAR(24) NOT NULL DEFAULT 'bank';`;
  await sql`ALTER TABLE owner_payment_accounts ADD COLUMN IF NOT EXISTS note TEXT;`;

  await sql`
    CREATE TABLE IF NOT EXISTS deposit_requests (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount NUMERIC(14, 2) NOT NULL,
      payment_account_id INTEGER REFERENCES owner_payment_accounts(id) ON DELETE SET NULL,
      proof_note TEXT,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS withdrawals (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount NUMERIC(14, 2) NOT NULL,
      bank_snapshot TEXT NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS room_payment_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount NUMERIC(14, 2) NOT NULL,
      bank_snapshot TEXT NOT NULL,
      note TEXT,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS admin_payout_requests (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount NUMERIC(14, 2) NOT NULL,
      note TEXT,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS bank_reset_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS admin_ratings (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
      comment TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (admin_id, user_id)
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS settings (
      key VARCHAR(64) PRIMARY KEY,
      value TEXT NOT NULL
    );
  `;

  await sql`
    INSERT INTO settings (key, value)
    VALUES ('deposit_rate_per_db', '100')
    ON CONFLICT (key) DO NOTHING;
  `;

  await sql`
    INSERT INTO settings (key, value)
    VALUES ('telegram_result_retention_days', '7')
    ON CONFLICT (key) DO NOTHING;
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS telegram_results (
      id BIGSERIAL PRIMARY KEY,
      room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
      chat_id BIGINT NOT NULL,
      chat_title VARCHAR(160),
      message_id BIGINT NOT NULL,
      status_message_id BIGINT,
      tg_user_id BIGINT NOT NULL,
      tg_username VARCHAR(128) NOT NULL,
      phone_target VARCHAR(32),
      claimed_qty INTEGER NOT NULL,
      verified_qty INTEGER NOT NULL DEFAULT 0,
      status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
      reviewed_by VARCHAR(128),
      reviewed_at TIMESTAMPTZ,
      report_date DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_tg_results_chat_date
      ON telegram_results (chat_id, report_date, status);
  `;

  const owners = await sql`SELECT id FROM users WHERE role = 'owner' LIMIT 1`;
  if (owners.length === 0) {
    const ownerPass = process.env.DEFAULT_OWNER_PASSWORD || 'owner12345';
    const hash = await hashPassword(ownerPass);
    const token = generateApiToken();
    const [owner] = await sql`
      INSERT INTO users (username, full_name, password_hash, role, status, api_token)
      VALUES ('owner', 'Owner Pusat', ${hash}, 'owner', 'active', ${token})
      RETURNING id
    `;
    await sql`
      INSERT INTO rooms (creator_id, name, status, rate_per_msg, delay_seconds, max_followers)
      VALUES (${owner.id}, 'Pusat Kendali', 'closed', 750, 3, 50)
    `;
  }
}

if (import.meta.main) {
  runMigrations()
    .then(() => {
      console.log('Migrations completed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
