// Enumeramos tests/*.test.ts y los pasamos explícitos a tsx para controlar
// qué suites de integración con PostgreSQL se omiten por defecto.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const integrationFiles = new Set([
  "m2-catalog-stress.test.ts",
  "m4-challenger-final-2.test.ts",
  "scrape-persistence.integration.test.ts",
  "curation-persistence.integration.test.ts",
]);

const includeIntegration = process.env.INTEGRATION_TESTS === "1" || process.argv.includes("--integration");
const files = readdirSync("tests")
  .filter((f) => f.endsWith(".test.ts"))
  .filter((f) => includeIntegration || !integrationFiles.has(f))
  .map((f) => `tests/${f}`);

if (files.length === 0) {
  console.error("No se encontraron tests/*.test.ts");
  process.exit(1);
}

if (!includeIntegration) {
  console.log("Pruebas de integración con PostgreSQL omitidas. Usa npm run test:integration para ejecutarlas.");
}

const require = createRequire(import.meta.url);
const tsxCliPath = require.resolve("tsx/cli");

const result = spawnSync(process.execPath, [tsxCliPath, "--test", ...files], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
