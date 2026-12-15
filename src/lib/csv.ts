export function formatCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = typeof value === "number"
    ? raw
    : /^[=+\-@\t\r]/.test(raw)
      ? `'${raw}`
      : raw;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
