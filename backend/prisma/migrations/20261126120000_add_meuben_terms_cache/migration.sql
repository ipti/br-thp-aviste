CREATE TABLE meuben_terms_cache (
  `key` VARCHAR(100) NOT NULL,
  data JSON NULL,
  checked_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  attempted_at DATETIME(3) NULL,
  retry_at DATETIME(3) NULL,
  error_code VARCHAR(32) NULL,
  lease VARCHAR(36) NULL,
  lease_until DATETIME(3) NULL,
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
