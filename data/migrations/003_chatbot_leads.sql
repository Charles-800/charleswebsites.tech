-- ==============================================================================
-- MIGRATION 003: CHATBOT LEADS TABLE
-- Run this on existing Hostinger MySQL databases to add chatbot lead capture.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `chat_leads` (
  `id` VARCHAR(64) PRIMARY KEY,
  `reference_number` VARCHAR(32) NOT NULL UNIQUE,
  `customer_name` VARCHAR(150) NOT NULL,
  `business_name` VARCHAR(150) DEFAULT NULL,
  `phone` VARCHAR(50) NOT NULL,
  `email` VARCHAR(180) DEFAULT NULL,
  `service_required` VARCHAR(150) NOT NULL,
  `project_description` TEXT NOT NULL,
  `estimated_budget` VARCHAR(120) DEFAULT NULL,
  `conversation_summary` TEXT DEFAULT NULL,
  `source_locale` VARCHAR(8) NOT NULL DEFAULT 'en',
  `status` ENUM('NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED') NOT NULL DEFAULT 'NEW',
  `admin_notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_chat_leads_status_date` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
