-- ==============================================================================
-- CHARLES WEBSITES — MIGRATION 004: GOOGLE MEET, EMAIL TRACKING & 24H REMINDERS
-- Compatible with MySQL 8.0+ / MariaDB / Hostinger MySQL databases.
-- Safely adds new columns to existing appointments and appointment_notifications
-- tables without dropping or altering existing booking data.
-- ==============================================================================

-- Helper procedure for idempotent ADD COLUMN on MySQL / MariaDB
DROP PROCEDURE IF EXISTS `cw_add_column_if_missing`;
DELIMITER $$
CREATE PROCEDURE `cw_add_column_if_missing`(
  IN p_table VARCHAR(64),
  IN p_column VARCHAR(64),
  IN p_definition TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_column
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END $$
DELIMITER ;

-- Google Meet & Calendar metadata columns
CALL cw_add_column_if_missing('appointments', 'google_meet_link', 'VARCHAR(500) DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'google_calendar_event_id', 'VARCHAR(255) DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'google_meet_conference_id', 'VARCHAR(128) DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'google_meet_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'google_meet_error', 'TEXT DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'appointment_timezone', "VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi'");

-- Confirmation email delivery status columns
CALL cw_add_column_if_missing('appointments', 'admin_confirmation_email_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'client_confirmation_email_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'admin_confirmation_email_error', 'TEXT DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'client_confirmation_email_error', 'TEXT DEFAULT NULL');

-- 24-hour reminder scheduling & delivery tracking columns
CALL cw_add_column_if_missing('appointments', 'admin_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'client_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'admin_reminder_error', 'TEXT DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'client_reminder_error', 'TEXT DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'admin_reminder_sent_at', 'DATETIME DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'client_reminder_sent_at', 'DATETIME DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'reminder_scheduled_at', 'DATETIME DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'appointment_updated_at', 'DATETIME DEFAULT NULL');

-- Retry metadata on appointment_notifications
CALL cw_add_column_if_missing('appointment_notifications', 'attempts', 'INT NOT NULL DEFAULT 1');
CALL cw_add_column_if_missing('appointment_notifications', 'last_attempt_at', 'DATETIME DEFAULT NULL');

-- Clean up helper procedure
DROP PROCEDURE IF EXISTS `cw_add_column_if_missing`;

-- Backfill legacy fields cleanly without overwriting real Meet values
UPDATE `appointments`
SET `google_calendar_event_id` = `google_event_id`
WHERE `google_calendar_event_id` IS NULL AND `google_event_id` IS NOT NULL;

UPDATE `appointments`
SET `google_meet_link` = `meeting_link`,
    `google_meet_status` = 'generated'
WHERE `google_meet_link` IS NULL
  AND `meeting_link` IS NOT NULL
  AND `meeting_link` <> ''
  AND `meeting_link` <> 'https://meet.google.com/new';

UPDATE `appointments`
SET `appointment_timezone` = COALESCE(NULLIF(`timezone`, ''), 'Africa/Nairobi')
WHERE `appointment_timezone` IS NULL OR `appointment_timezone` = '';

UPDATE `appointments`
SET `appointment_updated_at` = `updated_at`
WHERE `appointment_updated_at` IS NULL;

-- Update default admin notification email setting only if still on legacy placeholder
UPDATE `appointment_settings`
SET `setting_value` = 'info@charleswebsites.tech'
WHERE `setting_key` = 'admin_notification_email'
  AND (`setting_value` = '' OR `setting_value` = 'ramoyacharles920@gmail.com');

-- Add index for fast due-reminder cron scans (ignore if already exists)
SET @has_idx := (
  SELECT COUNT(1)
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'appointments'
    AND INDEX_NAME = 'idx_reminder_due'
);
SET @idx_sql := IF(
  @has_idx = 0,
  'CREATE INDEX `idx_reminder_due` ON `appointments` (`status`, `reminder_scheduled_at`)',
  'SELECT 1'
);
PREPARE idx_stmt FROM @idx_sql;
EXECUTE idx_stmt;
DEALLOCATE PREPARE idx_stmt;
