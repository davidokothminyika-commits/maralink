# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase4.spec.ts >> Phase 4 passenger booking and seat map >> connections create one booking with multiple legs
- Location: tests\e2e\phase4.spec.ts:658:3

# Error details

```
PrismaClientKnownRequestError: 
Invalid `prisma.vehicle.create()` invocation in
C:\Users\vees\Documents\nodeprc\maralink\tests\e2e\phase4.spec.ts:152:50

  149 if (!outboundLayout) outboundLayout = await prisma.seatLayout.create({ data: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach', capacity: 8, layout: { seats } } });
  150 let returnLayout = await prisma.seatLayout.findFirst({ where: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach' } });
  151 if (!returnLayout) returnLayout = await prisma.seatLayout.create({ data: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach', capacity: 8, layout: { seats } } });
→ 152 const outboundVehicle = await prisma.vehicle.create(
Unique constraint failed on the fields: (`companyId`,`registrationNumber`)
```

# Test source

```ts
  52  | 
  53  | async function loginWithPhone(page: Page, phone: string) {
  54  |   await page.goto('/login');
  55  |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  56  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  57  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  58  |   const code = await devCode(page.request, phone);
  59  |   await page.getByPlaceholder('OTP code').fill(code);
  60  |   await page.getByRole('button', { name: 'Login' }).click();
  61  |   await expect(page).not.toHaveURL(/\/login\$/);
  62  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  63  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  64  | }
  65  | 
  66  | async function bookFromApi(
  67  |   request: APIRequestContext,
  68  |   token: string,
  69  |   payload: any,
  70  | ): Promise<{ status: number; body: any }> {
  71  |   const res = await request.post('/api/v1/bookings', {
  72  |     headers: { Authorization: `Bearer ${token}` },
  73  |     data: payload,
  74  |   });
  75  |   return { status: res.status(), body: await res.json().catch(() => ({})) };
  76  | }
  77  | 
  78  | function oneLeg(
  79  |   fixtures: any,
  80  |   overrides: Partial<{
  81  |     tripId: string;
  82  |     boardingLocationId: string;
  83  |     alightingLocationId: string;
  84  |     seatIds: string[];
  85  |     passengers: Array<{ fullName: string }>;
  86  |     returnLegs: any[];
  87  |   }> = {},
  88  | ) {
  89  |   const payload: any = {
  90  |     idempotencyKey: crypto.randomUUID(),
  91  |     passengers: overrides.passengers ?? [{ fullName: 'Browser Passenger' }],
  92  |     legs: [
  93  |       {
  94  |         tripId: overrides.tripId ?? fixtures.tripOutbound.id,
  95  |         boardingLocationId: overrides.boardingLocationId ?? fixtures.nairobi.id,
  96  |         alightingLocationId: overrides.alightingLocationId ?? fixtures.kisumu.id,
  97  |         seatIds: overrides.seatIds ?? ['s2'],
  98  |       },
  99  |     ],
  100 |   };
  101 |   if (overrides.returnLegs) payload.returnLegs = overrides.returnLegs;
  102 |   return payload;
  103 | }
  104 | 
  105 | test.describe('Phase 4 passenger booking and seat map', () => {
  106 |   let fixtures: any;
  107 |   let markerToken = '';
  108 |   let prisma: ReturnType<typeof createTestPrisma>;
  109 | 
  110 |   test.beforeAll(async ({ request }) => {
  111 |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  112 |     prisma = createTestPrisma();
  113 |     await prisma.bookingLink.deleteMany();
  114 |     await prisma.seatAllocation.deleteMany();
  115 |     await prisma.bookingPassenger.deleteMany();
  116 |     await prisma.bookingLeg.deleteMany();
  117 |     await prisma.booking.deleteMany();
  118 |     // Remove fixtures from earlier runs so repeated runs cannot duplicate search results.
  119 |     await prisma.company.deleteMany({ where: { name: { startsWith: 'Phase4 E2E ' } } });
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
  133 |     else outboundCompany = await prisma.company.update({ where: { id: outboundCompany.id }, data: { status: 'APPROVED', name: 'Maralink' } });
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
> 152 |     const outboundVehicle = await prisma.vehicle.create({
      |                                                  ^ PrismaClientKnownRequestError: 
  153 |       data: {
  154 |         companyId: outboundCompany.id,
  155 |         registrationNumber: 'P4E-001',
  156 |         capacity: 8,
  157 |         status: 'ACTIVE',
  158 |       },
  159 |     });
  160 |     const returnVehicle = await prisma.vehicle.create({
  161 |       data: {
  162 |         companyId: returnCompany.id,
  163 |         registrationNumber: 'P4E-002',
  164 |         capacity: 8,
  165 |         status: 'ACTIVE',
  166 |       },
  167 |     });
  168 | 
  169 |     const outboundRoute = await prisma.route.create({
  170 |       data: {
  171 |         companyId: outboundCompany.id,
  172 |         originLocationId: nairobi.id,
  173 |         destinationLocationId: kisumu.id,
  174 |         name: 'Phase4 E2E Nairobi - Eldoret - Kisumu',
  175 |         status: 'APPROVED',
  176 |         segmentSalesEnabled: true,
  177 |       },
  178 |     });
  179 |     await prisma.routeStop.createMany({
  180 |       data: [
  181 |         { routeId: outboundRoute.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  182 |         {
  183 |           routeId: outboundRoute.id,
  184 |           locationId: eldoret.id,
  185 |           sequence: 2,
  186 |           stopType: 'INTERMEDIATE',
  187 |         },
  188 |         { routeId: outboundRoute.id, locationId: kisumu.id, sequence: 3, stopType: 'DESTINATION' },
  189 |       ],
  190 |     });
  191 |     const returnRoute = await prisma.route.create({
  192 |       data: {
  193 |         companyId: returnCompany.id,
  194 |         originLocationId: kisumu.id,
  195 |         destinationLocationId: nairobi.id,
  196 |         name: 'Phase4 E2E Kisumu - Eldoret - Nairobi',
  197 |         status: 'APPROVED',
  198 |         segmentSalesEnabled: true,
  199 |       },
  200 |     });
  201 |     await prisma.routeStop.createMany({
  202 |       data: [
  203 |         { routeId: returnRoute.id, locationId: kisumu.id, sequence: 1, stopType: 'ORIGIN' },
  204 |         { routeId: returnRoute.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
  205 |         { routeId: returnRoute.id, locationId: nairobi.id, sequence: 3, stopType: 'DESTINATION' },
  206 |       ],
  207 |     });
  208 | 
  209 |     const makeFare = (
  210 |       companyId: string,
  211 |       routeId: string,
  212 |       from: string,
  213 |       to: string,
  214 |       amount: number,
  215 |     ) =>
  216 |       prisma.fare.create({
  217 |         data: {
  218 |           companyId,
  219 |           routeId,
  220 |           originLocationId: from,
  221 |           destinationLocationId: to,
  222 |           amount,
  223 |           currency: 'KES',
  224 |           status: 'APPROVED',
  225 |         },
  226 |       });
  227 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, kisumu.id, 1500);
  228 |     await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, eldoret.id, 600);
  229 |     await makeFare(outboundCompany.id, outboundRoute.id, eldoret.id, kisumu.id, 700);
  230 |     await makeFare(returnCompany.id, returnRoute.id, kisumu.id, nairobi.id, 1600);
  231 | 
  232 |     const tripOutbound = await prisma.trip.create({
  233 |       data: {
  234 |         companyId: outboundCompany.id,
  235 |         routeId: outboundRoute.id,
  236 |         vehicleId: outboundVehicle.id,
  237 |         seatLayoutId: outboundLayout.id,
  238 |         departureAt: new Date(`${SEARCH_DATE}T08:00:00.000Z`),
  239 |         status: 'PUBLISHED',
  240 |       },
  241 |     });
  242 |     await prisma.tripStop.createMany({
  243 |       data: [
  244 |         { tripId: tripOutbound.id, locationId: nairobi.id, sequence: 1 },
  245 |         { tripId: tripOutbound.id, locationId: eldoret.id, sequence: 2 },
  246 |         { tripId: tripOutbound.id, locationId: kisumu.id, sequence: 3 },
  247 |       ],
  248 |     });
  249 |     const tripReturn = await prisma.trip.create({
  250 |       data: {
  251 |         companyId: returnCompany.id,
  252 |         routeId: returnRoute.id,
```