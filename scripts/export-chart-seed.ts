/**
 * يصدّر شجرة الحسابات v3 إلى JSON للمزامنة مع Firestore / Supabase.
 * التشغيل: npx tsx scripts/export-chart-seed.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chartOfAccountsSeed } from "../src/lib/chartOfAccounts.ts";

const root = join(import.meta.dirname ?? ".", "..");
const publicPath = join(root, "public", "chart-of-accounts-v3.json");
const seedDir = join(root, "seed-data", "chart_of_accounts");

mkdirSync(join(root, "public"), { recursive: true });
mkdirSync(seedDir, { recursive: true });

writeFileSync(publicPath, JSON.stringify(chartOfAccountsSeed, null, 2), "utf8");

for (const acc of chartOfAccountsSeed) {
  const docPath = join(seedDir, `${acc.code}.json`);
  writeFileSync(
    docPath,
    JSON.stringify(
      {
        code: acc.code,
        name: acc.name,
        nameEn: acc.nameEn,
        accountNumber: acc.code,
        type: acc.mainSection,
        mainSection: acc.mainSection,
        parentCode: acc.parentCode,
        nature: acc.nature,
        systemRole: acc.systemRole ?? null,
        balance: acc.balance,
        isActive: acc.isActive,
        schemaVersion: "numeric-v3",
      },
      null,
      2
    ),
    "utf8"
  );
}

console.log(`Exported ${chartOfAccountsSeed.length} accounts to:`);
console.log(`  ${publicPath}`);
console.log(`  ${seedDir}/`);
