const crypto=require('crypto');
const { deriveTotpEncryptionKey } = require('./src/config/env');
const { decryptSecret } = require('./src/lib/totp.service');
(async () => {
  const keyStr='playwright-e2e-totp-encryption-key-not-for-production';
  const key = deriveTotpEncryptionKey(keyStr);
  const { Secret } = require('otpauth');
  const realSecret = new Secret({size:20}).base32;
  // encrypt like our helper
  const E2E_TOTP_KEY = crypto.createHash('sha256').update(keyStr, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', E2E_TOTP_KEY, iv);
  const ct = Buffer.concat([cipher.update(realSecret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const enc = Buffer.concat([iv, tag, ct]).toString('base64');
  console.log('enc ok', enc.length);
  // decrypt like server
  const dec = decryptSecret(enc, key);
  console.log('match', dec === realSecret);
})().catch(e=>{console.error(e); process.exit(1);});
