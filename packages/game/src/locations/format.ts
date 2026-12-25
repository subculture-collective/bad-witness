/** JSON with one item per line where it fits, so a change to a location reads well in a diff. */
export function format(value: unknown, indent = ""): string {
  const line = JSON.stringify(value);
  if (line.length + indent.length <= 140 || typeof value !== "object" || value === null) return line;
  const deeper = `${indent}  `;
  const rows = Array.isArray(value)
    ? value.map((v) => deeper + format(v, deeper))
    : Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${deeper}${JSON.stringify(k)}: ${format(v, deeper)}`);
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  return `${open}\n${rows.join(",\n")}\n${indent}${close}`;
}
