export const LABEL_TEXT_LIMIT = 1200;

export function cleanLabelText(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function truncateText(value: string, limit = LABEL_TEXT_LIMIT): string {
  const cleaned = cleanLabelText(value);
  if (cleaned.length <= limit) return cleaned;

  const slice = cleaned.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > limit - 80 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}
