/** A stored UTC timestamp in the reader's locale. */
export function formatDate(value: string): string {
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
