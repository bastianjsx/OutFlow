const MONTHS = [
  "jan(?:uary|uari)?", "feb(?:ruary|ruari)?", "mar(?:ch|et)?", "apr(?:il)?", "may|mei",
  "june?|juni", "july?|juli", "aug(?:ust)?|agu(?:stus)?|agt|ags", "sep(?:t|tember)?",
  "oct(?:ober)?|okt(?:ober)?", "nov(?:ember)?", "dec(?:ember)?|des(?:ember)?",
];
const MONTH = `(${MONTHS.join("|")})\\.?`;
const YEAR = String.raw`(\d{4}|\d{2})(?![\d:])`;

const ISO = /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g; // 2026-12-30
const DAY_FIRST = new RegExp(String.raw`(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[ -]${MONTH},?[ -]${YEAR}`, "gi"); // 30 Desember 2026
const MONTH_FIRST = new RegExp(String.raw`\b${MONTH} (\d{1,2})(?:st|nd|rd|th)?,? ${YEAR}`, "gi"); // December 30, 2026
const NUMERIC = /(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-]|\.\d)/g; // 30/12/2026

// "readings" has two dates when we cannot know which number is the month, as in 03/04/2026.
export type FoundDate = { readings: string[] };

export function findDates(text: string, isDayFirst: boolean): FoundDate[] {
  const found: FoundDate[] = [];
  const add = (...dates: (string | null)[]) => {
    const readings = [...new Set(dates.filter((date) => date !== null))];
    if (readings.length > 0) found.push({ readings });
  };

  for (const [, y, m, d] of text.matchAll(ISO)) add(toDate(y, Number(m), d));
  for (const [, d, m, y] of text.matchAll(DAY_FIRST)) add(toDate(y, monthNumber(m), d));
  for (const [, m, d, y] of text.matchAll(MONTH_FIRST)) add(toDate(y, monthNumber(m), d));
  for (const [, a, , b, y] of text.matchAll(NUMERIC)) {
    const dayFirst = toDate(y, Number(b), a);
    if (isDayFirst && dayFirst) add(dayFirst);
    else add(dayFirst, toDate(y, Number(a), b));
  }
  return found;
}

function monthNumber(name: string) {
  return MONTHS.findIndex((month) => new RegExp(`^(?:${month})$`, "i").test(name)) + 1;
}

// Returns null for dates that do not exist, such as 30 February.
function toDate(year: string, month: number, day: string) {
  const fullYear = year.length === 2 ? 2000 + Number(year) : Number(year);
  const date = new Date(Date.UTC(fullYear, month - 1, Number(day)));
  if (fullYear < 2000 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== Number(day)) return null;
  return date.toISOString().slice(0, 10);
}
