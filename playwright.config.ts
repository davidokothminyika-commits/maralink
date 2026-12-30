export default {
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  globalTeardown: './tests/e2e/global-teardown.ts',
  timeout: 180000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  webServer: [
    {
      command:
        'node ../node_modules/typescript/bin/tsc -p tsconfig.build.json && node dist/server.js',
      cwd: './server',
      url: 'http://127.0.0.1:4000/api/v1/health',
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        DATABASE_URL:
          process.env.DATABASE_URL ??
          'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public',
        NODE_ENV: 'development',
        PORT: '4000',
        HOST: '127.0.0.1',
        LOG_LEVEL: 'warn',
        NODE_OPTIONS: '--max-old-space-size=4096',
        CORS_ORIGINS:
          'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5174,http://localhost:5174',
        ENABLE_DEV_TOOLS: 'true',
        TOTP_ENCRYPTION_KEY: 'playwright-e2e-totp-encryption-key-not-for-production',
        DARAJA_CONSUMER_KEY: '',
        DARAJA_CONSUMER_SECRET: '',
        DARAJA_SHORTCODE: '',
        DARAJA_PASSKEY: '',
        PAYMENT_CALLBACK_SECRET: 'playwright-callback-secret-0123456789abcdef',
      },
    },
    {
      command: 'node ../node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173',
      cwd: './client',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        VITE_API_BASE_URL: '/api/v1',
      },
    },
    {
      command: 'node ../node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174',
      cwd: './admin-client',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        VITE_API_BASE_URL: '/api/v1',
      },
    },
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
  },
};
