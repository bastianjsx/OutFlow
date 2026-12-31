// Emails name the same account in many ways: "OVO Cash", "TAHAPAN - 1234****56".
// Transactions need one short name for it. The first match wins.
const SOURCES: [name: string, words: RegExp][] = [
  ["OVO", /\bovo\b/i],
  ["GoPay", /\bgo-?pay\b/i],
  ["DANA", /\bdana\b/i],
  ["ShopeePay", /\bshopee ?pay\b/i],
  ["LinkAja", /\blink ?aja\b/i],
  ["GrabPay", /\bgrab ?pay\b/i],
  ["BCA", /\b(?:bca|tahapan)\b/i],
  ["Mandiri", /\b(?:mandiri|livin)\b/i],
  ["BRI", /\b(?:bri|brimo)\b/i],
  ["BNI", /\bbni\b/i],
  ["BSI", /\bbsi\b/i],
  ["CIMB Niaga", /\bcimb\b/i],
  ["Permata", /\bpermata\b/i],
  ["Jago", /\bjago\b/i],
  ["Jenius", /\bjenius\b/i],
  ["SeaBank", /\bseabank\b/i],
];
const BCA_SENDER = /@(?:[a-z0-9-]+\.)*bca\.co\.id$/i;

// Returns null when the email does not say it. An unknown name, such as "Visa **** 1111", stays.
export function findPaymentSource(paymentMethod: string | null, sender: string) {
  const known = paymentMethod && SOURCES.find(([, words]) => words.test(paymentMethod))?.[0];
  if (known) return known;
  // The bank writes about its own accounts, also when it only gives a number.
  return BCA_SENDER.test(sender) ? "BCA" : paymentMethod;
}
