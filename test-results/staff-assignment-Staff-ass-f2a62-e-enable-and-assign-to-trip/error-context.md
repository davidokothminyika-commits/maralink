# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: staff-assignment.spec.ts >> Staff assignment and registration >> add staff, assign role, disable/enable, and assign to trip
- Location: tests\e2e\staff-assignment.spec.ts:147:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Staff added.')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Staff added.') with timeout 15000ms
  - waiting for getByText('Staff added.')

```

```yaml
- banner:
  - link "Maralink":
    - /url: /search
  - link "Find a bus":
    - /url: /search
  - link "My bookings":
    - /url: /bookings
  - button "Travel"
  - button "Work"
  - combobox "Language":
    - option "EN" [selected]
    - option "SW"
  - button "Logout"
- main:
  - heading "Staff & boarding assignments" [level=1]
  - paragraph: Add, assign and disable staff. Boarding staff can scan only assigned trips. Operator admins can scan for their own company.
  - heading "Company staff" [level=2]
  - paragraph: "Company: Your company"
  - text: Staff phone / Simu ya mfanyakazi
  - textbox "Staff phone / Simu ya mfanyakazi" [required]:
    - /placeholder: "712345678"
    - text: "711222334"
  - text: Role
  - combobox "Role":
    - option "Boarding staff" [selected]
    - option "Operator staff"
    - option "Operator admin"
  - button "Add staff"
  - button "Refresh"
  - list:
    - listitem: No staff found.
  - heading "Trip assignments" [level=2]
  - text: Trip
  - combobox "Trip":
    - option "Select a trip"
    - option "Nairobi to Kisumu · Apr 1, 2027, 11:00 AM · ST-001" [selected]
  - text: Boarding staff member
  - combobox "Boarding staff member":
    - option "Select staff member" [selected]
  - button "Assign to trip"
  - button "Refresh"
  - list:
    - listitem: No assignments for this trip.
  - alert: Company not found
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
  59  |     await prisma.company.deleteMany({ where: { name: 'Staff Test Co' } });
  60  | 
  61  |     const locations = await prisma.location.findMany();
  62  |     const loc = (name: string) => locations.find((l) => l.name === name)!;
  63  |     const nairobi = loc('Nairobi');
  64  |     const kisumu = loc('Kisumu');
  65  |     const company = await prisma.company.create({
  66  |       data: { name: 'Staff Test Co', status: 'APPROVED' },
  67  |     });
  68  |     const layout = await prisma.seatLayout.create({
  69  |       data: {
  70  |         companyId: company.id,
  71  |         name: 'ST',
  72  |         capacity: 2,
  73  |         layout: {
  74  |           seats: [
  75  |             { id: 's1', label: '1A' },
  76  |             { id: 's2', label: '1B' },
  77  |           ],
  78  |         },
  79  |       },
  80  |     });
  81  |     const vehicle = await prisma.vehicle.create({
  82  |       data: { companyId: company.id, registrationNumber: 'ST-001', capacity: 2, status: 'ACTIVE' },
  83  |     });
  84  |     const route = await prisma.route.create({
  85  |       data: {
  86  |         companyId: company.id,
  87  |         originLocationId: nairobi.id,
  88  |         destinationLocationId: kisumu.id,
  89  |         status: 'APPROVED',
  90  |       },
  91  |     });
  92  |     await prisma.routeStop.createMany({
  93  |       data: [
  94  |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  95  |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  96  |       ],
  97  |     });
  98  |     const trip = await prisma.trip.create({
  99  |       data: {
  100 |         companyId: company.id,
  101 |         routeId: route.id,
  102 |         vehicleId: vehicle.id,
  103 |         seatLayoutId: layout.id,
  104 |         departureAt: new Date('2027-04-01T08:00:00.000Z'),
  105 |         status: 'PUBLISHED',
  106 |       },
  107 |     });
  108 |     tripId = trip.id;
  109 |     await prisma.tripStop.createMany({
  110 |       data: [
  111 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  112 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  113 |       ],
  114 |     });
  115 | 
  116 |     // Ensure operator admin exists and is assigned to company
  117 |     const admin = await apiLogin(request, ADMIN_PHONE);
  118 |     const opRole = await prisma.role.findUnique({ where: { name: 'OPERATOR_ADMIN' } });
  119 |     if (!opRole) throw new Error('OPERATOR_ADMIN role missing');
  120 |     await prisma.staffAssignment
  121 |       .upsert({
  122 |         where: {
  123 |           userId_companyId_roleId_officeId: {
  124 |             userId: admin.userId,
  125 |             companyId: company.id,
  126 |             roleId: opRole.id,
  127 |             officeId: null as never,
  128 |           },
  129 |         },
  130 |         update: { active: true },
  131 |         create: { userId: admin.userId, companyId: company.id, roleId: opRole.id, active: true },
  132 |       })
  133 |       .catch(async () => {
  134 |         await prisma.staffAssignment.create({
  135 |           data: { userId: admin.userId, companyId: company.id, roleId: opRole.id, active: true },
  136 |         });
  137 |       });
  138 | 
  139 |     // Ensure staff user account exists (registration prerequisite)
  140 |     await apiLogin(request, STAFF_PHONE);
  141 |   });
  142 | 
  143 |   test.afterAll(async () => {
  144 |     await prisma.$disconnect();
  145 |   });
  146 | 
  147 |   test('add staff, assign role, disable/enable, and assign to trip', async ({ page }) => {
  148 |     test.slow();
  149 |     await loginWithPhone(page, ADMIN_PHONE);
  150 |     await page.goto('/staff');
  151 |     await expect(page.getByRole('heading', { name: 'Staff & boarding assignments' })).toBeVisible();
  152 |     await expect(page.getByText('Company staff')).toBeVisible();
  153 |     await expect(page.getByText('Trip assignments')).toBeVisible();
  154 | 
  155 |     // Add staff (registration/assignment by phone)
  156 |     await page.getByLabel('Staff phone / Simu ya mfanyakazi').fill(STAFF_PHONE);
  157 |     await page.getByLabel('Role').selectOption('BOARDING_STAFF');
  158 |     await page.getByRole('button', { name: 'Add staff' }).click();
> 159 |     await expect(page.getByText('Staff added.')).toBeVisible();
      |                                                  ^ Error: expect(locator).toBeVisible() failed
  160 |     await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();
  161 | 
  162 |     // Refresh staff list
  163 |     await page.getByRole('button', { name: 'Refresh' }).first().click();
  164 |     await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();
  165 | 
  166 |     // Disable then enable staff
  167 |     const staffRow = page.locator('li').filter({ hasText: STAFF_PHONE }).first();
  168 |     await expect(staffRow).toBeVisible();
  169 |     await staffRow.getByRole('button', { name: 'Disable' }).click();
  170 |     await expect(page.getByText('Staff disabled.')).toBeVisible();
  171 |     await staffRow.getByRole('button', { name: 'Enable' }).click();
  172 |     await expect(page.getByText('Staff enabled.')).toBeVisible();
  173 | 
  174 |     // Assign staff to trip
  175 |     await expect(page.getByLabel('Trip').locator(`option[value="${tripId}"]`)).toHaveCount(1);
  176 |     await page.getByLabel('Trip').selectOption(tripId);
  177 |     await expect(
  178 |       page.getByLabel('Boarding staff member').locator('option', { hasText: STAFF_PHONE }),
  179 |     ).toHaveCount(1);
  180 |     await page.getByLabel('Boarding staff member').selectOption({ label: STAFF_PHONE });
  181 |     await page.getByRole('button', { name: 'Assign to trip' }).click();
  182 |     await expect(page.getByText('Assigned to trip.')).toBeVisible();
  183 | 
  184 |     // Disable trip assignment
  185 |     const tripRow = page
  186 |       .locator('section')
  187 |       .filter({ hasText: 'Trip assignments' })
  188 |       .locator('li')
  189 |       .filter({ hasText: STAFF_PHONE })
  190 |       .first();
  191 |     await tripRow.getByRole('button', { name: 'Disable' }).click();
  192 |     await expect(page.getByText('Trip assignment disabled.')).toBeVisible();
  193 | 
  194 |     // No error alerts
  195 |     await expect(page.locator('[role="alert"]')).toHaveCount(0);
  196 |   });
  197 | });
  198 | 
```