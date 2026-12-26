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
      google_meet_link VARCHAR(500) DEFAULT NULL,
      google_calendar_event_id VARCHAR(255) DEFAULT NULL,
      google_meet_conference_id VARCHAR(128) DEFAULT NULL,
      google_meet_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      google_meet_error TEXT DEFAULT NULL,
      appointment_timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
      admin_confirmation_email_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      client_confirmation_email_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      admin_confirmation_email_error TEXT DEFAULT NULL,
      client_confirmation_email_error TEXT DEFAULT NULL,
      admin_reminder_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      client_reminder_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      admin_reminder_error TEXT DEFAULT NULL,
      client_reminder_error TEXT DEFAULT NULL,
      admin_reminder_sent_at DATETIME DEFAULT NULL,
      client_reminder_sent_at DATETIME DEFAULT NULL,
      reminder_scheduled_at DATETIME DEFAULT NULL,
      appointment_updated_at DATETIME DEFAULT NULL,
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
      appointment_title VARCHAR(200) DEFAULT NULL,
      appointment_source VARCHAR(32) NOT NULL DEFAULT 'client_online',
      meeting_method VARCHAR(32) NOT NULL DEFAULT 'google_meet',
      created_by_admin_id VARCHAR(64) DEFAULT NULL,
      updated_by_admin_id VARCHAR(64) DEFAULT NULL,
      notification_preference VARCHAR(32) NOT NULL DEFAULT 'both',
      sms_consent BOOLEAN NOT NULL DEFAULT FALSE,
      sms_confirmation_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      sms_confirmation_error TEXT DEFAULT NULL,
      sms_reminder_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      sms_reminder_error TEXT DEFAULT NULL,
      CONSTRAINT fk_appointments_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
      CONSTRAINT fk_appointments_service FOREIGN KEY (service_id) REFERENCES services (id) ON DELETE RESTRICT,
      INDEX idx_date_status (appointment_date, status),
      INDEX idx_reminder_due (status, reminder_scheduled_at),
      INDEX idx_appointments_source_date (appointment_source, appointment_date)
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
    `CREATE TABLE IF NOT EXISTS special_date_overrides (
      id VARCHAR(64) PRIMARY KEY,
      override_date DATE NOT NULL UNIQUE,
      mode ENUM('blocked', 'custom_hours') NOT NULL DEFAULT 'blocked',
      category VARCHAR(32) NOT NULL DEFAULT 'custom',
      label VARCHAR(160) DEFAULT NULL,
      sessions_json TEXT DEFAULT NULL,
      breaks_json TEXT DEFAULT NULL,
      reason VARCHAR(255) DEFAULT NULL,
      created_by_admin_id VARCHAR(64) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_special_override_date (override_date, mode)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS annual_holidays (
      id VARCHAR(64) PRIMARY KEY,
      month_num TINYINT UNSIGNED NOT NULL,
      day_num TINYINT UNSIGNED NOT NULL,
      name VARCHAR(160) NOT NULL,
      reason VARCHAR(255) DEFAULT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_annual_holiday (month_num, day_num)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS vacation_periods (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      reason VARCHAR(255) DEFAULT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_vacation_dates (start_date, end_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS appointment_notifications (
      id VARCHAR(64) PRIMARY KEY,
      appointment_id VARCHAR(64) NOT NULL,
      recipient_email VARCHAR(150) NOT NULL,
      notification_type VARCHAR(64) NOT NULL,
      status ENUM('sent', 'failed', 'skipped') NOT NULL DEFAULT 'sent',
      error_message TEXT DEFAULT NULL,
      attempts INT NOT NULL DEFAULT 1,
      last_attempt_at DATETIME DEFAULT NULL,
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
    `CREATE TABLE IF NOT EXISTS client_portal_accounts (
      id VARCHAR(64) PRIMARY KEY,
      client_id VARCHAR(64) DEFAULT NULL,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      phone VARCHAR(50) NOT NULL,
      company VARCHAR(150) DEFAULT NULL,
      password_hash VARCHAR(255) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_login DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_client_portal_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_portal_sessions (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL,
      token_hash VARCHAR(128) NOT NULL UNIQUE,
      user_agent VARCHAR(255) DEFAULT NULL,
      ip_address VARCHAR(64) DEFAULT NULL,
      remember_me BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_sessions_account FOREIGN KEY (account_id) REFERENCES client_portal_accounts (id) ON DELETE CASCADE,
      INDEX idx_cp_session_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_projects (
      id VARCHAR(64) PRIMARY KEY,
      account_id VARCHAR(64) NOT NULL,
      code VARCHAR(40) NOT NULL,
      title VARCHAR(200) NOT NULL,
      service_type VARCHAR(120) NOT NULL,
      status ENUM('Discovery', 'In Progress', 'Review', 'Completed', 'On Hold') NOT NULL DEFAULT 'In Progress',
      progress_percent INT NOT NULL DEFAULT 0,
      lead_engineer VARCHAR(150) NOT NULL DEFAULT 'Charles Websites Engineering',
      target_launch_date VARCHAR(32) DEFAULT NULL,
      summary TEXT DEFAULT NULL,
      staging_url VARCHAR(500) DEFAULT NULL,
      live_url VARCHAR(500) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_projects_account FOREIGN KEY (account_id) REFERENCES client_portal_accounts (id) ON DELETE CASCADE,
      INDEX idx_cp_project_account (account_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_milestones (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(64) NOT NULL,
      sequence_order INT NOT NULL DEFAULT 1,
      title VARCHAR(200) NOT NULL,
      description TEXT DEFAULT NULL,
      due_date VARCHAR(32) NOT NULL,
      status ENUM('Completed', 'In Progress', 'Upcoming', 'Blocked') NOT NULL DEFAULT 'Upcoming',
      completed_at VARCHAR(40) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_milestones_project FOREIGN KEY (project_id) REFERENCES client_projects (id) ON DELETE CASCADE,
      INDEX idx_cp_milestones_account (account_id, project_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_deliverables (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(64) NOT NULL,
      title VARCHAR(200) NOT NULL,
      category VARCHAR(100) NOT NULL,
      description TEXT DEFAULT NULL,
      preview_url VARCHAR(500) DEFAULT NULL,
      version VARCHAR(32) NOT NULL DEFAULT 'v1.0',
      status ENUM('Pending Review', 'Approved', 'Changes Requested') NOT NULL DEFAULT 'Pending Review',
      client_feedback TEXT DEFAULT NULL,
      reviewed_at VARCHAR(40) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_deliverables_project FOREIGN KEY (project_id) REFERENCES client_projects (id) ON DELETE CASCADE,
      INDEX idx_cp_deliverables_account (account_id, project_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_invoices (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(64) NOT NULL,
      invoice_number VARCHAR(64) NOT NULL UNIQUE,
      issue_date VARCHAR(32) NOT NULL,
      due_date VARCHAR(32) NOT NULL,
      currency VARCHAR(16) NOT NULL DEFAULT 'KES',
      subtotal_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      tax_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      status ENUM('Paid', 'Due', 'Overdue') NOT NULL DEFAULT 'Due',
      paid_at VARCHAR(40) DEFAULT NULL,
      payment_method VARCHAR(120) DEFAULT NULL,
      line_items_json TEXT NOT NULL,
      notes TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_invoices_project FOREIGN KEY (project_id) REFERENCES client_projects (id) ON DELETE CASCADE,
      INDEX idx_cp_invoices_account (account_id, project_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS client_messages (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(64) NOT NULL,
      sender_type ENUM('client', 'team') NOT NULL,
      sender_name VARCHAR(150) NOT NULL,
      body TEXT NOT NULL,
      read_by_client BOOLEAN NOT NULL DEFAULT FALSE,
      read_by_team BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_cp_messages_project FOREIGN KEY (project_id) REFERENCES client_projects (id) ON DELETE CASCADE,
      INDEX idx_cp_messages_account (account_id, project_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS chat_leads (
      id VARCHAR(64) PRIMARY KEY,
      reference_number VARCHAR(32) NOT NULL UNIQUE,
      customer_name VARCHAR(150) NOT NULL,
      business_name VARCHAR(150) DEFAULT NULL,
      phone VARCHAR(50) NOT NULL,
      email VARCHAR(180) DEFAULT NULL,
      service_required VARCHAR(150) NOT NULL,
      project_description TEXT NOT NULL,
      estimated_budget VARCHAR(120) DEFAULT NULL,
      conversation_summary TEXT DEFAULT NULL,
      source_locale VARCHAR(8) NOT NULL DEFAULT 'en',
      status ENUM('NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED') NOT NULL DEFAULT 'NEW',
      admin_notes TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_chat_leads_status_date (status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) {
    await pool.execute(sql);
  }

  // Safely upgrade existing Hostinger MySQL tables without dropping data
  const columnsToEnsure: Array<[string, string, string]> = [
    ['appointments', 'google_meet_link', 'VARCHAR(500) DEFAULT NULL'],
    ['appointments', 'google_calendar_event_id', 'VARCHAR(255) DEFAULT NULL'],
    ['appointments', 'google_meet_conference_id', 'VARCHAR(128) DEFAULT NULL'],
    ['appointments', 'google_meet_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'google_meet_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'appointment_timezone', "VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi'"],
    ['appointments', 'admin_confirmation_email_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'client_confirmation_email_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'admin_confirmation_email_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'client_confirmation_email_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'admin_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'client_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'admin_reminder_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'client_reminder_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'admin_reminder_sent_at', 'DATETIME DEFAULT NULL'],
    ['appointments', 'client_reminder_sent_at', 'DATETIME DEFAULT NULL'],
    ['appointments', 'reminder_scheduled_at', 'DATETIME DEFAULT NULL'],
    ['appointments', 'appointment_updated_at', 'DATETIME DEFAULT NULL'],
    ['appointments', 'appointment_title', 'VARCHAR(200) DEFAULT NULL'],
    ['appointments', 'appointment_source', "VARCHAR(32) NOT NULL DEFAULT 'client_online'"],
    ['appointments', 'meeting_method', "VARCHAR(32) NOT NULL DEFAULT 'google_meet'"],
    ['appointments', 'created_by_admin_id', 'VARCHAR(64) DEFAULT NULL'],
    ['appointments', 'updated_by_admin_id', 'VARCHAR(64) DEFAULT NULL'],
    ['appointments', 'notification_preference', "VARCHAR(32) NOT NULL DEFAULT 'both'"],
    ['appointments', 'sms_consent', 'BOOLEAN NOT NULL DEFAULT FALSE'],
    ['appointments', 'sms_confirmation_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'sms_confirmation_error', 'TEXT DEFAULT NULL'],
    ['appointments', 'sms_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'"],
    ['appointments', 'sms_reminder_error', 'TEXT DEFAULT NULL'],
    ['appointment_notifications', 'attempts', 'INT NOT NULL DEFAULT 1'],
    ['appointment_notifications', 'last_attempt_at', 'DATETIME DEFAULT NULL'],
  ];

  for (const [table, column, definition] of columnsToEnsure) {
    try {
      const [rows] = await pool.execute(
        `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        [table, column]
      );
      if (!Array.isArray(rows) || rows.length === 0) {
        await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
      }
    } catch (err) {
      console.error(`Schema column check failed for ${table}.${column}:`, err);
    }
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
