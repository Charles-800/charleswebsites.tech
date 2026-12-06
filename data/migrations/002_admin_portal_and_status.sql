-- ==============================================================================
-- MIGRATION 002: SECURE ADMIN PORTAL, AUTHENTICATION, APPROVAL TRACKING & LOGS
-- Safe, non-destructive migration preserving existing records
-- ==============================================================================

-- Ensure admin_users supports full profile, username, email, role, last_login, active flag
CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` VARCHAR(64) PRIMARY KEY,
  `full_name` VARCHAR(150) NOT NULL,
  `username` VARCHAR(100) NOT NULL UNIQUE,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50) NOT NULL DEFAULT 'super_admin',
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `last_login` DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sessions table storing only SHA-256 hashes of session cookies
CREATE TABLE IF NOT EXISTS `admin_sessions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `admin_id` VARCHAR(64) NOT NULL,
  `session_token_hash` VARCHAR(128) NOT NULL UNIQUE,
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `remember_me` BOOLEAN NOT NULL DEFAULT FALSE,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_admin_sessions_admin` FOREIGN KEY (`admin_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE,
  INDEX `idx_session_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Single-use password reset tokens and 6-digit verification codes (both hashed)
CREATE TABLE IF NOT EXISTS `admin_password_resets` (
  `id` VARCHAR(64) PRIMARY KEY,
  `admin_id` VARCHAR(64) NOT NULL,
  `token_hash` VARCHAR(128) NOT NULL UNIQUE,
  `code_hash` VARCHAR(128) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_admin_resets_admin` FOREIGN KEY (`admin_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE,
  INDEX `idx_reset_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Audit activity logs
CREATE TABLE IF NOT EXISTS `admin_activity_logs` (
  `id` VARCHAR(64) PRIMARY KEY,
  `admin_id` VARCHAR(64) NOT NULL,
  `action` VARCHAR(80) NOT NULL,
  `description` TEXT NOT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_admin_logs_admin` FOREIGN KEY (`admin_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE,
  INDEX `idx_log_admin_date` (`admin_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Non-destructive column additions for existing appointments tables (MySQL 8.0.29+ syntax)
ALTER TABLE `appointments`
  ADD COLUMN IF NOT EXISTS `google_event_id` VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `additional_notes` TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `approved_by` VARCHAR(64) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `rejected_by` VARCHAR(64) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `approved_at` DATETIME DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `rejected_at` DATETIME DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `rejection_reason` TEXT DEFAULT NULL;

-- Standardize status ENUM while preserving existing rows
ALTER TABLE `appointments`
  MODIFY COLUMN `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED', 'pending', 'confirmed', 'rejected', 'rescheduled', 'completed', 'cancelled') NOT NULL DEFAULT 'PENDING';

UPDATE `appointments` SET `status` = 'APPROVED' WHERE `status` = 'confirmed';
UPDATE `appointments` SET `status` = UPPER(`status`);

ALTER TABLE `appointments`
  MODIFY COLUMN `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING';

-- Add client notes if missing
ALTER TABLE `clients`
  ADD COLUMN IF NOT EXISTS `notes` TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

-- Ensure new settings keys exist without overwriting custom production values
INSERT IGNORE INTO `appointment_settings` (`setting_key`, `setting_value`) VALUES
('min_advance_hours', '2'),
('max_booking_days', '60'),
('whatsapp_number', '254184648538'),
('admin_notification_email', 'ramoyacharles920@gmail.com'),
('business_email', 'info@charleswebsites.tech');
