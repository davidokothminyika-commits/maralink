# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: staff-assignment.spec.ts >> Staff assignment and registration >> add staff, assign role, disable/enable, and assign to trip
- Location: tests\e2e\staff-assignment.spec.ts:185:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Staff & boarding assignments' })
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Staff & boarding assignments' }) with timeout 15000ms
  - waiting for getByRole('heading', { name: 'Staff & boarding assignments' })

```

# Test source

```ts
  90  |             { id: 's1', label: '1A' },
  91  |             { id: 's2', label: '1B' },
  92  |           ],
  93  |         },
  94  |       },
  95  |     });
  96  |     const vehicle = await prisma.vehicle.create({
  97  |       data: { companyId: company.id, registrationNumber: 'ST-001', capacity: 2, status: 'ACTIVE' },
  98  |     });
  99  |     const route = await prisma.route.create({
  100 |       data: {
  101 |         companyId: company.id,
  102 |         originLocationId: nairobi.id,
  103 |         destinationLocationId: kisumu.id,
  104 |         status: 'APPROVED',
  105 |       },
  106 |     });
  107 |     await prisma.routeStop.createMany({
  108 |       data: [
  109 |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  110 |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  111 |       ],
  112 |     });
  113 |     const trip = await prisma.trip.create({
  114 |       data: {
  115 |         companyId: company.id,
  116 |         routeId: route.id,
  117 |         vehicleId: vehicle.id,
  118 |         seatLayoutId: layout.id,
  119 |         departureAt: new Date('2027-04-01T08:00:00.000Z'),
  120 |         status: 'PUBLISHED',
  121 |       },
  122 |     });
  123 |     tripId = trip.id;
  124 |     await prisma.tripStop.createMany({
  125 |       data: [
  126 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  127 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  128 |       ],
  129 |     });
  130 | 
  131 |     // Ensure admin (staff management per S4) exists and is assigned to company
  132 |     const admin = await apiLogin(request, ADMIN_PHONE);
  133 |     const adminRole = await prisma.role.findUnique({ where: { name: 'ADMINISTRATOR' } });
  134 |     if (!adminRole) throw new Error('ADMINISTRATOR role missing');
  135 |     await prisma.staffAssignment
  136 |       .upsert({
  137 |         where: {
  138 |           userId_companyId_roleId_officeId: {
  139 |             userId: admin.userId,
  140 |             companyId: company.id,
  141 |             roleId: adminRole.id,
  142 |             officeId: null as never,
  143 |           },
  144 |         },
  145 |         update: { active: true },
  146 |         create: { userId: admin.userId, companyId: company.id, roleId: adminRole.id, active: true },
  147 |       })
  148 |       .catch(async () => {
  149 |         await prisma.staffAssignment.create({
  150 |           data: { userId: admin.userId, companyId: company.id, roleId: adminRole.id, active: true },
  151 |         });
  152 |       });
  153 | 
  154 |     // OPERATIONS user for trip assignment (S4: OPERATIONS owns assignments)
  155 |     const ops = await apiLogin(request, OPS_PHONE);
  156 |     const opRole = await prisma.role.findUnique({ where: { name: 'OPERATIONS' } });
  157 |     if (!opRole) throw new Error('OPERATIONS role missing');
  158 |     await prisma.staffAssignment
  159 |       .upsert({
  160 |         where: {
  161 |           userId_companyId_roleId_officeId: {
  162 |             userId: ops.userId,
  163 |             companyId: company.id,
  164 |             roleId: opRole.id,
  165 |             officeId: null as never,
  166 |           },
  167 |         },
  168 |         update: { active: true },
  169 |         create: { userId: ops.userId, companyId: company.id, roleId: opRole.id, active: true },
  170 |       })
  171 |       .catch(async () => {
  172 |         await prisma.staffAssignment.create({
  173 |           data: { userId: ops.userId, companyId: company.id, roleId: opRole.id, active: true },
  174 |         });
  175 |       });
  176 | 
  177 |     // Ensure staff user account exists (registration prerequisite)
  178 |     await apiLogin(request, STAFF_PHONE);
  179 |   });
  180 | 
  181 |   test.afterAll(async () => {
  182 |     await prisma.$disconnect();
  183 |   });
  184 | 
  185 |   test('add staff, assign role, disable/enable, and assign to trip', async ({ page }) => {
  186 |     test.slow();
  187 |     // S4: ADMINISTRATOR owns staff management.
  188 |     await loginWithPhone(page, ADMIN_PHONE);
  189 |     await page.goto('/staff');
> 190 |     await expect(page.getByRole('heading', { name: 'Staff & boarding assignments' })).toBeVisible();
      |                                                                                       ^ Error: expect(locator).toBeVisible() failed
  191 |     await expect(page.getByText('Company staff')).toBeVisible();
  192 |     await expect(page.getByText('Trip assignments')).toBeVisible();
  193 | 
  194 |     // Add staff (registration/assignment by phone)
  195 |     await page.getByLabel('Staff phone / Simu ya mfanyakazi').fill(STAFF_PHONE);
  196 |     await page.getByLabel('Role').selectOption('BOARDING');
  197 |     await page.getByRole('button', { name: 'Add staff' }).click();
  198 |     await expect(page.getByText('Staff added.')).toBeVisible();
  199 |     await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();
  200 | 
  201 |     // Refresh staff list
  202 |     await page.getByRole('button', { name: 'Refresh' }).first().click();
  203 |     await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();
  204 | 
  205 |     // Disable then enable staff
  206 |     const staffRow = page.locator('li').filter({ hasText: STAFF_PHONE }).first();
  207 |     await expect(staffRow).toBeVisible();
  208 |     await staffRow.getByRole('button', { name: 'Disable' }).click();
  209 |     await expect(page.getByText('Staff disabled.')).toBeVisible();
  210 |     await staffRow.getByRole('button', { name: 'Enable' }).click();
  211 |     await expect(page.getByText('Staff enabled.')).toBeVisible();
  212 | 
  213 |     // S4: OPERATIONS owns trip assignments.
  214 |     await loginWithPhone(page, OPS_PHONE);
  215 |     await page.goto('/staff');
  216 |     await expect(page.getByRole('heading', { name: 'Staff & boarding assignments' })).toBeVisible();
  217 | 
  218 |     // Assign staff to trip
  219 |     await expect(page.getByLabel('Trip').locator(`option[value="${tripId}"]`)).toHaveCount(1);
  220 |     await page.getByLabel('Trip').selectOption(tripId);
  221 |     await expect(
  222 |       page.getByLabel('Boarding staff member').locator('option', { hasText: STAFF_PHONE }),
  223 |     ).toHaveCount(1);
  224 |     await page.getByLabel('Boarding staff member').selectOption({ label: STAFF_PHONE });
  225 |     await page.getByRole('button', { name: 'Assign to trip' }).click();
  226 |     await expect(page.getByText('Assigned to trip.')).toBeVisible();
  227 | 
  228 |     // Disable trip assignment
  229 |     const tripRow = page
  230 |       .locator('section')
  231 |       .filter({ hasText: 'Trip assignments' })
  232 |       .locator('li')
  233 |       .filter({ hasText: STAFF_PHONE })
  234 |       .first();
  235 |     await tripRow.getByRole('button', { name: 'Disable' }).click();
  236 |     await expect(page.getByText('Trip assignment disabled.')).toBeVisible();
  237 | 
  238 |     // No error alerts
  239 |     await expect(page.locator('[role="alert"]')).toHaveCount(0);
  240 |   });
  241 | });
  242 | 
  243 | 
```