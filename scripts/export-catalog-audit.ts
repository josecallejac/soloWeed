import { prisma } from "../src/lib/prisma";
import { CATALOG_AUDIT_LATEST_DIR } from "../src/lib/catalog-audit-paths";
import { exportCatalogAudit } from "../src/lib/export-catalog-audit";

export {
  exportCatalogAudit,
  getCoverageCounts,
  getSpreadPct,
  toCsv,
  type CoverageCounts,
  type ExportCatalogAuditOptions,
} from "../src/lib/export-catalog-audit";

async function main() {
  const result = await exportCatalogAudit();

  console.log(`Catalog audit exported to ${result.runDir}`);
  console.log(`Latest report updated at ${CATALOG_AUDIT_LATEST_DIR}`);
}

if (process.argv[1]?.endsWith("export-catalog-audit.ts")) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
