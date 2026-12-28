-- OTP limit configuration rows in system_configuration.
-- Values are unapproved defaults; production must override them.

INSERT INTO "system_configuration" ("key", "value", "description", "createdAt", "updatedAt")
VALUES
  ('otp.resendCooldownMs', '{"value": 30000, "description": "Minimum time between OTP resend requests for the same phone. Unapproved default."}', 'Minimum milliseconds between OTP resend requests for the same phone number. Unapproved default.', now(), now()),
  ('otp.maxRequestsPerPhonePerWindowMs', '{"value": 5, "description": "Maximum OTP requests per phone in a sliding window. Unapproved default."}', 'Maximum OTP requests allowed per phone number in a sliding window. Unapproved default.', now(), now()),
  ('otp.requestWindowMs', '{"value": 600000, "description": "Sliding window for counting OTP requests per phone. Unapproved default."}', 'Sliding window in milliseconds for counting OTP requests per phone. Unapproved default.', now(), now()),
  ('otp.maxRequestsPerIpPerWindowMs', '{"value": 10, "description": "Maximum OTP requests per IP in a sliding window. Unapproved default."}', 'Maximum OTP requests allowed per IP address in a sliding window. Unapproved default.', now(), now()),
  ('otp.ipWindowMs', '{"value": 600000, "description": "Sliding window for counting OTP requests per IP. Unapproved default."}', 'Sliding window in milliseconds for counting OTP requests per IP. Unapproved default.', now(), now()),
  ('otp.maxWrongAttemptsPerCode', '{"value": 5, "description": "Maximum wrong verification attempts per OTP code before it is invalidated. Unapproved default."}', 'Maximum wrong verification attempts allowed per OTP code before it is invalidated. Unapproved default.', now(), now())
ON CONFLICT ("key") DO NOTHING;

-- OTP request log for rate limiting per phone and per IP.
CREATE TABLE "otp_request_log" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "ip" TEXT NOT NULL,
  "request_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "otp_request_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "otp_request_log_phone_createdIdx" ON "otp_request_log" ("phone", "created_at");
CREATE INDEX "otp_request_log_ip_createdIdx" ON "otp_request_log" ("ip", "created_at");

-- OTP cooldown per phone for resend cooldown.
CREATE TABLE "otp_cooldown" (
  "phone" TEXT NOT NULL,
  "cooldown_until" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "otp_cooldown_pkey" PRIMARY KEY ("phone")
);

-- OTP failed attempt tracking per verification record.
ALTER TABLE "otp_verifications" ADD COLUMN "wrong_attempt_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "otp_verifications" ADD COLUMN "max_wrong_attempts" INTEGER NOT NULL DEFAULT 5;

CREATE INDEX "otp_verifications_phone_unused_idx" ON "otp_verifications" ("phone") WHERE "used" = false;
