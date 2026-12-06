import mysql, { Pool } from 'mysql2/promise';

let mysqlPool: Pool | null = null;
let schemaInitialized = false;
let inProcessMutex: Promise<void> = Promise.resolve();

export function isMysqlConfigured(): boolean {
  if (process.env.DATABASE_URL?.trim().startsWith('mysql://')) {
    return true;
  }
  return Boolean(
    process.env.MYSQL_HOST?.trim() &&
      process.env.MYSQL_USER?.trim() &&
      process.env.MYSQL_DATABASE?.trim()
  );
}

export function getMysqlPool(): Pool | null {
  if (!isMysqlConfigured()) return null;
  if (mysqlPool) return mysqlPool;

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && databaseUrl.startsWith('mysql://')) {
    mysqlPool = mysql.createPool({
      uri: databaseUrl,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      timezone: '+03:00',
    });
  } else {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST?.trim() || 'localhost',
      port: Number(process.env.MYSQL_PORT || '3306'),
      user: process.env.MYSQL_USER?.trim(),
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE?.trim(),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      timezone: '+03:00',
    });
  }

  return mysqlPool;
}

export async function ensureMysqlSchema(): Promise<void> {
  if (schemaInitialized) return;
  const pool = getMysqlPool();
  if (!pool) return;

  const statements = [
    `CREATE TABLE IF NOT EXISTS admin_users (
      id VARCHAR(64) PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      username VARCHAR(100) NOT NULL UNIQUE,
      email VARCHAR(150) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'super_admin',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_login DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS admin_sessions (
      id VARCHAR(64) PRIMARY KEY,
      admin_id VARCHAR(64) NOT NULL,
      session_token_hash VARCHAR(128) NOT NULL UNIQUE,
      user_agent VARCHAR(255) DEFAULT NULL,
      ip_address VARCHAR(64) DEFAULT NULL,
      remember_me BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_sessions_admin FOREIGN KEY (admin_id) REFERENCES admin_users (id) ON DELETE CASCADE,
      INDEX idx_session_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS admin_password_resets (
      id VARCHAR(64) PRIMARY KEY,
      admin_id VARCHAR(64) NOT NULL,
      token_hash VARCHAR(128) NOT NULL UNIQUE,
      code_hash VARCHAR(128) NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_resets_admin FOREIGN KEY (admin_id) REFERENCES admin_users (id) ON DELETE CASCADE,
      INDEX idx_reset_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id VARCHAR(64) PRIMARY KEY,
      admin_id VARCHAR(64) NOT NULL,
      action VARCHAR(80) NOT NULL,
      description TEXT NOT NULL,
      ip_address VARCHAR(64) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_logs_admin FOREIGN KEY (admin_id) REFERENCES admin_users (id) ON DELETE CASCADE,
      INDEX idx_log_admin_date (admin_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS clients (
      id VARCHAR(64) PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      phone VARCHAR(50) NOT NULL,
      company VARCHAR(150) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS services (
      id VARCHAR(64) PRIMARY KEY,
      name_en VARCHAR(200) NOT NULL,
      name_sw VARCHAR(200) NOT NULL,
      description_en TEXT NOT NULL,
      description_sw TEXT NOT NULL,
      duration_minutes INT NOT NULL DEFAULT 30,
      default_meeting_type ENUM('online', 'physical', 'both') DEFAULT 'both',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS appointments (
      id VARCHAR(64) PRIMARY KEY,
      reference_number VARCHAR(32) NOT NULL UNIQUE,
      client_id VARCHAR(64) NOT NULL,
      service_id VARCHAR(64) NOT NULL,
      appointment_date DATE NOT NULL,
      start_time VARCHAR(10) NOT NULL,
      end_time VARCHAR(10) NOT NULL,
      timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
      meeting_type ENUM('online', 'physical') NOT NULL DEFAULT 'online',
      meeting_link VARCHAR(500) DEFAULT NULL,
      meeting_location VARCHAR(255) DEFAULT NULL,
      google_event_id VARCHAR(255) DEFAULT NULL,
      status ENUM('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
      budget_range VARCHAR(100) DEFAULT NULL,
      project_description TEXT DEFAULT NULL,
      additional_notes TEXT DEFAULT NULL,
      admin_notes TEXT DEFAULT NULL,
      approved_by VARCHAR(64) DEFAULT NULL,
      rejected_by VARCHAR(64) DEFAULT NULL,
      approved_at DATETIME DEFAULT NULL,
      rejected_at DATETIME DEFAULT NULL,
      rejection_reason TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_appointments_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
      CONSTRAINT fk_appointments_service FOREIGN KEY (service_id) REFERENCES services (id) ON DELETE RESTRICT,
      INDEX idx_date_status (appointment_date, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS appointment_settings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      setting_key VARCHAR(100) NOT NULL UNIQUE,
      setting_value TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS blocked_dates (
      id VARCHAR(64) PRIMARY KEY,
      blocked_date DATE NOT NULL UNIQUE,
      reason VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS blocked_time_slots (
      id VARCHAR(64) PRIMARY KEY,
      slot_date DATE NOT NULL,
      start_time VARCHAR(10) NOT NULL,
      end_time VARCHAR(10) NOT NULL,
      reason VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_blocked_slot (slot_date, start_time)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS appointment_notifications (
      id VARCHAR(64) PRIMARY KEY,
      appointment_id VARCHAR(64) NOT NULL,
      recipient_email VARCHAR(150) NOT NULL,
      notification_type VARCHAR(64) NOT NULL,
      status ENUM('sent', 'failed', 'skipped') NOT NULL DEFAULT 'sent',
      error_message TEXT DEFAULT NULL,
      sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_notifications_appointment FOREIGN KEY (appointment_id) REFERENCES appointments (id) ON DELETE CASCADE,
      UNIQUE KEY uniq_reminder_once (appointment_id, notification_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS calendar_integrations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      provider VARCHAR(50) NOT NULL DEFAULT 'google' UNIQUE,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      token_expiry DATETIME NOT NULL,
      calendar_email VARCHAR(150) DEFAULT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) {
    await pool.execute(sql);
  }
  schemaInitialized = true;
}

/**
 * Serializes critical booking writes across concurrent requests to prevent double bookings.
 */
export async function withBookingLock<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const previous = inProcessMutex;
  inProcessMutex = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;

  const pool = getMysqlPool();
  if (pool) {
    const conn = await pool.getConnection();
    try {
      await conn.execute('SELECT GET_LOCK(?, 10)', ['charles_websites_booking_lock']);
      return await fn();
    } finally {
      await conn.execute('SELECT RELEASE_LOCK(?)', ['charles_websites_booking_lock']).catch(() => {});
      conn.release();
      release();
    }
  }

  try {
    return await fn();
  } finally {
    release();
  }
}
