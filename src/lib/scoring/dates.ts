const MONTHS: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function make(year: number, month: number, day: number): Date | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? date : null;
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

/**
 * A date as printed on an Indian document, or null when it isn't clear.
 * Numbers are read day first (05/01/2025 = 5 January), as Indian documents
 * write them; year-first ISO dates are read as such. "Jul 2023" alone counts
 * as the last day of that month (validity runs to its end).
 */
export function parseDate(text: string): Date | null {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ");

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (m) return make(Number(m[1]), Number(m[2]), Number(m[3]));

  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(t);
  if (m) return make(fullYear(m[3] ?? ""), Number(m[2]), Number(m[1]));

  m = /^(\d{1,2})[-/. ]?([a-z]+)\.?[-/. ]?(\d{2}|\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS[(m[2] ?? "").slice(0, 3)];
    return month ? make(fullYear(m[3] ?? ""), month, Number(m[1])) : null;
  }

  m = /^([a-z]+)\.? (\d{1,2}) (\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS[(m[1] ?? "").slice(0, 3)];
    return month ? make(Number(m[3]), month, Number(m[2])) : null;
  }

  m = /^([a-z]+)\.?[-/ ](\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS[(m[1] ?? "").slice(0, 3)];
    return month ? new Date(Date.UTC(Number(m[2]), month, 0)) : null;
  }
  return null;
}
