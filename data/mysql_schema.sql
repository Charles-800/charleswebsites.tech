-- ==============================================================================
-- CHARLES WEBSITES — MYSQL DATABASE SCHEMA & TABLES
-- Compatible with MySQL 8.0+ / MariaDB / Hostinger MySQL databases
-- ==============================================================================

CREATE DATABASE IF NOT EXISTS `charleswebsites` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `charleswebsites`;

-- 1. Admin Users Table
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

-- 2. Admin Sessions Table (stores SHA-256 hash of cookie token only)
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

-- 3. Admin Password Resets Table (single-use hashed reset tokens & codes)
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

-- 4. Admin Activity Logs Table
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

-- 5. Clients Table
CREATE TABLE IF NOT EXISTS `clients` (
  `id` VARCHAR(64) PRIMARY KEY,
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `phone` VARCHAR(50) NOT NULL,
  `company` VARCHAR(150) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Services Table
CREATE TABLE IF NOT EXISTS `services` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name_en` VARCHAR(200) NOT NULL,
  `name_sw` VARCHAR(200) NOT NULL,
  `description_en` TEXT NOT NULL,
  `description_sw` TEXT NOT NULL,
  `duration_minutes` INT NOT NULL DEFAULT 30,
  `default_meeting_type` ENUM('online', 'physical', 'both') DEFAULT 'both',
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Appointments Table
CREATE TABLE IF NOT EXISTS `appointments` (
  `id` VARCHAR(64) PRIMARY KEY,
  `reference_number` VARCHAR(32) NOT NULL UNIQUE,
  `client_id` VARCHAR(64) NOT NULL,
  `service_id` VARCHAR(64) NOT NULL,
  `appointment_date` DATE NOT NULL,
  `start_time` VARCHAR(10) NOT NULL,
  `end_time` VARCHAR(10) NOT NULL,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
  `meeting_type` ENUM('online', 'physical') NOT NULL DEFAULT 'online',
  `meeting_link` VARCHAR(500) DEFAULT NULL,
  `meeting_location` VARCHAR(255) DEFAULT NULL,
  `google_event_id` VARCHAR(255) DEFAULT NULL,
  `google_meet_link` VARCHAR(500) DEFAULT NULL,
  `google_calendar_event_id` VARCHAR(255) DEFAULT NULL,
  `google_meet_conference_id` VARCHAR(128) DEFAULT NULL,
  `google_meet_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `google_meet_error` TEXT DEFAULT NULL,
  `appointment_timezone` VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
  `admin_confirmation_email_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `client_confirmation_email_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `admin_confirmation_email_error` TEXT DEFAULT NULL,
  `client_confirmation_email_error` TEXT DEFAULT NULL,
  `admin_reminder_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `client_reminder_status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `admin_reminder_error` TEXT DEFAULT NULL,
  `client_reminder_error` TEXT DEFAULT NULL,
  `admin_reminder_sent_at` DATETIME DEFAULT NULL,
  `client_reminder_sent_at` DATETIME DEFAULT NULL,
  `reminder_scheduled_at` DATETIME DEFAULT NULL,
  `appointment_updated_at` DATETIME DEFAULT NULL,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `budget_range` VARCHAR(100) DEFAULT NULL,
  `project_description` TEXT DEFAULT NULL,
  `additional_notes` TEXT DEFAULT NULL,
  `admin_notes` TEXT DEFAULT NULL,
  `approved_by` VARCHAR(64) DEFAULT NULL,
  `rejected_by` VARCHAR(64) DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `rejected_at` DATETIME DEFAULT NULL,
  `rejection_reason` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_appointments_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_appointments_service` FOREIGN KEY (`service_id`) REFERENCES `services` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_appointments_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `admin_users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_appointments_rejected_by` FOREIGN KEY (`rejected_by`) REFERENCES `admin_users` (`id`) ON DELETE SET NULL,
  INDEX `idx_date_status` (`appointment_date`, `status`),
  INDEX `idx_reminder_due` (`status`, `reminder_scheduled_at`),
  INDEX `idx_client_ref` (`reference_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Availability Schedule Table
CREATE TABLE IF NOT EXISTS `availability` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `day_of_week` TINYINT NOT NULL UNIQUE, -- 0=Sun..6=Sat
  `is_working` BOOLEAN NOT NULL DEFAULT TRUE,
  `start_time` VARCHAR(10) NOT NULL DEFAULT '09:00',
  `end_time` VARCHAR(10) NOT NULL DEFAULT '17:00',
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Appointment Settings Table
CREATE TABLE IF NOT EXISTS `appointment_settings` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `setting_key` VARCHAR(100) NOT NULL UNIQUE,
  `setting_value` TEXT NOT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Blocked Dates Table
CREATE TABLE IF NOT EXISTS `blocked_dates` (
  `id` VARCHAR(64) PRIMARY KEY,
  `blocked_date` DATE NOT NULL UNIQUE,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Blocked Time Slots Table
CREATE TABLE IF NOT EXISTS `blocked_time_slots` (
  `id` VARCHAR(64) PRIMARY KEY,
  `slot_date` DATE NOT NULL,
  `start_time` VARCHAR(10) NOT NULL,
  `end_time` VARCHAR(10) NOT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_blocked_slot` (`slot_date`, `start_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Appointment Notifications Log Table
CREATE TABLE IF NOT EXISTS `appointment_notifications` (
  `id` VARCHAR(64) PRIMARY KEY,
  `appointment_id` VARCHAR(64) NOT NULL,
  `recipient_email` VARCHAR(150) NOT NULL,
  `notification_type` VARCHAR(64) NOT NULL,
  `status` ENUM('sent', 'failed', 'skipped') NOT NULL DEFAULT 'sent',
  `error_message` TEXT DEFAULT NULL,
  `attempts` INT NOT NULL DEFAULT 1,
  `last_attempt_at` DATETIME DEFAULT NULL,
  `sent_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_notifications_appointment` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE CASCADE,
  UNIQUE KEY `uniq_reminder_once` (`appointment_id`, `notification_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Calendar Integrations Table (Google Calendar OAuth)
CREATE TABLE IF NOT EXISTS `calendar_integrations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `provider` VARCHAR(50) NOT NULL DEFAULT 'google' UNIQUE,
  `access_token` TEXT NOT NULL,
  `refresh_token` TEXT NOT NULL,
  `token_expiry` DATETIME NOT NULL,
  `calendar_email` VARCHAR(150) DEFAULT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. Chatbot Leads Table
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

-- Seed Default Services (idempotent)
INSERT IGNORE INTO `services` (`id`, `name_en`, `name_sw`, `description_en`, `description_sw`, `duration_minutes`, `default_meeting_type`) VALUES
('website-dev', 'Website Design and Development', 'Ubunifu na Ujenzi wa Tovuti', 'Custom responsive business websites, landing pages, and web apps built for speed and conversion.', 'Tovuti za biashara zilizobinafsishwa, kurasa za kutua, na programu za mtandao zenye kasi.', 30, 'both'),
('graphic-design', 'Graphic Design', 'Ubunifu wa Picha na Chapa', 'Professional brand identity, logos, marketing posters, and social media graphics.', 'Utambulisho wa chapa ya kitaalamu, nembo, mabango ya masoko, na picha za mitandao ya kijamii.', 30, 'online'),
('ai-automation', 'AI Automation and AI Integration', 'Uhandisi wa AI na Uotomatishaji', 'Grounded AI website assistants, 24/7 lead triage, and operational workflow automation.', 'Wasaidizi wa AI wa tovuti, uchambuzi wa wateja 24/7, na uotomatishaji wa mifumo ya biashara.', 45, 'online'),
('custom-software', 'Custom Software Development', 'Utengenezaji wa Software Maalum', 'Bespoke business software, CRM/ERP platforms, and scalable REST APIs.', 'Software maalum za biashara, mifumo ya CRM/ERP, na REST APIs zenye uwezo wa kukua.', 45, 'both'),
('mobile-apps', 'Mobile Application Development', 'Utengenezaji wa Apps za Simu', 'High-performance Android and iOS mobile applications tailored to your users.', 'Programu za simu za Android na iOS zenye kasi kubwa zilizoundwa kwa ajili ya watumiaji wako.', 45, 'online'),
('digital-marketing', 'Digital Marketing', 'Masoko ya Kidijitali', 'Targeted digital growth campaigns, technical SEO, and conversion optimization.', 'Kampeni za ukuaji wa kidijitali, SEO ya kiufundi, na uboreshaji wa mauzo.', 30, 'online'),
('ecommerce', 'E-commerce Development', 'Ujenzi wa Maduka ya Mtandaoni', 'Online shopping platforms with product catalogs, shopping carts, and M-Pesa / Paystack checkout.', 'Mifumo ya maduka ya mtandaoni yenye katalogi za bidhaa, mikokoteni, na malipo ya M-Pesa.', 45, 'both'),
('general-consultation', 'General Business Consultation', 'Ushauri wa Jumla wa Biashara', 'Strategic digital advisory session to map out your technology roadmap and growth strategy.', 'Kikao cha ushauri wa kimkakati wa kidijitali ili kupanga mwongozo wako wa teknolojia na ukuaji.', 30, 'both');

-- Seed Default Availability (Mon-Fri 09:00-17:00)
INSERT IGNORE INTO `availability` (`day_of_week`, `is_working`, `start_time`, `end_time`) VALUES
(0, FALSE, '09:00', '17:00'),
(1, TRUE, '09:00', '17:00'),
(2, TRUE, '09:00', '17:00'),
(3, TRUE, '09:00', '17:00'),
(4, TRUE, '09:00', '17:00'),
(5, TRUE, '09:00', '17:00'),
(6, FALSE, '09:00', '17:00');

-- Seed Default Settings
INSERT IGNORE INTO `appointment_settings` (`setting_key`, `setting_value`) VALUES
('working_days', '1,2,3,4,5'),
('start_hour', '09:00'),
('end_hour', '17:00'),
('slot_duration', '30'),
('buffer_minutes', '15'),
('min_advance_hours', '2'),
('max_booking_days', '60'),
('physical_location', 'Charles Websites Studio, Nairobi, Kenya'),
('whatsapp_number', '254184648538'),
('admin_notification_email', 'info@charleswebsites.tech'),
('business_email', 'info@charleswebsites.tech');
