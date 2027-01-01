# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase4.spec.ts >> Phase 4 passenger booking and seat map >> seat map rotates between phone and desktop with driver and seats on the correct sides
- Location: tests\e2e\phase4.spec.ts:384:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 404
```

# Test source

```ts
  219 |         { routeId: returnRoute.id, locationId: nairobi.id, sequence: 3, stopType: 'DESTINATION' },
  220 |       ],
  221 |     });
  222 | 
  223 |     const makeFare = (
  224 |       companyId: string,
  225 |       routeId: string,
  226 |       from: string,
  227 |       to: string,
  228 |       amount: number,
  229 |     ) =>
  230 |       prisma.fare.create({
  231 |         data: {
  232 |           companyId,
  233 |           routeId,
  234 |           originLocationId: from,
  235 |           destinationLocationId: to,
  236 |           amount,
  237 |           currency: 'KES',
  238 |           status: 'APPROVED',
  239 |         },
  240 |       });
  241 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, kisumu.id, 1500);
  242 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, eldoret.id, 600);
  243 |     await makeFare(outboundCompany.id, outboundRoute.id, eldoret.id, kisumu.id, 700);
  244 |     await makeFare(returnCompany.id, returnRoute.id, kisumu.id, nairobi.id, 1600);
  245 | 
  246 |     const tripOutbound = await prisma.trip.create({
  247 |       data: {
  248 |         companyId: outboundCompany.id,
  249 |         routeId: outboundRoute.id,
  250 |         vehicleId: outboundVehicle.id,
  251 |         seatLayoutId: outboundLayout.id,
  252 |         departureAt: new Date(`${SEARCH_DATE}T08:00:00.000Z`),
  253 |         status: 'PUBLISHED',
  254 |       },
  255 |     });
  256 |     await prisma.tripStop.createMany({
  257 |       data: [
  258 |         { tripId: tripOutbound.id, locationId: nairobi.id, sequence: 1 },
  259 |         { tripId: tripOutbound.id, locationId: eldoret.id, sequence: 2 },
  260 |         { tripId: tripOutbound.id, locationId: kisumu.id, sequence: 3 },
  261 |       ],
  262 |     });
  263 |     const tripReturn = await prisma.trip.create({
  264 |       data: {
  265 |         companyId: returnCompany.id,
  266 |         routeId: returnRoute.id,
  267 |         vehicleId: returnVehicle.id,
  268 |         seatLayoutId: returnLayout.id,
  269 |         departureAt: new Date(`${RETURN_DATE}T08:00:00.000Z`),
  270 |         status: 'PUBLISHED',
  271 |       },
  272 |     });
  273 |     await prisma.tripStop.createMany({
  274 |       data: [
  275 |         { tripId: tripReturn.id, locationId: kisumu.id, sequence: 1 },
  276 |         { tripId: tripReturn.id, locationId: eldoret.id, sequence: 2 },
  277 |         { tripId: tripReturn.id, locationId: nairobi.id, sequence: 3 },
  278 |       ],
  279 |     });
  280 | 
  281 |     fixtures = {
  282 |       nairobi,
  283 |       eldoret,
  284 |       kisumu,
  285 |       outboundCompany,
  286 |       returnCompany,
  287 |       tripOutbound,
  288 |       tripReturn,
  289 |     };
  290 | 
  291 |     const marker = await apiLogin(request, MARKER_PHONE);
  292 |     markerToken = marker.token;
  293 |   });
  294 | 
  295 |   test.afterAll(async () => {
  296 |     if (prisma) await prisma.$disconnect();
  297 |   });
  298 | 
  299 |   test.beforeEach(async ({ request }) => {
  300 |     await prisma.bookingLink.deleteMany();
  301 |     await prisma.seatAllocation.deleteMany();
  302 |     await prisma.bookingPassenger.deleteMany();
  303 |     await prisma.bookingLeg.deleteMany();
  304 |     await prisma.booking.deleteMany();
  305 |     await prisma.otpRequestLog.deleteMany();
  306 |     await prisma.otpCooldown.deleteMany();
  307 | 
  308 |     // Marker hold: seat 1A is held on Nairobi -> Eldoret.
  309 |     const marker = await bookFromApi(
  310 |       request,
  311 |       markerToken,
  312 |       oneLeg(fixtures, {
  313 |         boardingLocationId: fixtures.nairobi.id,
  314 |         alightingLocationId: fixtures.eldoret.id,
  315 |         seatIds: ['s1'],
  316 |         passengers: [{ fullName: 'Marker Passenger' }],
  317 |       }),
  318 |     );
> 319 |     expect(marker.status).toBe(201);
      |                           ^ Error: expect(received).toBe(expected) // Object.is equality
  320 |   });
  321 | 
  322 |   function bookUrl(extra = '') {
  323 |     const q = new URLSearchParams({
  324 |       tripId: fixtures.tripOutbound.id,
  325 |       from: fixtures.nairobi.id,
  326 |       to: fixtures.kisumu.id,
  327 |       passengers: '1',
  328 |       date: SEARCH_DATE,
  329 |     });
  330 |     return `/book?${q.toString()}${extra}`;
  331 |   }
  332 | 
  333 |   test('seat map design at desktop and phone sizes with saved screenshots', async ({ page }) => {
  334 |     await page.setViewportSize({ width: 1280, height: 900 });
  335 |     await loginWithPhone(page, DESIGN_PHONE);
  336 |     await page.goto(bookUrl());
  337 |     await expect(page.getByRole('group', { name: 'Bus top view seat map' })).toBeVisible();
  338 |     await expect(page.getByText('Available', { exact: true })).toBeVisible();
  339 |     await expect(page.getByText('Selected', { exact: true })).toBeVisible();
  340 |     await expect(page.getByText('Unavailable (held or taken)', { exact: true })).toBeVisible();
  341 |     await expect(page.getByText('Driver or crew (not selectable)', { exact: true })).toBeVisible();
  342 | 
  343 |     // Seat 1A is held for an overlapping segment; 1B is free.
  344 |     await expect(page.getByRole('button', { name: 'Seat 1A, unavailable' })).toBeDisabled();
  345 |     await expect(
  346 |       page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
  347 |     ).toBeDisabled();
  348 |     await expect(
  349 |       page.getByRole('button', { name: 'Crew, crew seat, not selectable' }),
  350 |     ).toBeDisabled();
  351 | 
  352 |     await page.getByRole('button', { name: 'Seat 1B, available' }).click();
  353 |     await expect(page.getByRole('button', { name: 'Seat 1B, selected' })).toHaveAttribute(
  354 |       'aria-pressed',
  355 |       'true',
  356 |     );
  357 |     await expect(page.getByTestId('selected-seats-outbound')).toContainText('1B');
  358 |     await expect(page.getByText('KES 1,500.00').first()).toBeVisible();
  359 | 
  360 |     const desktopDirection = await page
  361 |       .locator('.bus-shell')
  362 |       .evaluate((el) => getComputedStyle(el).flexDirection);
  363 |     expect(desktopDirection).toBe('row');
  364 |     await page.screenshot({
  365 |       path: path.join(SCREENSHOT_DIR, 'phase4-seatmap-desktop.png'),
  366 |       fullPage: true,
  367 |     });
  368 | 
  369 |     await page.setViewportSize({ width: 390, height: 844 });
  370 |     await page.waitForTimeout(200);
  371 |     const phoneDirection = await page
  372 |       .locator('.bus-shell')
  373 |       .evaluate((el) => getComputedStyle(el).flexDirection);
  374 |     expect(phoneDirection).toBe('column');
  375 |     const seatBox = await page.getByRole('button', { name: 'Seat 1B, selected' }).boundingBox();
  376 |     expect(seatBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  377 |     expect(seatBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  378 |     await page.screenshot({
  379 |       path: path.join(SCREENSHOT_DIR, 'phase4-seatmap-phone.png'),
  380 |       fullPage: true,
  381 |     });
  382 |   });
  383 | 
  384 |   test('seat map rotates between phone and desktop with driver and seats on the correct sides', async ({
  385 |     page,
  386 |   }) => {
  387 |     async function box(locator: any) {
  388 |       const b = await locator.boundingBox();
  389 |       expect(b).not.toBeNull();
  390 |       return b as { x: number; y: number; width: number; height: number };
  391 |     }
  392 |     const center = (b: { x: number; y: number; width: number; height: number }) => ({
  393 |       x: b.x + b.width / 2,
  394 |       y: b.y + b.height / 2,
  395 |     });
  396 | 
  397 |     await loginWithPhone(page, ORIENTATION_PHONE);
  398 | 
  399 |     // Desktop: the phone drawing is rotated counter-clockwise, front on the left.
  400 |     await page.setViewportSize({ width: 1280, height: 900 });
  401 |     await page.goto(bookUrl());
  402 |     await expect(page.getByRole('group', { name: 'Bus top view seat map' })).toBeVisible();
  403 | 
  404 |     const dShell = await box(page.locator('.bus-shell'));
  405 |     const dFront = await box(page.locator('.bus-front'));
  406 |     const dDriver = await box(
  407 |       page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
  408 |     );
  409 |     const dDoor = await box(page.locator('.bus-front-door'));
  410 |     const d1A = await box(page.locator('[data-seat-label="1A"]'));
  411 |     const d1B = await box(page.locator('[data-seat-label="1B"]'));
  412 |     const d2A = await box(page.locator('[data-seat-label="2A"]'));
  413 |     const d2B = await box(page.locator('[data-seat-label="2B"]'));
  414 |     const d3A = await box(page.locator('[data-seat-label="3A"]'));
  415 | 
  416 |     // Front on the left; driver at the top left (bus right side); door below at the left.
  417 |     expect(center(dFront).x).toBeLessThan(center(dShell).x);
  418 |     expect(center(dDriver).x).toBeLessThan(center(dShell).x);
  419 |     expect(center(dDriver).y).toBeLessThan(center(dShell).y);
```