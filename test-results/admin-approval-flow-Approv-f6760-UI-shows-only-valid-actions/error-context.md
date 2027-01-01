# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-approval-flow.spec.ts >> Approval flow guards >> approved company/location cannot be rejected; UI shows only valid actions
- Location: tests\e2e\admin-approval-flow.spec.ts:14:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('li').filter({ hasText: 'Approval Flow Co' }).first()
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('li').filter({ hasText: 'Approval Flow Co' }).first() with timeout 15000ms
  - waiting for locator('li').filter({ hasText: 'Approval Flow Co' }).first()

```

```yaml
- banner:
  - link "Maralink":
    - /url: /companies
  - navigation "Admin navigation":
    - link "Companies":
      - /url: /companies
    - link "Documents":
      - /url: /documents
    - link "Locations":
      - /url: /locations
    - link "Routes":
      - /url: /routes
    - link "Fares":
      - /url: /fares
    - link "Users":
      - /url: /admin/users
  - button "SW"
  - button "Logout"
- main:
  - heading "Operator approvals" [level=1]
  - text: Review submitted operators. Pending items appear first.
  - paragraph: "0"
  - paragraph: Pending approvals
  - paragraph: "1"
  - paragraph: Total operators
  - heading "Needs review" [level=2]
  - status: No operators are waiting for review.
  - heading "All operators" [level=2]
  - list:
    - listitem: Maralink APPROVED No actions available
```

# Test source

```ts
  1  | ﻿import { test, expect } from '@playwright/test';
  2  | import { createTestPrisma } from '../../server/tests/test-database';
  3  | import { ADMIN_BASE, clearOtpRateLimits, loginAdminWithTotpSetup } from './admin-helpers';
  4  | 
  5  | const ADMIN_PHONE = '+254700000020';
  6  | const COMPANY = 'Approval Flow Co';
  7  | const LOCATION = 'Flow Test Location';
  8  | 
  9  | test.beforeEach(async () => {
  10 |   await clearOtpRateLimits();
  11 | });
  12 | 
  13 | test.describe('Approval flow guards', () => {
  14 |   test('approved company/location cannot be rejected; UI shows only valid actions', async ({
  15 |     page,
  16 |     request,
  17 |   }) => {
  18 |     const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
  19 |       data: { phone: ADMIN_PHONE },
  20 |     });
  21 |     expect(bootstrap.ok()).toBeTruthy();
  22 | 
  23 |     const prisma = createTestPrisma();
  24 |     try {
  25 |       await prisma.company.deleteMany({ where: { name: COMPANY } });
  26 |       await prisma.location.deleteMany({ where: { name: LOCATION } });
  27 |       await prisma.company.create({
  28 |         data: { name: COMPANY, status: 'SUBMITTED', isMaralink: false },
  29 |       });
  30 |       await prisma.location.create({ data: { name: LOCATION, status: 'PENDING' } });
  31 |     } finally {
  32 |       await prisma.$disconnect();
  33 |     }
  34 | 
  35 |     await loginAdminWithTotpSetup(page, ADMIN_PHONE);
  36 | 
  37 |     await test.step('company: review then approve; reject hidden after approval', async () => {
  38 |       await page.goto(`${ADMIN_BASE}/companies`);
  39 |       const row = page.locator('li').filter({ hasText: COMPANY }).first();
> 40 |       await expect(row).toBeVisible();
     |                         ^ Error: expect(locator).toBeVisible() failed
  41 |       await expect(row.getByRole('button', { name: 'Review' })).toBeVisible();
  42 |       await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  43 |       await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
  44 |       await row.getByRole('button', { name: 'Review' }).click();
  45 |       await expect(row).toContainText('UNDER_REVIEW');
  46 |       await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
  47 |       await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
  48 |       await row.getByRole('button', { name: 'Approve' }).click();
  49 |       await expect(row).toContainText('APPROVED');
  50 |       await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
  51 |       await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  52 |       await expect(row.getByRole('button', { name: 'Review' })).toHaveCount(0);
  53 |       await expect(row.getByText('No actions available')).toBeVisible();
  54 |     });
  55 | 
  56 |     await test.step('location: approve pending then cannot reject approved', async () => {
  57 |       await page.goto(`${ADMIN_BASE}/locations`);
  58 |       const row = page.locator('li').filter({ hasText: LOCATION }).first();
  59 |       await expect(row).toBeVisible();
  60 |       await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
  61 |       await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
  62 |       await row.getByRole('button', { name: 'Approve' }).click();
  63 |       await expect(row).toContainText('APPROVED');
  64 |       await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
  65 |       await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  66 |       await expect(row.getByText('No actions available')).toBeVisible();
  67 |     });
  68 |   });
  69 | });
  70 | 
```