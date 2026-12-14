CREATE DATABASE IF NOT EXISTS foundly
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE foundly;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('member','staff','admin') NOT NULL DEFAULT 'member',
  core_consent_at TIMESTAMP NOT NULL,
  photo_analysis_consent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS item_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  item_code VARCHAR(32) NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  item_type ENUM('lost','found') NOT NULL,
  category ENUM('Bottles','Electronics','ID cards','Bags','Keys','Personal items','School supplies','Other') NOT NULL,
  title VARCHAR(70) NOT NULL,
  location VARCHAR(120) NOT NULL,
  item_date DATE NOT NULL,
  description VARCHAR(400) NULL,
  status ENUM('open','under_review','possible_match','claimed','returned','closed','rejected') NOT NULL DEFAULT 'under_review',
  image_path VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_report_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_reports_public (item_type, status, item_date),
  INDEX idx_reports_owner (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS claims (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  report_id BIGINT UNSIGNED NOT NULL,
  claimant_id BIGINT UNSIGNED NOT NULL,
  ownership_details VARCHAR(500) NOT NULL,
  status ENUM('pending','under_review','approved','declined','pickup_arranged','completed') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  review_note VARCHAR(500) NULL,
  reviewed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_claim_report FOREIGN KEY (report_id) REFERENCES item_reports(id),
  CONSTRAINT fk_claimant FOREIGN KEY (claimant_id) REFERENCES users(id),
  CONSTRAINT fk_claim_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id),
  UNIQUE KEY uq_claimant_report (report_id, claimant_id),
  INDEX idx_claims_review (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_entity (entity_type, entity_id, created_at)
) ENGINE=InnoDB;
