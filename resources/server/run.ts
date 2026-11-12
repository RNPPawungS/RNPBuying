import { readFileSync } from "node:fs";
import { applyOperation, RuleError } from "./rules";

// PostgreSQL jsonb can reorder object keys. Compare stored snapshots and retries
// in a consistent order while preserving array order and JSON value types.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, child]) => [key, canonical(child)]));
  }
  return value;
}

const input = JSON.parse(readFileSync(0, "utf8"));
try {
  const result = applyOperation(canonical(input) as Parameters<typeof applyOperation>[0]);
  process.stdout.write(JSON.stringify(result));
} catch (error) {
  if (!(error instanceof RuleError)) throw error;
  process.stdout.write(JSON.stringify({error:error.message, status:error.status}));
}
