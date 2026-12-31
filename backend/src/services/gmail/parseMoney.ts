export type Money = { amount: string; currency: string | null; isAmbiguousSymbol: boolean };

const CURRENCIES: Record<string, string> = {
  RP: "IDR", "US$": "USD", "S$": "SGD", "A$": "AUD", RM: "MYR", "€": "EUR", "£": "GBP",
};
const CODES = "IDR|USD|SGD|AUD|EUR|GBP|MYR|JPY|CNY|THB|KRW|HKD|INR|PHP|VND";
// These symbols are used by more than one country, so they do not tell us the currency.
const AMBIGUOUS_SYMBOLS = ["$", "¥"];

export const CURRENCY_SYMBOL = String.raw`(?<![A-Za-z])(?:${CODES}|Rp\.?|US\$|S\$|A\$|RM)|(?<![A-Za-z])\$|[€£¥]`;
const NUMBER = String.raw`\d{1,15}(?:[.,]\d{1,15}){0,5}`;
// "35rb" and "2jt" are short forms for thousands and millions. We do not read those.
const END = String.raw`(?![\d%]|[.,]\d|\s?(?:rb|ribu|jt|juta|k)\b)`;

const MONEY = new RegExp(
  String.raw`(?<![-−]\s?)(?:(${CURRENCY_SYMBOL})\s?(${NUMBER})${END}|(?<![\d.,])(${NUMBER})\s?(${CODES})\b)`,
  "gi",
);
const BARE_NUMBER = new RegExp(`^(${NUMBER})(?:,-)?$`);

// Steam writes "Rp 149 999". Only for rupiah, which has no small amounts such as "Rp 149".
const SPACED_RUPIAH = /(?<![A-Za-z])((?:Rp\.?|IDR)\s?\d{1,3})((?: \d{3})+)(?!\d)/gi;

export function findMoney(text: string): Money[] {
  const usual = text.replace(SPACED_RUPIAH, (_, start: string, rest: string) => start + rest.replaceAll(" ", "."));
  return [...usual.matchAll(MONEY)].flatMap((match): Money[] => {
    const symbol = (match[1] ?? match[4]).toUpperCase().replace(/\.$/, "");
    const amount = parseNumber(match[2] ?? match[3]);
    if (!amount) return [];
    if (AMBIGUOUS_SYMBOLS.includes(symbol)) return [{ amount, currency: null, isAmbiguousSymbol: true }];
    return [{ amount, currency: CURRENCIES[symbol] ?? symbol, isAmbiguousSymbol: false }];
  });
}

// For "Total: 35.000", where the text after the label is only a number.
export function parseBareNumber(text: string): Money | null {
  const match = BARE_NUMBER.exec(text.trim());
  const amount = match && parseNumber(match[1]);
  return amount ? { amount, currency: null, isAmbiguousSymbol: false } : null;
}

// Reads "35.000", "35,000.00", "35.000,00" and "35.5". Returns null when it makes no sense.
export function parseNumber(text: string): string | null {
  const separators = text.replace(/\d/g, "");
  const last = separators.at(-1);
  let whole = text;
  let decimals = "";

  if (last) {
    const position = text.lastIndexOf(last);
    const after = text.slice(position + 1);
    const appearsOnce = separators.indexOf(last) === separators.length - 1;
    // One or two digits after the last separator are decimals. Three are thousands.
    if (appearsOnce && after.length <= 2) {
      whole = text.slice(0, position);
      decimals = after;
    }
    // What is left must be groups of three with one kind of separator: 1.234.567
    if (/[.,]/.test(whole) && !/^\d{1,3}(?:\.\d{3})+$|^\d{1,3}(?:,\d{3})+$/.test(whole)) return null;
  }

  whole = whole.replace(/[.,]/g, "").replace(/^0+(?=\d)/, "");
  decimals = decimals.replace(/0+$/, "");
  return decimals ? `${whole}.${decimals}` : whole;
}
