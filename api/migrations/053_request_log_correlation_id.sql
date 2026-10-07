-- Correlation ID voor request tracing
ALTER TABLE request_log
  ADD COLUMN correlation_id CHAR(36) NULL AFTER duration_ms,
  ADD INDEX idx_request_log_correlation_id (correlation_id);