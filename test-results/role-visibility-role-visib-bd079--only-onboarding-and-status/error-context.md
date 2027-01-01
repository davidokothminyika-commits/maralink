# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: role-visibility.spec.ts >> role visibility >> unapproved operator sees only onboarding and status
- Location: tests\e2e\role-visibility.spec.ts:208:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Draft Co')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Draft Co') with timeout 15000ms
  - waiting for getByText('Draft Co')

```

```yaml
- banner:
  - link "Maralink":
    - /url: /companies
  - link "Onboarding":
    - /url: /companies
  - link "Documents":
    - /url: /documents
  - link "Dev tools":
    - /url: /dev
  - button "Travel"
  - button "Work"
  - combobox "Language":
    - option "EN" [selected]
    - option "SW"
  - button "Logout"
- main:
  - heading "Operators" [level=1]
  - text: Create and track operator accounts and approvals.
  - list "Operator list":
    - listitem: Maralink APPROVED
- navigation "Primary":
  - link "Home":
    - /url: /companies
  - link "Search":
    - /url: /search
  - link "Bookings":
    - /url: /bookings
```

# Test source

```ts
  112 |           companyId: approvedCo.id,
  113 |           roleId: opAdminRole.id,
  114 |           active: true,
  115 |         },
  116 |         create: {
  117 |           id: 'sa-op-approved',
  118 |           userId: uApproved.id,
  119 |           companyId: approvedCo.id,
  120 |           roleId: opAdminRole.id,
  121 |           active: true,
  122 |         },
  123 |       });
  124 |       await prisma.staffAssignment.upsert({
  125 |         where: { id: 'sa-op-unapproved' },
  126 |         update: {
  127 |           userId: uUnapproved.id,
  128 |           companyId: unapprovedCo.id,
  129 |           roleId: opAdminRole.id,
  130 |           active: true,
  131 |         },
  132 |         create: {
  133 |           id: 'sa-op-unapproved',
  134 |           userId: uUnapproved.id,
  135 |           companyId: unapprovedCo.id,
  136 |           roleId: opAdminRole.id,
  137 |           active: true,
  138 |         },
  139 |       });
  140 |       await prisma.staffAssignment.upsert({
  141 |         where: { id: 'sa-op-staff' },
  142 |         update: {
  143 |           userId: uStaff.id,
  144 |           companyId: approvedCo.id,
  145 |           roleId: opStaffRole.id,
  146 |           active: true,
  147 |         },
  148 |         create: {
  149 |           id: 'sa-op-staff',
  150 |           userId: uStaff.id,
  151 |           companyId: approvedCo.id,
  152 |           roleId: opStaffRole.id,
  153 |           active: true,
  154 |         },
  155 |       });
  156 |       await prisma.staffAssignment.upsert({
  157 |         where: { id: 'sa-boarding' },
  158 |         update: {
  159 |           userId: uBoarding.id,
  160 |           companyId: approvedCo.id,
  161 |           roleId: boardingRole.id,
  162 |           active: true,
  163 |         },
  164 |         create: {
  165 |           id: 'sa-boarding',
  166 |           userId: uBoarding.id,
  167 |           companyId: approvedCo.id,
  168 |           roleId: boardingRole.id,
  169 |           active: true,
  170 |         },
  171 |       });
  172 |     } finally {
  173 |       await prisma.$disconnect();
  174 |     }
  175 |   });
  176 | 
  177 |   test('passenger sees travel home and register-company link, not work pages', async ({ page }) => {
  178 |     await login(page, PASSENGER_PHONE);
  179 |     await expect(page).toHaveURL(/\/search$/);
  180 |     await expect(page.getByRole('link', { name: 'Find a bus' })).toBeVisible();
  181 |     await page.goto('/');
  182 |     await expect(page.getByRole('link', { name: 'Register your bus company' })).toBeVisible();
  183 |     await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
  184 |     await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
  185 |     await expectNotFound(page, '/vehicles');
  186 |     await expectNotFound(page, '/staff');
  187 |     await expectNotFound(page, '/boarding');
  188 |   });
  189 | 
  190 |   test('approved operator admin lands on work home and sees work sections', async ({ page }) => {
  191 |     await login(page, OP_APPROVED_PHONE);
  192 |     await expect(page).toHaveURL(/\/companies$/);
  193 |     await expect(page.getByRole('link', { name: 'Company' })).toBeVisible();
  194 |     await expect(page.getByRole('link', { name: 'Vehicles' })).toBeVisible();
  195 |     await expect(page.getByRole('link', { name: 'Routes' })).toBeVisible();
  196 |     await expect(page.getByRole('link', { name: 'Fares' })).toBeVisible();
  197 |     await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible();
  198 |     await expect(page.getByRole('link', { name: 'Staff' })).toBeVisible();
  199 |     await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toBeVisible();
  200 |     await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
  201 |     await expect(page.getByRole('button', { name: 'Work' })).toBeVisible();
  202 |     // Travel switch works
  203 |     await page.getByRole('button', { name: 'Travel' }).click();
  204 |     await expect(page).toHaveURL(/\/search$/);
  205 |     await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
  206 |   });
  207 | 
  208 |   test('unapproved operator sees only onboarding and status', async ({ page }) => {
  209 |     await login(page, OP_UNAPPROVED_PHONE);
  210 |     await expect(page).toHaveURL(/\/companies$/);
  211 |     await expect(page.getByRole('heading', { name: /Operators|Onboarding/i })).toBeVisible();
> 212 |     await expect(page.getByText('Draft Co')).toBeVisible();
      |                                              ^ Error: expect(locator).toBeVisible() failed
  213 |     const header = page.locator('header');
  214 |     await expect(header.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
  215 |     await expect(header.getByRole('link', { name: 'Routes' })).toHaveCount(0);
  216 |     await expect(header.getByRole('link', { name: 'Fares' })).toHaveCount(0);
  217 |     await expect(header.getByRole('link', { name: 'Trips' })).toHaveCount(0);
  218 |     await expect(header.getByRole('link', { name: 'Staff' })).toHaveCount(0);
  219 |     await expect(header.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
  220 |     await expectNotFound(page, '/vehicles');
  221 |     await expectNotFound(page, '/routes');
  222 |     await expectNotFound(page, '/trips');
  223 |     await expectNotFound(page, '/staff');
  224 |     await expectNotFound(page, '/boarding');
  225 |   });
  226 | 
  227 |   test('operator staff sees read-only company page and travel switch, cannot access scan pages', async ({
  228 |     page,
  229 |   }) => {
  230 |     await login(page, OP_STAFF_PHONE);
  231 |     await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
  232 |     await expect(page.getByRole('button', { name: 'Work' })).toBeVisible();
  233 |     await expect(page.getByRole('link', { name: 'Company' })).toBeVisible();
  234 |     await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
  235 |     await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
  236 |     await expectNotFound(page, '/boarding');
  237 |     await page.getByRole('button', { name: 'Travel' }).click();
  238 |     await expect(page).toHaveURL(/\/search$/);
  239 |   });
  240 | 
  241 |   test('boarding staff sees only boarding and travel', async ({ page }) => {
  242 |     await login(page, BOARDING_STAFF_PHONE);
  243 |     await expect(page).toHaveURL(/\/boarding$/);
  244 |     await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toBeVisible();
  245 |     await expect(page.getByRole('link', { name: 'Company' })).toHaveCount(0);
  246 |     await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
  247 |     await expect(page.getByRole('link', { name: 'Routes' })).toHaveCount(0);
  248 |     await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0);
  249 |     await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
  250 |     await page.getByRole('button', { name: 'Travel' }).click();
  251 |     await expect(page).toHaveURL(/\/search$/);
  252 |     await expectNotFound(page, '/companies');
  253 |     await expectNotFound(page, '/staff');
  254 |   });
  255 | });
  256 | 
```