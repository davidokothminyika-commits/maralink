# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase4.spec.ts >> Phase 4 passenger booking and seat map >> seat map rotates between phone and desktop with driver and seats on the correct sides
- Location: tests\e2e\phase4.spec.ts:358:3

# Error details

```
PrismaClientKnownRequestError: 
Invalid `prisma.trip.create()` invocation in
C:\Users\vees\Documents\nodeprc\maralink\tests\e2e\phase4.spec.ts:220:44

  217 await makeFare(outboundCompany.id, outboundRoute.id, eldoret.id, kisumu.id, 700);
  218 await makeFare(returnCompany.id, returnRoute.id, kisumu.id, nairobi.id, 1600);
  219 
→ 220 const tripOutbound = await prisma.trip.create(
Unique constraint failed on the fields: (`vehicleId`,`departureAt`)
```

# Test source

```ts
  120 | 
  121 |     const locations = await prisma.location.findMany();
  122 |     const loc = (name: string) => {
  123 |       const found = locations.find((l) => l.name === name);
  124 |       if (!found) throw new Error(`Missing location ${name}`);
  125 |       return found;
  126 |     };
  127 |     const nairobi = loc('Nairobi');
  128 |     const eldoret = loc('Eldoret');
  129 |     const kisumu = loc('Kisumu');
  130 | 
  131 |     let outboundCompany = await prisma.company.findFirst({ where: { isMaralink: true } });
  132 |     if (!outboundCompany) outboundCompany = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  133 |     else outboundCompany = await prisma.company.update({ where: { id: outboundCompany.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
  134 |     const returnCompany = outboundCompany; // single-company mode
  135 | 
  136 |     const seats = [
  137 |       { id: 's1', label: '1A' },
  138 |       { id: 's2', label: '1B' },
  139 |       { id: 's3', label: '2A' },
  140 |       { id: 's4', label: '2B' },
  141 |       { id: 's5', label: '3A' },
  142 |       { id: 's6', label: '3B' },
  143 |       { id: 's7', label: '4A' },
  144 |       { id: 's8', label: '4B' },
  145 |       { id: 'driver', label: 'Driver', kind: 'DRIVER' },
  146 |       { id: 'crew', label: 'Crew', kind: 'CREW' },
  147 |     ];
  148 |     let outboundLayout = await prisma.seatLayout.findFirst({ where: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach' } });
  149 |     if (!outboundLayout) outboundLayout = await prisma.seatLayout.create({ data: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach', capacity: 8, layout: { seats } } });
  150 |     let returnLayout = await prisma.seatLayout.findFirst({ where: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach' } });
  151 |     if (!returnLayout) returnLayout = await prisma.seatLayout.create({ data: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach', capacity: 8, layout: { seats } } });
  152 |     let outboundVehicle = await prisma.vehicle.findFirst({ where: { companyId: outboundCompany.id, registrationNumber: 'P4E-001' } });
  153 |     if (!outboundVehicle) outboundVehicle = await prisma.vehicle.create({ data: { companyId: outboundCompany.id, registrationNumber: 'P4E-001', capacity: 8, status: 'ACTIVE' } });
  154 |     let returnVehicle = await prisma.vehicle.findFirst({ where: { companyId: returnCompany.id, registrationNumber: 'P4E-002' } });
  155 |     if (!returnVehicle) returnVehicle = await prisma.vehicle.create({ data: { companyId: returnCompany.id, registrationNumber: 'P4E-002', capacity: 8, status: 'ACTIVE' } });
  156 | 
  157 |     const outboundRoute = await prisma.route.create({
  158 |       data: {
  159 |         companyId: outboundCompany.id,
  160 |         originLocationId: nairobi.id,
  161 |         destinationLocationId: kisumu.id,
  162 |         name: 'Phase4 E2E Nairobi - Eldoret - Kisumu',
  163 |         status: 'APPROVED',
  164 |         segmentSalesEnabled: true,
  165 |       },
  166 |     });
  167 |     await prisma.routeStop.createMany({
  168 |       data: [
  169 |         { routeId: outboundRoute.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  170 |         {
  171 |           routeId: outboundRoute.id,
  172 |           locationId: eldoret.id,
  173 |           sequence: 2,
  174 |           stopType: 'INTERMEDIATE',
  175 |         },
  176 |         { routeId: outboundRoute.id, locationId: kisumu.id, sequence: 3, stopType: 'DESTINATION' },
  177 |       ],
  178 |     });
  179 |     const returnRoute = await prisma.route.create({
  180 |       data: {
  181 |         companyId: returnCompany.id,
  182 |         originLocationId: kisumu.id,
  183 |         destinationLocationId: nairobi.id,
  184 |         name: 'Phase4 E2E Kisumu - Eldoret - Nairobi',
  185 |         status: 'APPROVED',
  186 |         segmentSalesEnabled: true,
  187 |       },
  188 |     });
  189 |     await prisma.routeStop.createMany({
  190 |       data: [
  191 |         { routeId: returnRoute.id, locationId: kisumu.id, sequence: 1, stopType: 'ORIGIN' },
  192 |         { routeId: returnRoute.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
  193 |         { routeId: returnRoute.id, locationId: nairobi.id, sequence: 3, stopType: 'DESTINATION' },
  194 |       ],
  195 |     });
  196 | 
  197 |     const makeFare = (
  198 |       companyId: string,
  199 |       routeId: string,
  200 |       from: string,
  201 |       to: string,
  202 |       amount: number,
  203 |     ) =>
  204 |       prisma.fare.create({
  205 |         data: {
  206 |           companyId,
  207 |           routeId,
  208 |           originLocationId: from,
  209 |           destinationLocationId: to,
  210 |           amount,
  211 |           currency: 'KES',
  212 |           status: 'APPROVED',
  213 |         },
  214 |       });
  215 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, kisumu.id, 1500);
  216 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, eldoret.id, 600);
  217 |     await makeFare(outboundCompany.id, outboundRoute.id, eldoret.id, kisumu.id, 700);
  218 |     await makeFare(returnCompany.id, returnRoute.id, kisumu.id, nairobi.id, 1600);
  219 | 
> 220 |     const tripOutbound = await prisma.trip.create({
      |                                            ^ PrismaClientKnownRequestError: 
  221 |       data: {
  222 |         companyId: outboundCompany.id,
  223 |         routeId: outboundRoute.id,
  224 |         vehicleId: outboundVehicle.id,
  225 |         seatLayoutId: outboundLayout.id,
  226 |         departureAt: new Date(`${SEARCH_DATE}T08:00:00.000Z`),
  227 |         status: 'PUBLISHED',
  228 |       },
  229 |     });
  230 |     await prisma.tripStop.createMany({
  231 |       data: [
  232 |         { tripId: tripOutbound.id, locationId: nairobi.id, sequence: 1 },
  233 |         { tripId: tripOutbound.id, locationId: eldoret.id, sequence: 2 },
  234 |         { tripId: tripOutbound.id, locationId: kisumu.id, sequence: 3 },
  235 |       ],
  236 |     });
  237 |     const tripReturn = await prisma.trip.create({
  238 |       data: {
  239 |         companyId: returnCompany.id,
  240 |         routeId: returnRoute.id,
  241 |         vehicleId: returnVehicle.id,
  242 |         seatLayoutId: returnLayout.id,
  243 |         departureAt: new Date(`${RETURN_DATE}T08:00:00.000Z`),
  244 |         status: 'PUBLISHED',
  245 |       },
  246 |     });
  247 |     await prisma.tripStop.createMany({
  248 |       data: [
  249 |         { tripId: tripReturn.id, locationId: kisumu.id, sequence: 1 },
  250 |         { tripId: tripReturn.id, locationId: eldoret.id, sequence: 2 },
  251 |         { tripId: tripReturn.id, locationId: nairobi.id, sequence: 3 },
  252 |       ],
  253 |     });
  254 | 
  255 |     fixtures = {
  256 |       nairobi,
  257 |       eldoret,
  258 |       kisumu,
  259 |       outboundCompany,
  260 |       returnCompany,
  261 |       tripOutbound,
  262 |       tripReturn,
  263 |     };
  264 | 
  265 |     const marker = await apiLogin(request, MARKER_PHONE);
  266 |     markerToken = marker.token;
  267 |   });
  268 | 
  269 |   test.afterAll(async () => {
  270 |     if (prisma) await prisma.$disconnect();
  271 |   });
  272 | 
  273 |   test.beforeEach(async ({ request }) => {
  274 |     await prisma.bookingLink.deleteMany();
  275 |     await prisma.seatAllocation.deleteMany();
  276 |     await prisma.bookingPassenger.deleteMany();
  277 |     await prisma.bookingLeg.deleteMany();
  278 |     await prisma.booking.deleteMany();
  279 |     await prisma.otpRequestLog.deleteMany();
  280 |     await prisma.otpCooldown.deleteMany();
  281 | 
  282 |     // Marker hold: seat 1A is held on Nairobi -> Eldoret.
  283 |     const marker = await bookFromApi(
  284 |       request,
  285 |       markerToken,
  286 |       oneLeg(fixtures, {
  287 |         boardingLocationId: fixtures.nairobi.id,
  288 |         alightingLocationId: fixtures.eldoret.id,
  289 |         seatIds: ['s1'],
  290 |         passengers: [{ fullName: 'Marker Passenger' }],
  291 |       }),
  292 |     );
  293 |     expect(marker.status).toBe(201);
  294 |   });
  295 | 
  296 |   function bookUrl(extra = '') {
  297 |     const q = new URLSearchParams({
  298 |       tripId: fixtures.tripOutbound.id,
  299 |       from: fixtures.nairobi.id,
  300 |       to: fixtures.kisumu.id,
  301 |       passengers: '1',
  302 |       date: SEARCH_DATE,
  303 |     });
  304 |     return `/book?${q.toString()}${extra}`;
  305 |   }
  306 | 
  307 |   test('seat map design at desktop and phone sizes with saved screenshots', async ({ page }) => {
  308 |     await page.setViewportSize({ width: 1280, height: 900 });
  309 |     await loginWithPhone(page, DESIGN_PHONE);
  310 |     await page.goto(bookUrl());
  311 |     await expect(page.getByRole('group', { name: 'Bus top view seat map' })).toBeVisible();
  312 |     await expect(page.getByText('Available', { exact: true })).toBeVisible();
  313 |     await expect(page.getByText('Selected', { exact: true })).toBeVisible();
  314 |     await expect(page.getByText('Unavailable (held or taken)', { exact: true })).toBeVisible();
  315 |     await expect(page.getByText('Driver or crew (not selectable)', { exact: true })).toBeVisible();
  316 | 
  317 |     // Seat 1A is held for an overlapping segment; 1B is free.
  318 |     await expect(page.getByRole('button', { name: 'Seat 1A, unavailable' })).toBeDisabled();
  319 |     await expect(
  320 |       page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
```