-- ==============================================================================
-- CHARLES WEBSITES — MIGRATION 005: MANUAL APPOINTMENTS, SOURCE & SMS TRACKING
-- Compatible with MySQL 8.0+ / MariaDB / Hostinger MySQL databases.
-- Safely extends the existing appointments table without dropping data.
-- ==============================================================================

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

-- Manual appointment metadata & source tracking
CALL cw_add_column_if_missing('appointments', 'appointment_title', 'VARCHAR(200) DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'appointment_source', "VARCHAR(32) NOT NULL DEFAULT 'client_online'");
CALL cw_add_column_if_missing('appointments', 'meeting_method', "VARCHAR(32) NOT NULL DEFAULT 'google_meet'");
CALL cw_add_column_if_missing('appointments', 'created_by_admin_id', 'VARCHAR(64) DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'updated_by_admin_id', 'VARCHAR(64) DEFAULT NULL');

-- Notification preferences, consent & SMS delivery tracking
CALL cw_add_column_if_missing('appointments', 'notification_preference', "VARCHAR(32) NOT NULL DEFAULT 'both'");
CALL cw_add_column_if_missing('appointments', 'sms_consent', 'BOOLEAN NOT NULL DEFAULT FALSE');
CALL cw_add_column_if_missing('appointments', 'sms_confirmation_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'sms_confirmation_error', 'TEXT DEFAULT NULL');
CALL cw_add_column_if_missing('appointments', 'sms_reminder_status', "VARCHAR(32) NOT NULL DEFAULT 'pending'");
CALL cw_add_column_if_missing('appointments', 'sms_reminder_error', 'TEXT DEFAULT NULL');

DROP PROCEDURE IF EXISTS `cw_add_column_if_missing`;

-- Backfill existing records cleanly
UPDATE `appointments`
SET `meeting_method` = IF(`meeting_type` = 'physical', 'physical', 'google_meet')
WHERE `meeting_method` IS NULL OR `meeting_method` = '';

UPDATE `appointments`
SET `appointment_source` = 'client_online'
WHERE `appointment_source` IS NULL OR `appointment_source` = '';

-- Add index for source & date filtering (idempotent)
SET @has_src_idx := (
  SELECT COUNT(1)
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'appointments'
    AND INDEX_NAME = 'idx_appointments_source_date'
);
SET @src_idx_sql := IF(
  @has_src_idx = 0,
  'CREATE INDEX `idx_appointments_source_date` ON `appointments` (`appointment_source`, `appointment_date`)',
  'SELECT 1'
);
PREPARE src_idx_stmt FROM @src_idx_sql;
EXECUTE src_idx_stmt;
DEALLOCATE PREPARE src_idx_stmt;
