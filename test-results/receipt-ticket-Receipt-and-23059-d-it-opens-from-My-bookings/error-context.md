# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: receipt-ticket.spec.ts >> Receipt and e-ticket after payment >> receipt and e-ticket appear automatically, print/PDF work, and it opens from My bookings
- Location: tests\e2e\receipt-ticket.spec.ts:134:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 404
```

# Test source

```ts
  49  |   let nairobiId: string;
  50  |   let kisumuId: string;
  51  |   let token: string;
  52  | 
  53  |   test.beforeAll(async ({ request }) => {
  54  |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  55  |     prisma = createTestPrisma();
  56  |     await prisma.company.deleteMany({ where: { name: 'Receipt E2E Co' } });
  57  | 
  58  |     const locations = await prisma.location.findMany();
  59  |     const nairobi = locations.find((l) => l.name === 'Nairobi')!;
  60  |     const kisumu = locations.find((l) => l.name === 'Kisumu')!;
  61  |     nairobiId = nairobi.id;
  62  |     kisumuId = kisumu.id;
  63  | 
  64  |     const company = await prisma.company.create({
  65  |       data: { name: 'Receipt E2E Co', status: 'APPROVED' },
  66  |     });
  67  |     const layout = await prisma.seatLayout.create({
  68  |       data: {
  69  |         companyId: company.id,
  70  |         name: 'RCP E2E',
  71  |         capacity: 2,
  72  |         layout: {
  73  |           seats: [
  74  |             { id: 'r1', label: '1A' },
  75  |             { id: 'r2', label: '1B' },
  76  |           ],
  77  |         },
  78  |       },
  79  |     });
  80  |     const vehicle = await prisma.vehicle.create({
  81  |       data: { companyId: company.id, registrationNumber: 'RCP-001', capacity: 2, status: 'ACTIVE' },
  82  |     });
  83  |     const route = await prisma.route.create({
  84  |       data: {
  85  |         companyId: company.id,
  86  |         originLocationId: nairobi.id,
  87  |         destinationLocationId: kisumu.id,
  88  |         status: 'APPROVED',
  89  |         segmentSalesEnabled: true,
  90  |       },
  91  |     });
  92  |     await prisma.routeStop.createMany({
  93  |       data: [
  94  |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  95  |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  96  |       ],
  97  |     });
  98  |     await prisma.fare.create({
  99  |       data: {
  100 |         companyId: company.id,
  101 |         routeId: route.id,
  102 |         originLocationId: nairobi.id,
  103 |         destinationLocationId: kisumu.id,
  104 |         amount: 1500,
  105 |         currency: 'KES',
  106 |         status: 'APPROVED',
  107 |       },
  108 |     });
  109 |     const trip = await prisma.trip.create({
  110 |       data: {
  111 |         companyId: company.id,
  112 |         routeId: route.id,
  113 |         vehicleId: vehicle.id,
  114 |         seatLayoutId: layout.id,
  115 |         departureAt: new Date('2027-03-01T08:00:00.000Z'),
  116 |         status: 'PUBLISHED',
  117 |       },
  118 |     });
  119 |     tripId = trip.id;
  120 |     await prisma.tripStop.createMany({
  121 |       data: [
  122 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  123 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  124 |       ],
  125 |     });
  126 | 
  127 |     token = await apiLogin(request, PHONE);
  128 |   });
  129 | 
  130 |   test.afterAll(async () => {
  131 |     await prisma.$disconnect();
  132 |   });
  133 | 
  134 |   test('receipt and e-ticket appear automatically, print/PDF work, and it opens from My bookings', async ({
  135 |     page,
  136 |     request,
  137 |   }) => {
  138 |     // Create the booking through the API for a deterministic seat/passenger.
  139 |     const bookingRes = await request.post('/api/v1/bookings', {
  140 |       headers: { Authorization: `Bearer ${token}` },
  141 |       data: {
  142 |         idempotencyKey: crypto.randomUUID(),
  143 |         passengers: [{ fullName: 'Receipt E2E Passenger' }],
  144 |         legs: [
  145 |           { tripId, boardingLocationId: nairobiId, alightingLocationId: kisumuId, seatIds: ['r1'] },
  146 |         ],
  147 |       },
  148 |     });
> 149 |     expect(bookingRes.status()).toBe(201);
      |                                 ^ Error: expect(received).toBe(expected) // Object.is equality
  150 |     const bookingBody = await bookingRes.json();
  151 |     const bookingId: string = bookingBody.data.booking.id;
  152 |     const bookingRef: string = bookingBody.data.booking.reference;
  153 | 
  154 |     await loginWithPhone(page, PHONE);
  155 |     await page.goto(`/payment?bookingId=${bookingId}`);
  156 |     await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
  157 |     await page.getByRole('button', { name: 'Pay now' }).click();
  158 | 
  159 |     // Receipt + ticket render automatically after the mock payment confirms.
  160 |     const receipt = page.getByTestId('receipt-tickets');
  161 |     await expect(receipt).toBeVisible({ timeout: 30000 });
  162 |     await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible();
  163 | 
  164 |     // Receipt fields: amount and M-Pesa reference.
  165 |     await expect(page.getByTestId('payment-receipt')).toBeVisible();
  166 |     await expect(page.getByText('KES 1,500.00').first()).toBeVisible();
  167 |     const mpesaRef = page.getByTestId('mpesa-reference');
  168 |     await expect(mpesaRef).toBeVisible();
  169 |     await expect(mpesaRef).not.toHaveText('—');
  170 |     await expect(mpesaRef).toContainText(/MOCK/i);
  171 | 
  172 |     // E-ticket fields: passenger, seat, references, QR.
  173 |     const ticketCard = page.getByTestId('e-ticket-card').first();
  174 |     await expect(ticketCard).toBeVisible();
  175 |     await expect(ticketCard.getByText('Receipt E2E Passenger')).toBeVisible();
  176 |     await expect(ticketCard.getByTestId('ticket-seat')).toHaveText('1A');
  177 |     await expect(ticketCard.getByText(bookingRef)).toBeVisible();
  178 |     await expect(ticketCard.getByTestId('ticket-reference')).toContainText(/^TKT-/);
  179 |     await expect(ticketCard.getByTestId('ticket-valid-badge')).toContainText(/Valid/i);
  180 | 
  181 |     const qr = ticketCard.getByTestId('ticket-qr');
  182 |     await expect(qr).toBeVisible();
  183 |     await expect
  184 |       .poll(
  185 |         async () => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
  186 |         { timeout: 10000 },
  187 |       )
  188 |       .toBe(true);
  189 | 
  190 |     // Print: the button clones the receipt into an isolated print iframe.
  191 |     // The frame is zero-sized (its own print window is what matters), so assert
  192 |     // the cloned content is attached rather than "visible" in the layout sense.
  193 |     await ticketCard.getByTestId('ticket-print').click();
  194 |     const printFrame = page.locator('iframe[data-print-frame]').first();
  195 |     await expect(printFrame).toBeAttached({ timeout: 5000 });
  196 |     const printedCard = page
  197 |       .frameLocator('iframe[data-print-frame]')
  198 |       .getByTestId('e-ticket-card')
  199 |       .first();
  200 |     await expect(printedCard).toBeAttached({ timeout: 5000 });
  201 |     await expect(printedCard).toContainText(/TKT-/);
  202 | 
  203 |     // PDF: authenticated download endpoint returns a real PDF.
  204 |     const pdfResponse = page.waitForResponse(
  205 |       (r) => r.url().includes('/api/v1/tickets/') && r.url().endsWith('/pdf') && r.status() === 200,
  206 |       { timeout: 15000 },
  207 |     );
  208 |     await ticketCard.getByTestId('ticket-pdf').click();
  209 |     const response = await pdfResponse;
  210 |     expect(response.headers()['content-type'] ?? '').toContain('application/pdf');
  211 |     const pdfBytes = await response.body();
  212 |     expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  213 | 
  214 |     // Hide sticky/fixed app chrome so it cannot paint over the element capture.
  215 |     await page.addStyleTag({
  216 |       content: 'header, nav[aria-label="Mobile primary navigation"] { display: none !important; }',
  217 |     });
  218 | 
  219 |     // Phone screenshot of the receipt/ticket.
  220 |     await page.setViewportSize({ width: 390, height: 844 });
  221 |     await page.waitForTimeout(400);
  222 |     await receipt.screenshot({ path: path.join(SCREENSHOT_DIR, 'receipt-eticket-phone.png') });
  223 | 
  224 |     // Desktop screenshot of the same component.
  225 |     await page.setViewportSize({ width: 1440, height: 1000 });
  226 |     await page.waitForTimeout(500);
  227 |     await receipt.screenshot({ path: path.join(SCREENSHOT_DIR, 'receipt-eticket-desktop.png') });
  228 | 
  229 |     // Reachable from My bookings.
  230 |     await page.goto('/bookings');
  231 |     const receiptLink = page.getByTestId('bookings-receipt-link').first();
  232 |     await expect(receiptLink).toBeVisible({ timeout: 10000 });
  233 |     await page.screenshot({
  234 |       path: path.join(SCREENSHOT_DIR, 'receipt-my-bookings-desktop.png'),
  235 |       fullPage: true,
  236 |     });
  237 |     await receiptLink.click();
  238 |     await expect(page).toHaveURL(new RegExp(`/bookings/${bookingId}#receipt`));
  239 |     await expect(page.getByTestId('receipt-tickets')).toBeVisible();
  240 |     await expect(page.getByTestId('e-ticket-card').first()).toBeVisible();
  241 |   });
  242 | });
  243 | 
```