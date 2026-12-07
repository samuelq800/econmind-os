import type { Change } from "@/lib/supabase/season1-world-administration";

const columns = new Set([
  "action",
  "user",
  "team",
  "target",
  "country",
  "office",
  "name",
  "value",
  "reference",
  "description",
  "language",
  "recruitment",
  "style",
  "application",
  "field",
]);

export function parseWorldAdministrationCsv(input: string): Change[] {
  if (input.length > 120000) throw new Error("The CSV is larger than 120 KB.");
  const lines: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let quoteClosed = false;
  const finishCell = () => {
    cells.push(cell.trim());
    cell = "";
    quoteClosed = false;
  };
  const finishRow = () => {
    finishCell();
    if (cells.some(Boolean)) lines.push(cells);
    cells = [];
  };
  for (let i = input.charCodeAt(0) === 0xfeff ? 1 : 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        quoteClosed = true;
      } else cell += char;
    } else if (char === ",") finishCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      finishRow();
    } else if (char === '"' && !cell && !quoteClosed) quoted = true;
    else if (char === '"' || quoteClosed)
      throw new Error(`Invalid quoting on CSV record ${lines.length + 1}.`);
    else cell += char;
  }
  if (quoted) throw new Error("A quoted CSV field was left open.");
  finishRow();
  const headers = lines.shift() ?? [];
  if (
    !headers.includes("action") ||
    new Set(headers).size !== headers.length ||
    headers.some((col) => !columns.has(col))
  )
    throw new Error(
      "Use the template column names and include the action column once.",
    );
  if (lines.length < 1 || lines.length > 100)
    throw new Error("Include between 1 and 100 changes per file.");
  const keys = new Set<string>();
  return lines.map((values, position) => {
    if (values.length !== headers.length)
      throw new Error(
        `CSV record ${position + 2} has the wrong number of columns.`,
      );
    const fields = Object.fromEntries(
      headers
        .map((key, index) => [key, values[index]])
        .filter(([, value]) => value !== ""),
    );
    if (!fields.action)
      throw new Error(`CSV record ${position + 2} needs an action.`);
    const key = JSON.stringify(fields);
    if (keys.has(key))
      throw new Error(`CSV record ${position + 2} repeats an earlier change.`);
    keys.add(key);
    return fields as Change;
  });
}

export function worldAdministrationCsv(
  records: readonly (readonly (string | number | boolean | null)[])[],
) {
  return records
    .map((row) =>
      row
        .map((value) => {
          const text = value === null ? "" : String(value);
          // Neutralize spreadsheet formula expressions in user-supplied display fields.
          const safe =
            typeof value === "string" && /^[\s]*[=+@\-\t\r]/.test(text)
              ? "'" + text
              : text;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
}
