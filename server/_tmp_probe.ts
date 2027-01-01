import { prisma } from './src/lib/prisma';
import { resolveRoleAndPermissions } from './src/lib/auth.service';
(async () => {
  const grant = await resolveRoleAndPermissions('ADMINISTRATOR');
  console.log(JSON.stringify(grant));
  await prisma.$disconnect();
})().catch((e)=>{console.error(e); process.exit(1);});
