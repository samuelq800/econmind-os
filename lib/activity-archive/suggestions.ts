// This is a personal filing date. It does not verify when an event took place.
export function localArchiveDate(now: Date) {
  const two = (n: number) => String(n).padStart(2, "0");
  return [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join(
    "-",
  );
}

// Only accepted files reach the editor. Preserve a typed title on later picks.
export function suggestedTitle(name?: string) {
  if (!name) return "";
  const stem = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  // Match the input's UTF-16 limit without leaving half a surrogate pair.
  return (
    stem
      .slice(0, 150)
      .replace(/[\uD800-\uDBFF]$/, "")
      .trimEnd() || "Activity"
  );
}
