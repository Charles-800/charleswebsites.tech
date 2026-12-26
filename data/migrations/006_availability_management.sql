-- Migration 006: Appointment Availability Management System
-- Extends the existing Charles Websites appointment system without altering
-- or deleting any existing appointments, bookings, or Google Calendar data.

CREATE TABLE IF NOT EXISTS special_date_overrides (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS annual_holidays (
  id VARCHAR(64) PRIMARY KEY,
  month_num TINYINT UNSIGNED NOT NULL,
  day_num TINYINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  reason VARCHAR(255) DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_annual_holiday (month_num, day_num)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vacation_periods (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason VARCHAR(255) DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vacation_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Note: Structured availability keys (weekly_schedule_json, booking_interval_minutes,
-- online_booking_enabled, online_booking_disabled_message, and
-- previous_availability_snapshot_json) are persisted inside the existing
-- appointment_settings key/value table so existing deployments upgrade cleanly
-- with zero downtime.
