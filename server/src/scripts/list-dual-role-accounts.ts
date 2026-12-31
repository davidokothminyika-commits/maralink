import { prisma } from '../lib/prisma';

async function main() {
  const users = await prisma.user.findMany({
    where: { staffAssignments: { some: { active: true } } },
    include: {
      staffAssignments: { where: { active: true }, include: { role: true, company: true } },
    },
  });
  const dual = users.filter((u) => {
    const roles = u.staffAssignments.map((a) => a.role?.name);
    return roles.includes('MARALINK_ADMIN') && roles.some((r) => r && r !== 'MARALINK_ADMIN');
  });
  if (dual.length === 0) {
    console.log('No existing accounts are both MARALINK_ADMIN and operator staff.');
  } else {
    console.log(`Found ${dual.length} dual-role account(s) (NOT changed):`);
    for (const u of dual) {
      console.log(
        JSON.stringify({
          userId: u.id,
          phone: u.phone,
          roles: u.staffAssignments.map((a) => ({
            role: a.role?.name,
            companyId: a.companyId,
            company: a.company?.name,
          })),
        }),
      );
    }
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
