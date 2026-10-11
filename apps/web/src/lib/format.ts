const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });

export function formatDate(date: Date): string {
  return dateFormat.format(date);
}
