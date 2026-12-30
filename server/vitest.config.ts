import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL = 'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['tests/global-setup.ts'],
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      // The global setup refuses any DATABASE_URL that is not maralink_test.
      DATABASE_URL: process.env.DATABASE_URL ?? TEST_DATABASE_URL,
      // Fixed unguessable callback path secret for the test server.
      PAYMENT_CALLBACK_SECRET: 'test-payment-callback-secret-0123456789abcdef',
    },
  },
});
