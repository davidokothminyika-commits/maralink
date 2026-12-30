# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Applicant before company approval >> stays limited before approval and keeps the role after logging in again
- Location: tests\e2e\full-path.spec.ts:232:3

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.click: Test timeout of 180000ms exceeded.
Call log:
  - waiting for locator('li').filter({ hasText: 'Pre Approval Co' }).getByRole('button', { name: 'Approve' })

```

# Test source

```ts
  171 |       await expect(item).toContainText('APPROVED');
  172 |     });
  173 | 
  174 |     await test.step('10. operator creates and submits fare', async () => {
  175 |       await logout(page);
  176 |       await loginWithPhone(page, OPERATOR_PHONE);
  177 |       await page.goto('/fares');
  178 |       await expect(page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' })).toHaveCount(1);
  179 |       await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
  180 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  181 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  182 |       await page.getByLabel('Amount (KES)').fill('1500');
  183 |       await page.getByRole('button', { name: 'Create fare' }).click();
  184 |       await expect(page.getByText('Fare created')).toBeVisible();
  185 |       const item = page.locator('li', { hasText: 'KES 1500' });
  186 |       await expect(item).toBeVisible();
  187 |       await item.getByRole('button', { name: 'Submit' }).click();
  188 |       await expect(page.getByText('Fare submit done')).toBeVisible();
  189 |       await expect(item).toContainText('SUBMITTED');
  190 |     });
  191 | 
  192 |     await test.step('11. admin reviews and approves fare', async () => {
  193 |       await logout(page);
  194 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  195 |       await page.goto(`${ADMIN_BASE}/fares`);
  196 |       await selectCompany(page, COMPANY_NAME);
  197 |       const item = page.locator('li', { hasText: 'KES 1500' }).first();
  198 |       await expect(item).toBeVisible();
  199 |       await item.getByRole('button', { name: 'Review' }).click();
  200 |       await expect(page.getByText('Fare review done')).toBeVisible();
  201 |       await expect(item).toContainText('UNDER_REVIEW');
  202 |       await item.getByRole('button', { name: 'Approve' }).click();
  203 |       await expect(page.getByText('Fare approve done')).toBeVisible();
  204 |       await expect(item).toContainText('APPROVED');
  205 |     });
  206 | 
  207 |     await test.step('12. operator creates and publishes trip', async () => {
  208 |       await logout(page);
  209 |       await loginWithPhone(page, OPERATOR_PHONE);
  210 |       await page.goto('/trips');
  211 |       await expect(page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' })).toHaveCount(1);
  212 |       await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
  213 |       await page.getByLabel('Vehicle').selectOption({ label: 'KBB 123X' });
  214 |       await page.getByLabel('Seat layout').selectOption({ label: 'Layout' });
  215 |       const tomorrow = new Date();
  216 |       tomorrow.setDate(tomorrow.getDate() + 1);
  217 |       const pad = (n: number) => String(n).padStart(2, '0');
  218 |       const departureLocal = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T08:00`;
  219 |       await page.getByLabel('Departure').fill(departureLocal);
  220 |       await page.getByRole('button', { name: 'Create trip' }).click();
  221 |       await expect(page.getByText('Trip created')).toBeVisible();
  222 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
  223 |       await expect(item).toContainText('DRAFT');
  224 |       await item.getByRole('button', { name: 'Publish' }).click();
  225 |       await expect(page.getByText('Trip published')).toBeVisible();
  226 |       await expect(item).toContainText('PUBLISHED');
  227 |     });
  228 |   });
  229 | });
  230 | 
  231 | test.describe('Applicant before company approval', () => {
  232 |   test('stays limited before approval and keeps the role after logging in again', async ({ page }) => {
  233 |     await test.step('register and apply', async () => {
  234 |       await loginWithPhone(page, APPLICANT_PHONE);
  235 |       await page.goto('/companies');
  236 |       await page.getByPlaceholder('Company name').fill(APPLICANT_COMPANY);
  237 |       await page.getByRole('button', { name: 'Create' }).click();
  238 |       await expect(page.getByText('Company created')).toBeVisible();
  239 |       await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toBeVisible();
  240 |     });
  241 | 
  242 |     await test.step('role survives logout and login', async () => {
  243 |       await logout(page);
  244 |       await loginWithPhone(page, APPLICANT_PHONE);
  245 |       await page.goto('/companies');
  246 |       await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toContainText('DRAFT');
  247 |       await page.goto('/vehicles');
  248 |       await expect(page.getByText(`Company: ${APPLICANT_COMPANY}`)).toBeVisible();
  249 |     });
  250 | 
  251 |     await test.step('cannot add a vehicle before approval', async () => {
  252 |       await page.getByLabel('Reg number').fill('PRE 1');
  253 |       await page.getByRole('button', { name: 'Add vehicle' }).click();
  254 |       await expect(page.getByText('Company must be approved first')).toBeVisible();
  255 |       await expect(page.getByText(/PRE 1 \(cap/)).toHaveCount(0);
  256 |     });
  257 | 
  258 |     await test.step('cannot add a route before approval', async () => {
  259 |       await page.goto('/routes');
  260 |       await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(1);
  261 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  262 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  263 |       await page.getByRole('button', { name: 'Create route' }).click();
  264 |       await expect(page.getByText('Company must be approved')).toBeVisible();
  265 |       await expect(page.locator('li', { hasText: 'Nairobi → Kisumu' })).toHaveCount(0);
  266 |     });
  267 | 
  268 |     await test.step('cannot approve own company', async () => {
  269 |       await page.goto('/companies');
  270 |       const item = page.locator('li', { hasText: APPLICANT_COMPANY });
> 271 |       await item.getByRole('button', { name: 'Approve' }).click();
      |                                                           ^ Error: locator.click: Test timeout of 180000ms exceeded.
  272 |       await expect(page.getByText('You do not have permission to perform this action')).toBeVisible();
  273 |       await expect(item).toContainText('DRAFT');
  274 |     });
  275 |   });
  276 | });
  277 | 
  278 | test.describe('Admin session and token refresh', () => {
  279 |   test.beforeAll(async ({ request }) => {
  280 |     const res = await request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_SESSION_PHONE } });
  281 |     expect(res.ok()).toBeTruthy();
  282 |   });
  283 | 
  284 |   test('admin users page loads with token and survives an expired access token', async ({ page }) => {
  285 |     const { secret } = await loginAdminWithTotpSetup(page, ADMIN_SESSION_PHONE);
  286 | 
  287 |     await test.step('admin users list loads', async () => {
  288 |       await page.goto(`${ADMIN_BASE}/admin/users`);
  289 |       await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
  290 |       await expect(page.locator('li', { hasText: ADMIN_SESSION_PHONE })).toBeVisible();
  291 |       await expect(page.getByText('Session expired')).toHaveCount(0);
  292 |     });
  293 | 
  294 |     await test.step('expired access token is refreshed automatically', async () => {
  295 |       await page.evaluate(() => localStorage.setItem('maralink_token', 'expired-or-invalid-token'));
  296 |       await page.reload();
  297 |       await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
  298 |       await expect(page.locator('li', { hasText: ADMIN_SESSION_PHONE })).toBeVisible();
  299 |       await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
  300 |       // The admin can still log in again with the same authenticator secret.
  301 |       await logout(page);
  302 |       await loginAdminWithTotp(page, ADMIN_SESSION_PHONE, secret);
  303 |     });
  304 |   });
  305 | });
  306 | 
```