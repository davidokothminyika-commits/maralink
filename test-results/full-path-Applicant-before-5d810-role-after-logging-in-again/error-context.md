# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Applicant before company approval >> stays limited before approval and keeps the role after logging in again
- Location: tests\e2e\full-path.spec.ts:242:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Company created. Complete onboarding and wait for Maralink approval.')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Company created. Complete onboarding and wait for Maralink approval.') with timeout 15000ms
  - waiting for getByText('Company created. Complete onboarding and wait for Maralink approval.')

```

```yaml
- banner:
  - link "Maralink":
    - /url: /search
  - link "Find a bus":
    - /url: /search
  - link "My bookings":
    - /url: /bookings
  - combobox "Language":
    - option "EN" [selected]
    - option "SW"
  - button "Logout"
- main:
  - heading "Operators" [level=1]
  - text: Create and track operator accounts and approvals.
  - heading "Register your bus company" [level=2]
  - text: Operator name
  - textbox "Operator name":
    - /placeholder: Company name
    - text: Pre Approval Co
  - button "Create"
  - alert: Company creation is disabled in single-company mode
- navigation "Primary":
  - link "Home":
    - /url: /
  - link "Search":
    - /url: /search
  - link "Bookings":
    - /url: /bookings
```

# Test source

```ts
  153 |       await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(
  154 |         1,
  155 |       );
  156 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  157 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  158 |       await page.getByRole('button', { name: 'Create route' }).click();
  159 |       await expect(page.getByText('Route created')).toBeVisible();
  160 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' });
  161 |       await expect(item).toBeVisible();
  162 |       await item.getByRole('button', { name: 'Submit' }).click();
  163 |       await expect(page.getByText('Route submit done')).toBeVisible();
  164 |       await expect(item).toContainText('SUBMITTED');
  165 |     });
  166 | 
  167 |     await test.step('9. admin reviews and approves route', async () => {
  168 |       await logout(page);
  169 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  170 |       await page.goto(`${ADMIN_BASE}/routes`);
  171 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
  172 |       await expect(item).toBeVisible();
  173 |       await item.getByRole('button', { name: 'Review' }).click();
  174 |       await expect(page.getByText('Route review done')).toBeVisible();
  175 |       await expect(item).toContainText('UNDER_REVIEW');
  176 |       await item.getByRole('button', { name: 'Approve' }).click();
  177 |       await expect(page.getByText('Route approve done')).toBeVisible();
  178 |       await expect(item).toContainText('APPROVED');
  179 |     });
  180 | 
  181 |     await test.step('10. operator creates and submits fare', async () => {
  182 |       await logout(page);
  183 |       await loginWithPhone(page, OPERATOR_PHONE);
  184 |       await page.goto('/fares');
  185 |       await expect(
  186 |         page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' }),
  187 |       ).toHaveCount(1);
  188 |       await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
  189 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  190 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  191 |       await page.getByLabel('Amount (KES)').fill('1500');
  192 |       await page.getByRole('button', { name: 'Create fare' }).click();
  193 |       await expect(page.getByText('Fare created')).toBeVisible();
  194 |       const item = page.locator('li', { hasText: 'KES 1500' });
  195 |       await expect(item).toBeVisible();
  196 |       await item.getByRole('button', { name: 'Submit' }).click();
  197 |       await expect(page.getByText('Fare submit done')).toBeVisible();
  198 |       await expect(item).toContainText('SUBMITTED');
  199 |     });
  200 | 
  201 |     await test.step('11. admin reviews and approves fare', async () => {
  202 |       await logout(page);
  203 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  204 |       await page.goto(`${ADMIN_BASE}/fares`);
  205 |       const item = page.locator('li', { hasText: 'KES 1500' }).first();
  206 |       await expect(item).toBeVisible();
  207 |       await item.getByRole('button', { name: 'Review' }).click();
  208 |       await expect(page.getByText('Fare review done')).toBeVisible();
  209 |       await expect(item).toContainText('UNDER_REVIEW');
  210 |       await item.getByRole('button', { name: 'Approve' }).click();
  211 |       await expect(page.getByText('Fare approve done')).toBeVisible();
  212 |       await expect(item).toContainText('APPROVED');
  213 |     });
  214 | 
  215 |     await test.step('12. operator creates and publishes trip', async () => {
  216 |       await logout(page);
  217 |       await loginWithPhone(page, OPERATOR_PHONE);
  218 |       await page.goto('/trips');
  219 |       await expect(
  220 |         page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' }),
  221 |       ).toHaveCount(1);
  222 |       await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
  223 |       await page.getByLabel('Vehicle').selectOption({ label: 'KBB 123X' });
  224 |       await page.getByLabel('Seat layout').selectOption({ label: 'Layout' });
  225 |       const tomorrow = new Date();
  226 |       tomorrow.setDate(tomorrow.getDate() + 1);
  227 |       const pad = (n: number) => String(n).padStart(2, '0');
  228 |       const departureLocal = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T08:00`;
  229 |       await page.getByLabel('Departure').fill(departureLocal);
  230 |       await page.getByRole('button', { name: 'Create trip' }).click();
  231 |       await expect(page.getByText('Trip created')).toBeVisible();
  232 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
  233 |       await expect(item).toContainText('DRAFT');
  234 |       await item.getByRole('button', { name: 'Publish' }).click();
  235 |       await expect(page.getByText('Trip published')).toBeVisible();
  236 |       await expect(item).toContainText('PUBLISHED');
  237 |     });
  238 |   });
  239 | });
  240 | 
  241 | test.describe('Applicant before company approval', () => {
  242 |   test('stays limited before approval and keeps the role after logging in again', async ({
  243 |     page,
  244 |   }) => {
  245 |     await test.step('register and apply', async () => {
  246 |       await loginWithPhone(page, APPLICANT_PHONE);
  247 |       await page.goto('/companies');
  248 |       await page.getByPlaceholder('Company name').fill(APPLICANT_COMPANY);
  249 |       await page.getByRole('button', { name: 'Create' }).click();
  250 |       // Deliberate change: clearer success/status message after registration.
  251 |       await expect(
  252 |         page.getByText('Company created. Complete onboarding and wait for Maralink approval.'),
> 253 |       ).toBeVisible();
      |         ^ Error: expect(locator).toBeVisible() failed
  254 |       await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toBeVisible();
  255 |     });
  256 | 
  257 |     await test.step('role survives logout and login (still unapproved)', async () => {
  258 |       await logout(page);
  259 |       await loginWithPhone(page, APPLICANT_PHONE);
  260 |       // Deliberate change: unapproved operator lands on onboarding/status page.
  261 |       await expect(page).toHaveURL(/\/companies$/);
  262 |       await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toContainText('DRAFT');
  263 |     });
  264 | 
  265 |     await test.step('cannot access work management pages before approval (travel still allowed)', async () => {
  266 |       // Deliberate change: unapproved/suspended/rejected company users see only onboarding/status + documents.
  267 |       await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
  268 |       await expect(page.getByRole('link', { name: 'Routes' })).toHaveCount(0);
  269 |       await page.goto('/vehicles');
  270 |       await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  271 |       await page.goto('/routes');
  272 |       await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  273 |       await page.goto('/search');
  274 |       // UI heading is "Find a bus" (search.title); travel must still be accessible.
  275 |       await expect(page.getByRole('heading', { name: 'Find a bus' })).toBeVisible();
  276 |     });
  277 | 
  278 |     await test.step('cannot approve own company (no admin actions in public client; server rejects)', async () => {
  279 |       await page.goto('/companies');
  280 |       const item = page.locator('li', { hasText: APPLICANT_COMPANY });
  281 |       await expect(item.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  282 |       await expect(item.getByRole('button', { name: 'Reject' })).toHaveCount(0);
  283 |       await expect(item.getByRole('button', { name: 'Review' })).toHaveCount(0);
  284 | 
  285 |       // Server-side enforcement still applies even if someone calls the API directly.
  286 |       const prisma = createTestPrisma();
  287 |       try {
  288 |         await prisma.otpRequestLog.deleteMany();
  289 |         await prisma.otpCooldown.deleteMany();
  290 |       } finally {
  291 |         await prisma.$disconnect();
  292 |       }
  293 |       await page.request.post('/api/v1/auth/otp/request', { data: { phone: APPLICANT_PHONE } });
  294 |       let code: string | null = null;
  295 |       await expect
  296 |         .poll(
  297 |           async () => {
  298 |             const res = await page.request.get(
  299 |               `/api/v1/dev/otp/latest?phone=${encodeURIComponent(APPLICANT_PHONE)}`,
  300 |             );
  301 |             const body = await res.json();
  302 |             code = body?.data?.code ?? null;
  303 |             return code;
  304 |           },
  305 |           { timeout: 10000 },
  306 |         )
  307 |         .toBeTruthy();
  308 |       const login = await page.request.post('/api/v1/auth/login', {
  309 |         data: { phone: APPLICANT_PHONE, code },
  310 |       });
  311 |       expect(login.ok()).toBeTruthy();
  312 |       const loginBody = await login.json();
  313 |       const token = loginBody.data.accessToken as string;
  314 |       const companiesBody: unknown = await (
  315 |         await page.request.get('/api/v1/companies', {
  316 |           headers: { Authorization: `Bearer ${token}` },
  317 |         })
  318 |       ).json();
  319 |       const list: unknown =
  320 |         companiesBody && typeof companiesBody === 'object' && 'data' in companiesBody
  321 |           ? (companiesBody as { data: unknown }).data
  322 |           : companiesBody;
  323 |       if (!Array.isArray(list)) throw new Error('Expected companies list');
  324 |       const company = list.find((c): c is { id: string; name: string } => {
  325 |         return (
  326 |           !!c &&
  327 |           typeof c === 'object' &&
  328 |           'id' in c &&
  329 |           'name' in c &&
  330 |           typeof (c as { id: unknown }).id === 'string' &&
  331 |           (c as { name: unknown }).name === APPLICANT_COMPANY
  332 |         );
  333 |       });
  334 |       if (!company) throw new Error('Company not found');
  335 |       const approveRes = await page.request.post(`/api/v1/companies/${company.id}/approve`, {
  336 |         headers: { Authorization: `Bearer ${token}` },
  337 |       });
  338 |       expect(approveRes.status()).toBe(403);
  339 |       await expect(item).toContainText('DRAFT');
  340 |     });
  341 |   });
  342 | });
  343 | 
  344 | test.describe('Admin session and token refresh', () => {
  345 |   test.beforeAll(async ({ request }) => {
  346 |     const res = await request.post('/api/v1/dev/bootstrap-admin', {
  347 |       data: { phone: ADMIN_SESSION_PHONE },
  348 |     });
  349 |     expect(res.ok()).toBeTruthy();
  350 |   });
  351 | 
  352 |   test('admin users page loads with token and survives an expired access token', async ({
  353 |     page,
```