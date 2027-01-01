# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> Admin app approvals >> admin approves company, document, route, fare and location screens
- Location: tests\e2e\admin.spec.ts:25:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('li').filter({ hasText: 'Admin Browser Approvals Co' })
Expected substring: "SUBMITTED"
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" locator('li').filter({ hasText: 'Admin Browser Approvals Co' }) with timeout 15000ms
  - waiting for locator('li').filter({ hasText: 'Admin Browser Approvals Co' })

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
  28  |   }) => {
  29  |     const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
  30  |       data: { phone: APPROVAL_ADMIN_PHONE },
  31  |     });
  32  |     expect(bootstrap.ok()).toBeTruthy();
  33  | 
  34  |     const prisma = createTestPrisma();
  35  |     try {
  36  |       const nairobi = await prisma.location.findFirstOrThrow({ where: { name: 'Nairobi' } });
  37  |       const kisumu = await prisma.location.findFirstOrThrow({ where: { name: 'Kisumu' } });
  38  |       const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
  39  |       const operator = await prisma.user.upsert({
  40  |         where: { phone: OPERATOR_PHONE },
  41  |         update: { status: 'ACTIVE' },
  42  |         create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
  43  |       });
  44  |       const company = await prisma.company.create({
  45  |         data: {
  46  |           name: APPROVAL_COMPANY,
  47  |           status: 'SUBMITTED',
  48  |           isMaralink: false,
  49  |           createdByUserId: operator.id,
  50  |           submittedByUserId: operator.id,
  51  |           submittedAt: new Date(),
  52  |           staffAssignments: { create: { userId: operator.id, roleId: opRole.id, active: true } },
  53  |         },
  54  |       });
  55  |       await prisma.companyDocument.create({
  56  |         data: {
  57  |           companyId: company.id,
  58  |           type: 'registration_certificate',
  59  |           reference: 'ADMIN-REF-1',
  60  |           status: 'PENDING',
  61  |           uploadedByUserId: operator.id,
  62  |         },
  63  |       });
  64  |       const route = await prisma.route.create({
  65  |         data: {
  66  |           companyId: company.id,
  67  |           originLocationId: nairobi.id,
  68  |           destinationLocationId: kisumu.id,
  69  |           name: 'Admin Approval Route',
  70  |           status: 'SUBMITTED',
  71  |           createdByUserId: operator.id,
  72  |           submittedByUserId: operator.id,
  73  |           submittedAt: new Date(),
  74  |         },
  75  |       });
  76  |       await prisma.routeStop.createMany({
  77  |         data: [
  78  |           { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  79  |           { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  80  |         ],
  81  |       });
  82  |       await prisma.fare.create({
  83  |         data: {
  84  |           companyId: company.id,
  85  |           routeId: route.id,
  86  |           originLocationId: nairobi.id,
  87  |           destinationLocationId: kisumu.id,
  88  |           amount: 1200,
  89  |           currency: 'KES',
  90  |           status: 'SUBMITTED',
  91  |           createdByUserId: operator.id,
  92  |           submittedByUserId: operator.id,
  93  |           submittedAt: new Date(),
  94  |         },
  95  |       });
  96  |       await prisma.location.create({
  97  |         data: {
  98  |           name: APPROVAL_LOCATION,
  99  |           status: 'PENDING',
  100 |           requestedByCompanyId: company.id,
  101 |           requestedByUserId: operator.id,
  102 |         },
  103 |       });
  104 |     } finally {
  105 |       await prisma.$disconnect();
  106 |     }
  107 | 
  108 |     await loginAdminWithTotpSetup(page, APPROVAL_ADMIN_PHONE);
  109 | 
  110 |     await test.step('admin has no create forms for companies, routes or fares', async () => {
  111 |       await page.goto(`${ADMIN_BASE}/companies`);
  112 |       await expect(page.getByRole('heading', { name: 'Operator approvals' })).toBeVisible();
  113 |       await expect(page.getByPlaceholder('Company name')).toHaveCount(0);
  114 |       await expect(page.getByRole('button', { name: 'Create company' })).toHaveCount(0);
  115 |       await page.goto(`${ADMIN_BASE}/routes`);
  116 |       await expect(page.getByRole('heading', { name: 'Routes' })).toBeVisible();
  117 |       await expect(page.getByRole('button', { name: 'Create route' })).toHaveCount(0);
  118 |       await expect(page.getByText('Routes are created by operators.')).toBeVisible();
  119 |       await page.goto(`${ADMIN_BASE}/fares`);
  120 |       await expect(page.getByRole('heading', { name: 'Fares' })).toBeVisible();
  121 |       await expect(page.getByRole('button', { name: 'Create fare' })).toHaveCount(0);
  122 |       await expect(page.getByText('Fares are created by operators.')).toBeVisible();
  123 |     });
  124 | 
  125 |     await test.step('approve company', async () => {
  126 |       await page.goto(`${ADMIN_BASE}/companies`);
  127 |       const item = page.locator('li', { hasText: APPROVAL_COMPANY });
> 128 |       await expect(item).toContainText('SUBMITTED');
      |                          ^ Error: expect(locator).toContainText(expected) failed
  129 |       await item.getByRole('button', { name: 'Review' }).click();
  130 |       await expect(page.getByText('Company review done')).toBeVisible();
  131 |       await expect(item).toContainText('UNDER_REVIEW');
  132 |       await item.getByRole('button', { name: 'Approve' }).click();
  133 |       await expect(page.getByText('Company approve done')).toBeVisible();
  134 |       await expect(item).toContainText('APPROVED');
  135 |     });
  136 | 
  137 |     await test.step('verify document', async () => {
  138 |       await page.goto(`${ADMIN_BASE}/documents`);
  139 |       const item = page.locator('li', { hasText: 'registration_certificate' }).first();
  140 |       await expect(item).toContainText('ADMIN-REF-1');
  141 |       await expect(item).toContainText(APPROVAL_COMPANY);
  142 |       await item.getByRole('button', { name: 'Review' }).click();
  143 |       await expect(page.getByText('Document review done')).toBeVisible();
  144 |       await expect(item).toContainText('UNDER_REVIEW');
  145 |       await item.getByRole('button', { name: 'Verify' }).click();
  146 |       await expect(page.getByText('Document verify done')).toBeVisible();
  147 |       await expect(item).toContainText('VERIFIED');
  148 |     });
  149 | 
  150 |     await test.step('approve route', async () => {
  151 |       await page.goto(`${ADMIN_BASE}/routes`);
  152 |       const item = page.locator('li', { hasText: 'Admin Approval Route' }).first();
  153 |       await expect(item).toContainText('SUBMITTED');
  154 |       await expect(item).toContainText(APPROVAL_COMPANY);
  155 |       await item.getByRole('button', { name: 'Review' }).click();
  156 |       await expect(page.getByText('Route review done')).toBeVisible();
  157 |       await expect(item).toContainText('UNDER_REVIEW');
  158 |       await item.getByRole('button', { name: 'Approve' }).click();
  159 |       await expect(page.getByText('Route approve done')).toBeVisible();
  160 |       await expect(item).toContainText('APPROVED');
  161 |     });
  162 | 
  163 |     await test.step('approve fare', async () => {
  164 |       await page.goto(`${ADMIN_BASE}/fares`);
  165 |       const item = page.locator('li', { hasText: 'KES 1200' }).first();
  166 |       await expect(item).toContainText('SUBMITTED');
  167 |       await expect(item).toContainText(APPROVAL_COMPANY);
  168 |       await item.getByRole('button', { name: 'Review' }).click();
  169 |       await expect(page.getByText('Fare review done')).toBeVisible();
  170 |       await expect(item).toContainText('UNDER_REVIEW');
  171 |       await item.getByRole('button', { name: 'Approve' }).click();
  172 |       await expect(page.getByText('Fare approve done')).toBeVisible();
  173 |       await expect(item).toContainText('APPROVED');
  174 |     });
  175 | 
  176 |     await test.step('approve location', async () => {
  177 |       await page.goto(`${ADMIN_BASE}/locations`);
  178 |       const item = page.locator('li', { hasText: APPROVAL_LOCATION });
  179 |       await expect(item).toContainText('PENDING');
  180 |       await item.getByRole('button', { name: 'Approve' }).click();
  181 |       await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  182 |       await expect(item).toContainText('APPROVED');
  183 |     });
  184 |   });
  185 | });
  186 | 
  187 | test.describe('Admin authenticator recovery codes', () => {
  188 |   test('a recovery code logs in once and cannot be reused', async ({ page, request }) => {
  189 |     const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
  190 |       data: { phone: RECOVERY_ADMIN_PHONE },
  191 |     });
  192 |     expect(bootstrap.ok()).toBeTruthy();
  193 | 
  194 |     const { recoveryCodes } = await loginAdminWithTotpSetup(page, RECOVERY_ADMIN_PHONE);
  195 |     expect(recoveryCodes).toHaveLength(10);
  196 | 
  197 |     await logout(page);
  198 | 
  199 |     await test.step('log in with a recovery code', async () => {
  200 |       await loginAdminWithRecoveryCode(page, RECOVERY_ADMIN_PHONE, recoveryCodes[0]!);
  201 |       await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
  202 |       await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
  203 |     });
  204 | 
  205 |     await logout(page);
  206 | 
  207 |     await test.step('the used recovery code is rejected', async () => {
  208 |       await loginAdminWithRecoveryCode(page, RECOVERY_ADMIN_PHONE, recoveryCodes[0]!);
  209 |       await expect(page.getByText('Invalid TOTP code')).toBeVisible();
  210 |       await expect(page).toHaveURL(`${ADMIN_BASE}/login`);
  211 |     });
  212 |   });
  213 | });
  214 | 
  215 | test.describe('Admin authenticator lockout', () => {
  216 |   test('five failed TOTP attempts lock further TOTP login', async ({ page, request }) => {
  217 |     const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
  218 |       data: { phone: LOCKOUT_ADMIN_PHONE },
  219 |     });
  220 |     expect(bootstrap.ok()).toBeTruthy();
  221 | 
  222 |     const { secret } = await loginAdminWithTotpSetup(page, LOCKOUT_ADMIN_PHONE);
  223 |     await logout(page);
  224 | 
  225 |     const correct = generateTotp(secret);
  226 |     const wrong = correct === '000000' ? '111111' : '000000';
  227 | 
  228 |     for (let attempt = 1; attempt <= 5; attempt += 1) {
```