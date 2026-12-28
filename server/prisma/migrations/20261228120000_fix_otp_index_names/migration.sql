-- Conditional index renames so legacy index names (created by the OTP limits
-- migration) are aligned with Prisma's expected names. Safe to run on both
-- fresh and already-migrated databases.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'otp_request_log_ip_createdIdx') THEN
    ALTER INDEX "otp_request_log_ip_createdIdx" RENAME TO "otp_request_log_ip_created_at_idx";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'otp_request_log_phone_createdIdx') THEN
    ALTER INDEX "otp_request_log_phone_createdIdx" RENAME TO "otp_request_log_phone_created_at_idx";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'otp_verifications_providerRef_idx') THEN
    ALTER INDEX "otp_verifications_providerRef_idx" RENAME TO "otp_verifications_provider_ref_idx";
  END IF;
END $$;
