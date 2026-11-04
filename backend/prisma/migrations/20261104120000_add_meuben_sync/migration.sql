ALTER TABLE classroom
 ADD COLUMN meuben_id INTEGER NULL,
 ADD COLUMN meuben_project INTEGER NULL,
 ADD COLUMN meuben_name VARCHAR(200) NULL,
 ADD COLUMN meuben_source_name VARCHAR(200) NULL,
 ADD COLUMN meuben_source_year VARCHAR(10) NULL,
 ADD COLUMN meuben_year INTEGER NULL,
 ADD COLUMN meuben_synced_hash VARCHAR(64) NULL,
 ADD COLUMN meuben_synced_at DATETIME(3) NULL,
 ADD COLUMN meuben_sync_error TEXT NULL,
 ADD COLUMN meuben_lock VARCHAR(36) NULL,
 ADD COLUMN meuben_lock_until DATETIME(3) NULL;
CREATE UNIQUE INDEX classroom_meuben_id_key ON classroom(meuben_id);
ALTER TABLE student_data ADD COLUMN meuben_id INTEGER NULL, ADD COLUMN meuben_thp_id VARCHAR(100) NULL;
