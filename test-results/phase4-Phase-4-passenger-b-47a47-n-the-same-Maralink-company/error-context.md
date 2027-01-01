# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase4.spec.ts >> Phase 4 passenger booking and seat map >> return journey creates two linked bookings on the same (Maralink) company
- Location: tests\e2e\phase4.spec.ts:598:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Maralink')
Expected: visible
Error: strict mode violation: getByText('Maralink') resolved to 3 elements:
    1) <a href="/search" data-discover="true" class="font-semibold text-text">Maralink</a> aka getByRole('link', { name: 'Maralink' })
    2) <p class="font-medium text-text">Maralink</p> aka getByRole('region', { name: 'Outbound booking details' }).getByText('Maralink')
    3) <p class="font-medium text-text">Maralink</p> aka getByRole('region', { name: 'Linked return booking details' }).getByText('Maralink')

Call log:
  - Expect "toBeVisible" getByText('Maralink') with timeout 15000ms
  - waiting for getByText('Maralink')

```

# Test source

```ts
  554 | 
  555 |   test('expired hold releases the seat and shows expired booking', async ({ page, request }) => {
  556 |     const owner = await apiLogin(request, EXPIRY_PHONE);
  557 |     const created = await bookFromApi(
  558 |       request,
  559 |       owner.token,
  560 |       oneLeg(fixtures, { seatIds: ['s2'], passengers: [{ fullName: 'Expiry Passenger' }] }),
  561 |     );
  562 |     expect(created.status).toBe(201);
  563 |     const bookingId = created.body.data.booking.id;
  564 |     const past = new Date(Date.now() - 2000);
  565 |     await prisma.booking.update({ where: { id: bookingId }, data: { holdExpiresAt: past } });
  566 |     await prisma.seatAllocation.updateMany({ where: { bookingId }, data: { expiresAt: past } });
  567 | 
  568 |     await loginWithPhone(page, EXPIRY_PHONE);
  569 |     await page.goto(`/bookings/${bookingId}`);
  570 |     await expect(page.getByTestId('booking-status')).toHaveText('Hold expired');
  571 |     await expect(page.getByText('The hold expired and the seats were released.')).toBeVisible();
  572 | 
  573 |     await page.goto(bookUrl());
  574 |     await expect(page.getByRole('button', { name: 'Seat 1B, available' })).toBeEnabled();
  575 |   });
  576 | 
  577 |   test('users cannot see other users bookings', async ({ page, request }) => {
  578 |     const owner = await apiLogin(request, PRIVACY_OWNER_PHONE);
  579 |     const created = await bookFromApi(
  580 |       request,
  581 |       owner.token,
  582 |       oneLeg(fixtures, { seatIds: ['s2'], passengers: [{ fullName: 'Private Passenger' }] }),
  583 |     );
  584 |     expect(created.status).toBe(201);
  585 |     const bookingId = created.body.data.booking.id;
  586 |     const reference = created.body.data.booking.reference;
  587 | 
  588 |     await loginWithPhone(page, PRIVACY_OTHER_PHONE);
  589 |     await page.goto('/bookings');
  590 |     await expect(page.getByText(reference)).toHaveCount(0);
  591 |     await expect(page.getByText('You have no bookings yet.')).toBeVisible();
  592 | 
  593 |     await page.goto(`/bookings/${bookingId}`);
  594 |     await expect(page.getByRole('alert')).toContainText('Booking not found');
  595 |     await expect(page.getByText(reference)).toHaveCount(0);
  596 |   });
  597 | 
  598 |   test('return journey creates two linked bookings on the same (Maralink) company', async ({ page }) => {
  599 |     await loginWithPhone(page, RETURN_PHONE);
  600 |     await page.goto('/search');
  601 |     await page.getByLabel('Origin', { exact: true }).selectOption({ label: 'Nairobi' });
  602 |     await page.getByLabel('Destination', { exact: true }).selectOption({ label: 'Kisumu' });
  603 |     await page.getByLabel('Travel date').fill(SEARCH_DATE);
  604 |     await page.getByLabel('Journey type').selectOption('RETURN');
  605 |     await page.getByLabel('Return date').fill(RETURN_DATE);
  606 |     await page.getByRole('button', { name: 'Search trips' }).click();
  607 | 
  608 |     const outbound = page.locator('section[aria-label="Outbound trips"] li', {
  609 |       hasText: 'Maralink',
  610 |     });
  611 |     await expect(outbound).toBeVisible();
  612 |     await outbound.getByRole('button', { name: 'Select trip' }).click();
  613 |     const returning = page.locator('section[aria-label="Return trips"] li', {
  614 |       hasText: 'Maralink',
  615 |     });
  616 |     await expect(returning).toBeVisible();
  617 |     await returning.getByRole('button', { name: 'Select return trip' }).click();
  618 |     await page.getByRole('button', { name: 'Continue to seats' }).click();
  619 |     await expect(page).toHaveURL(/returnTripId=/);
  620 | 
  621 |     await expect(page.locator('section[aria-label="Outbound leg"]')).toBeVisible();
  622 |     await expect(page.locator('section[aria-label="Return leg"]')).toBeVisible();
  623 |     await page
  624 |       .locator('section[aria-label="Outbound leg"]')
  625 |       .getByRole('button', { name: 'Seat 1B, available' })
  626 |       .click();
  627 |     await page
  628 |       .locator('section[aria-label="Return leg"]')
  629 |       .getByRole('button', { name: 'Seat 2A, available' })
  630 |       .click();
  631 |     await page.getByLabel('Passenger 1 name').fill('Return Passenger');
  632 |     await page.getByRole('button', { name: 'Hold seats' }).click();
  633 | 
  634 |     await expect(page).toHaveURL(/\/payment\?bookingId=/);
  635 |     await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
  636 | 
  637 |     const bookings = await prisma.booking.findMany({
  638 |       where: { user: { phone: RETURN_PHONE } },
  639 |       include: { legs: true },
  640 |       orderBy: { createdAt: 'asc' },
  641 |     });
  642 |     expect(bookings).toHaveLength(2);
  643 |     expect(bookings.every((b) => b.status === 'PENDING_PAYMENT')).toBe(true);
  644 |     expect(bookings.reduce((sum, booking) => sum + Number(booking.totalAmount), 0)).toBe(3100);
  645 |     expect(await prisma.bookingLink.count()).toBe(1);
  646 |     const outboundBooking = bookings.find((booking) =>
  647 |       booking.legs.some((leg) => leg.tripId === fixtures.tripOutbound.id),
  648 |     );
  649 |     expect(outboundBooking).toBeTruthy();
  650 |     await expect(page).toHaveURL(new RegExp(`/payment\\?bookingId=${outboundBooking!.id}`));
  651 | 
  652 |     await page.getByRole('link', { name: 'Back to booking' }).click();
  653 |     await expect(page.getByRole('heading', { name: /Linked return booking/ })).toBeVisible();
> 654 |     await expect(page.getByText('Maralink')).toBeVisible();
      |                                              ^ Error: expect(locator).toBeVisible() failed
  655 |     await expect(page.getByText('Maralink')).toBeVisible();
  656 |   });
  657 | 
  658 |   test('connections create one booking with multiple legs', async ({ page }) => {
  659 |     await loginWithPhone(page, CONNECTION_PHONE);
  660 |     await page.goto(bookUrl());
  661 |     await page.getByRole('button', { name: 'Add connecting leg' }).click();
  662 |     await page.getByLabel('Connection destination').selectOption({ label: 'Nairobi' });
  663 |     await page.getByLabel('Connection date').fill(RETURN_DATE);
  664 |     await page.getByRole('button', { name: 'Search connection' }).click();
  665 |     const result = page.locator('section[aria-label="Add connecting leg"] li', {
  666 |       hasText: 'Maralink',
  667 |     });
  668 |     await expect(result).toBeVisible();
  669 |     await result.getByRole('button', { name: 'Add connection leg' }).click();
  670 | 
  671 |     await expect(page.locator('section[aria-label="Connection 1 leg"]')).toBeVisible();
  672 |     await page
  673 |       .locator('section[aria-label="Outbound leg"]')
  674 |       .getByRole('button', { name: 'Seat 1B, available' })
  675 |       .click();
  676 |     await page
  677 |       .locator('section[aria-label="Connection 1 leg"]')
  678 |       .getByRole('button', { name: 'Seat 2A, available' })
  679 |       .click();
  680 |     await page.getByLabel('Passenger 1 name').fill('Connection Passenger');
  681 |     await page.getByRole('button', { name: 'Hold seats' }).click();
  682 | 
  683 |     await expect(page).toHaveURL(/\/payment\?bookingId=/);
  684 |     await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
  685 |     const bookings = await prisma.booking.findMany({
  686 |       where: { user: { phone: CONNECTION_PHONE } },
  687 |       include: { legs: true },
  688 |     });
  689 |     expect(bookings).toHaveLength(1);
  690 |     expect(bookings[0]!.status).toBe('PENDING_PAYMENT');
  691 |     expect(bookings[0]!.legs).toHaveLength(2);
  692 |   });
  693 | });
  694 | 
  695 | 
```