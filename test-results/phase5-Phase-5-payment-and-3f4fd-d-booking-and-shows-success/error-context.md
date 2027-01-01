# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase5.spec.ts >> Phase 5 payment and ticket >> pays for a held booking and shows success
- Location: tests\e2e\phase5.spec.ts:150:3

# Error details

```
TypeError: Cannot read properties of undefined (reading 'booking')
```

# Test source

```ts
  43  |   await expect(page).not.toHaveURL(/\/login\$/);
  44  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  45  | }
  46  | 
  47  | test.describe('Phase 5 payment and ticket', () => {
  48  |   let prisma: ReturnType<typeof createTestPrisma>;
  49  |   let tripId: string;
  50  |   let bookingId: string;
  51  |   let token: string;
  52  | 
  53  |   test.beforeAll(async ({ request }) => {
  54  |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  55  |     prisma = createTestPrisma();
  56  |     await prisma.company.deleteMany({ where: { name: 'Phase5 E2E Co' } });
  57  |     const locations = await prisma.location.findMany();
  58  |     const loc = (name: string) => locations.find((l) => l.name === name)!;
  59  |     const nairobi = loc('Nairobi');
  60  |     const kisumu = loc('Kisumu');
  61  | 
  62  |     const company = await prisma.company.create({
  63  |       data: { name: 'Phase5 E2E Co', status: 'APPROVED' },
  64  |     });
  65  |     const layout = await prisma.seatLayout.create({
  66  |       data: {
  67  |         companyId: company.id,
  68  |         name: 'P5 E2E',
  69  |         capacity: 2,
  70  |         layout: {
  71  |           seats: [
  72  |             { id: 's1', label: '1A' },
  73  |             { id: 's2', label: '1B' },
  74  |           ],
  75  |         },
  76  |       },
  77  |     });
  78  |     const vehicle = await prisma.vehicle.create({
  79  |       data: { companyId: company.id, registrationNumber: 'P5E-001', capacity: 2, status: 'ACTIVE' },
  80  |     });
  81  |     const route = await prisma.route.create({
  82  |       data: {
  83  |         companyId: company.id,
  84  |         originLocationId: nairobi.id,
  85  |         destinationLocationId: kisumu.id,
  86  |         status: 'APPROVED',
  87  |         segmentSalesEnabled: true,
  88  |       },
  89  |     });
  90  |     await prisma.routeStop.createMany({
  91  |       data: [
  92  |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  93  |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  94  |       ],
  95  |     });
  96  |     await prisma.fare.create({
  97  |       data: {
  98  |         companyId: company.id,
  99  |         routeId: route.id,
  100 |         originLocationId: nairobi.id,
  101 |         destinationLocationId: kisumu.id,
  102 |         amount: 1500,
  103 |         currency: 'KES',
  104 |         status: 'APPROVED',
  105 |       },
  106 |     });
  107 |     const trip = await prisma.trip.create({
  108 |       data: {
  109 |         companyId: company.id,
  110 |         routeId: route.id,
  111 |         vehicleId: vehicle.id,
  112 |         seatLayoutId: layout.id,
  113 |         departureAt: new Date('2027-02-01T08:00:00.000Z'),
  114 |         status: 'PUBLISHED',
  115 |       },
  116 |     });
  117 |     tripId = trip.id;
  118 |     await prisma.tripStop.createMany({
  119 |       data: [
  120 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  121 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  122 |       ],
  123 |     });
  124 | 
  125 |     const auth = await apiLogin(request, PHONE);
  126 |     token = auth.token;
  127 |     const bookingRes = await request.post('/api/v1/bookings', {
  128 |       headers: { Authorization: `Bearer ${token}` },
  129 |       data: {
  130 |         idempotencyKey: crypto.randomUUID(),
  131 |         passengers: [{ fullName: 'Browser Passenger' }],
  132 |         legs: [
  133 |           {
  134 |             tripId,
  135 |             boardingLocationId: nairobi.id,
  136 |             alightingLocationId: kisumu.id,
  137 |             seatIds: ['s1'],
  138 |           },
  139 |         ],
  140 |       },
  141 |     });
  142 |     const bookingBody = await bookingRes.json();
> 143 |     bookingId = bookingBody.data.booking.id;
      |                                  ^ TypeError: Cannot read properties of undefined (reading 'booking')
  144 |   });
  145 | 
  146 |   test.afterAll(async () => {
  147 |     await prisma.$disconnect();
  148 |   });
  149 | 
  150 |   test('pays for a held booking and shows success', async ({ page }) => {
  151 |     await loginWithPhone(page, PHONE);
  152 |     await page.goto(`/payment?bookingId=${bookingId}`);
  153 |     await expect(page.getByText('Pay for booking')).toBeVisible();
  154 |     await page.getByRole('button', { name: 'Pay now' }).click();
  155 |     await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({
  156 |       timeout: 30000,
  157 |     });
  158 |   });
  159 | 
  160 |   test('holds a seat from search and pays directly without visiting My bookings', async ({
  161 |     page,
  162 |   }) => {
  163 |     const visitedPaths: string[] = [];
  164 |     page.on('framenavigated', (frame) => {
  165 |       if (frame === page.mainFrame() && frame.url().startsWith('http')) {
  166 |         visitedPaths.push(new URL(frame.url()).pathname);
  167 |       }
  168 |     });
  169 | 
  170 |     await loginWithPhone(page, PHONE);
  171 |     await page.goto('/search');
  172 |     await page.getByLabel('Origin', { exact: true }).selectOption({ label: 'Nairobi' });
  173 |     await page.getByLabel('Destination', { exact: true }).selectOption({ label: 'Kisumu' });
  174 |     await page.getByLabel('Travel date').fill(SEARCH_DATE);
  175 |     await page.getByRole('button', { name: 'Search trips' }).click();
  176 | 
  177 |     const result = page.locator('li', { hasText: 'Phase5 E2E Co' });
  178 |     await expect(result).toBeVisible();
  179 |     await result.getByRole('button', { name: 'Select trip' }).click();
  180 |     await expect(page).toHaveURL(/\/book\?/);
  181 | 
  182 |     await expect(page.getByRole('button', { name: 'Seat 1B, available' })).toBeVisible();
  183 |     await page.getByRole('button', { name: 'Seat 1B, available' }).click();
  184 |     await page.getByLabel('Passenger 1 name').fill('Browser Flow Passenger');
  185 |     await page.getByRole('button', { name: 'Hold seats' }).click();
  186 | 
  187 |     await expect(page).toHaveURL(/\/payment\?bookingId=/);
  188 |     const paymentUrl = new URL(page.url());
  189 |     const flowBookingId = paymentUrl.searchParams.get('bookingId');
  190 |     expect(flowBookingId).toBeTruthy();
  191 | 
  192 |     await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
  193 |     await expect(page.getByText(/later phase|not available yet/i)).toHaveCount(0);
  194 |     const phoneInput = page.getByLabel('M-Pesa phone number');
  195 |     // Prefilled from the signed-in account: +254 is shown as a fixed prefix and
  196 |     // the input contains only the local digits.
  197 |     await expect(page.getByText('+254', { exact: true })).toBeVisible();
  198 |     await expect(phoneInput).toHaveValue('799000097');
  199 |     await expect(phoneInput).toBeEditable();
  200 |     // Common Kenyan formats are normalized to the local digits (no doubled +254).
  201 |     await phoneInput.fill('0712345678');
  202 |     await expect(phoneInput).toHaveValue('712345678');
  203 |     await page.getByRole('button', { name: 'Pay now' }).click();
  204 | 
  205 |     await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({
  206 |       timeout: 30000,
  207 |     });
  208 |     await expect(page).not.toHaveURL(/\/bookings(?:\?|$)/);
  209 |     expect(visitedPaths).not.toContain('/bookings');
  210 | 
  211 |     const savedBooking = await prisma.booking.findUniqueOrThrow({ where: { id: flowBookingId! } });
  212 |     expect(savedBooking.status).toBe('CONFIRMED');
  213 |     const payment = await prisma.payment.findFirstOrThrow({
  214 |       where: { bookingId: flowBookingId! },
  215 |       orderBy: { createdAt: 'desc' },
  216 |     });
  217 |     expect(payment.status).toBe('SUCCEEDED');
  218 |     expect(payment.phone).toBe('+254712345678');
  219 |   });
  220 | });
  221 | 
```