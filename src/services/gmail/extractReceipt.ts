import type { Category } from "../../generated/prisma/client.js";
import type { DecodedEmail } from "./decodeMessage.js";
import { findDates } from "./parseDate.js";
import { CURRENCY_SYMBOL, findMoney, parseBareNumber, type Money } from "./parseMoney.js";
import type { ExtractedReceipt, ReceiptExtractor, ReceiptItem, ReviewFlag, SkipReason } from "./receiptTypes.js";

const MAX_LINE_LENGTH = 500; // keeps the regular expressions fast on strange emails

// Finds receipt data with rules and regular expressions, in English and Indonesian.
export const ruleExtractor: ReceiptExtractor = {
  async extract(email) {
    const lines = email.text.split("\n").map((line) => line.slice(0, MAX_LINE_LENGTH));
    const text = lines.join("\n");
    const total = findTotal(lines, text);
    const date = findDate(lines, text, email.receivedAt);
    const items = findItems(lines);
    const merchant = findMerchant(lines, email.subject);
    const description =
      items?.map((item) => item.name).join(", ") ??
      valueAfter(lines, /^(?:item|items|description|product|produk|barang|deskripsi|keterangan|layanan)$/i);

    return {
      merchant,
      description,
      amount: total.amount,
      currency: total.currency,
      date: date.value,
      category: findCategory([merchant ?? email.senderName, description, email.subject]),
      transactionRef: findReference(lines),
      paymentMethod: valueAfter(
        lines,
        /^(?:payment method|metode pembayaran|cara pembayaran|paid with|paid using|dibayar dengan|pembayaran via)$/i,
      ),
      items,
      flags: [...total.flags, ...date.flags],
      skipReason: findSkipReason(email, text, total.amount !== null || total.flags.length > 0),
    };
  },
};

// ---------- Labels ----------

// Splits "Total: Rp 35.000" or a table row "Total<tab>Rp 35.000" into label and value.
function splitLabel(line: string): [label: string, value: string] | null {
  const match = /^([^:\t]{1,60})[:\t]\s*(.*)$/.exec(line);
  return match ? [match[1].trim(), match[2].trim()] : null;
}

// Finds the value for a label, on the same line or on the next one.
function valueAfter(lines: string[], label: RegExp, isValid = (_value: string) => true) {
  for (const [index, line] of lines.entries()) {
    const parts = splitLabel(line) ?? [line, ""];
    if (!label.test(parts[0])) continue;
    // Without ":" or a tab, a line that is only the label must be followed by the value.
    const next = lines[index + 1] ?? "";
    const value = parts[1] || (/[:\t]/.test(next) ? "" : next);
    const firstCell = value.split("\t")[0].trim();
    if (firstCell && isValid(firstCell)) return firstCell;
  }
  return null;
}

// ---------- Total ----------

// Best label first. "Total paid" is a better answer than "Total" when both are in the email.
const TOTAL_LABELS = [
  /\b(?:grand total|total paid|amount paid|you paid|total charged|amount charged|total (?:di)?bayar|total pembayaran|total dibayarkan|jumlah (?:yang )?(?:di)?bayar(?:kan)?|jumlah pembayaran|nominal pembayaran)\b/i,
  /\b(?:order total|invoice total|total amount|total payment|payment amount|total tagihan|total transaksi|nominal transaksi|total pesanan|total belanja|total due)\b/i,
  /^total\b/i,
];
const NOT_A_TOTAL =
  /sub-?\s?total|\b(?:tax(?:es)?|pajak|ppn|vat|gst|discount|diskon|potongan|hemat|sav(?:ed|ings?)|items?|barang|produk|harga|qty|quantity|ongkir|ongkos|shipping|delivery|points?|poin|before|sebelum|kembalian|change|refund|saldo|balance|cashback|tips?|fees?|biaya)\b/i;

type Total = { amount: string | null; currency: string | null; flags: ReviewFlag[] };

function findTotal(lines: string[], text: string): Total {
  for (const label of TOTAL_LABELS) {
    const found = lines.flatMap((line, index) => moneyAfterLabel(label, line, lines[index + 1] ?? ""));
    const amounts = new Set(found.map((money) => `${money.amount} ${money.currency}`));
    if (amounts.size === 0) continue;
    // Two different "final" totals: we cannot know which one is right.
    if (amounts.size > 1) return { amount: null, currency: null, flags: ["AMBIGUOUS_TOTAL"] };
    return { amount: found[0].amount, ...findCurrency(found[0], text) };
  }
  return { amount: null, currency: null, flags: [] };
}

function moneyAfterLabel(label: RegExp, line: string, nextLine: string): Money[] {
  const match = label.exec(line);
  if (!match) return [];
  const rest = line.slice(match.index + match[0].length);
  // Check the words of the label itself, so "Total discount: $5" is not a total.
  const words = line.slice(0, match.index) + rest.split(/[:\t\d]/)[0];
  if (NOT_A_TOTAL.test(words)) return [];

  const sameLine = readMoney(rest);
  if (sameLine.length > 0) return sameLine;
  return /\d/.test(rest) || /^[^\d]*[a-z]{4}/i.test(nextLine) ? [] : readMoney(nextLine);
}

function readMoney(text: string): Money[] {
  const money = findMoney(text);
  if (money.length > 0) return money;
  const bare = parseBareNumber(text.replace(/^[\s:=]+/, ""));
  return bare ? [bare] : [];
}

function findCurrency(total: Money, text: string): Pick<Total, "currency" | "flags"> {
  if (total.currency) return { currency: total.currency, flags: [] };

  // Another place in the email can make it clear, such as "All prices are in USD".
  const words = text.match(/\b(?:USD|SGD|AUD|IDR|MYR|EUR|GBP|JPY|CNY|HKD)\b/g) ?? [];
  const known = new Set([...words, ...findMoney(text).flatMap((money) => money.currency ?? [])]);
  const possible = [...known].filter(
    (currency) => !total.isAmbiguousSymbol || /^(?:USD|SGD|AUD|HKD|JPY|CNY)$/.test(currency),
  );
  if (possible.length === 1) return { currency: possible[0], flags: [] };
  return { currency: null, flags: total.isAmbiguousSymbol ? ["AMBIGUOUS_CURRENCY"] : [] };
}

// ---------- Date ----------

const DATE_LABEL =
  /\b(?:date|tanggal|tgl|waktu|paid on|ordered on|purchased on|dibayar pada|hari)\b/i;
const NOT_THE_DATE =
  /\b(?:due|jatuh tempo|deliver\w*|estimat\w*|estimasi|expir\w*|valid|berlaku|check-?(?:in|out)|departure|keberangkatan|arrival|return|pengiriman|birth|lahir|next|berikutnya|renew\w*|sebelum|before|until|hingga|sampai)\b/i;

function findDate(lines: string[], text: string, receivedAt: Date) {
  const isIndonesian =
    (text.match(/\b(?:tanggal|pembayaran|pesanan|terima kasih|anda|dengan|metode|jumlah|Rp|IDR)\b/gi) ?? [])
      .length >= 2;
  const usable = lines
    .map((line, index) => ({ line, next: lines[index + 1] ?? "" }))
    .filter(({ line }) => !NOT_THE_DATE.test(line));

  const labelled = usable
    .filter(({ line }) => DATE_LABEL.test(line))
    .flatMap(({ line, next }) => {
      const sameLine = findDates(line, isIndonesian);
      return sameLine.length > 0 ? sameLine : findDates(next, isIndonesian);
    });
  const found = labelled.length > 0 ? labelled : usable.flatMap(({ line }) => findDates(line, isIndonesian));

  const different = new Set(found.map((date) => date.readings.join()));
  if (different.size === 0) return { value: null, flags: [] as ReviewFlag[] };
  const readings = [...new Set(found.flatMap((date) => date.readings))];
  if (readings.length === 1) return { value: readings[0], flags: [] as ReviewFlag[] };

  // Suggest the date closest to when the email arrived, and let the user check it.
  const distance = (date: string) => Math.abs(new Date(date).getTime() - receivedAt.getTime());
  const [closest] = readings.sort((a, b) => distance(a) - distance(b));
  return { value: closest, flags: ["AMBIGUOUS_DATE"] as ReviewFlag[] };
}

// ---------- Merchant ----------

const MERCHANT_LABEL =
  /^(?:merchant|merchant name|nama merchant|store|store name|toko|nama toko|penjual|seller|sold by|restaurant|restoran|outlet|paid to|dibayar ke|penerima)$/i;
const SUBJECT_MERCHANT = [
  /\b(?:receipt|invoice|order confirmation|payment confirmation|purchase|order)\b.*?\b(?:from|at)\s+(.+)$/i,
  /\b(?:struk|invoice|faktur|bukti pembayaran|konfirmasi pembayaran|pembelian|pesanan)\b.*?\b(?:dari|di|ke|kepada)\s+(.+)$/i,
  /\byour\s+(.+?)\s+(?:e-?)?(?:receipt|invoice|order confirmation|payment confirmation)\b/i,
];
const NOT_A_MERCHANT =
  /^(?:your|the|an?|my|recent|latest|new|digital|monthly|online|order|payment|purchase|transaction|trip|tax|sales|e|kami|anda|us)$/i;

function findMerchant(lines: string[], subject: string) {
  const labelled = valueAfter(
    lines.filter((line) => /[:\t]/.test(line)),
    MERCHANT_LABEL,
  );
  if (labelled) return labelled;

  for (const pattern of SUBJECT_MERCHANT) {
    const name = pattern
      .exec(subject)?.[1]
      .replace(/\s*(?:[#([|]|\s[-–—]\s|\b(?:no|nomor|on|pada|tanggal)\b\.?\s).*$/i, "")
      .replace(/[\s.,!:]+$/, "");
    if (name && !NOT_A_MERCHANT.test(name) && !/^\d/.test(name)) return name;
  }
  return null;
}

// ---------- Items and reference ----------

const NOT_AN_ITEM =
  /total|tax|pajak|ppn|vat|discount|diskon|shipping|ongkir|delivery|biaya|fee|bayar|paid|payment|tip\b|voucher|promo|cash|kembali|change|balance|saldo|refund/i;
const PRICE = `(?<price>(?:${CURRENCY_SYMBOL}).*)`;
const ITEM_PATTERNS = [
  new RegExp(String.raw`^(?<quantity>\d{1,3})\s?x\s+(?<name>[^\t]{2,80}?)[\t ]+${PRICE}$`, "i"), // 2 x Coffee Rp 70.000
  new RegExp(String.raw`^(?<name>[^\t]{2,80}?)\s+x\s?(?<quantity>\d{1,3})[\t ]+${PRICE}$`, "i"), // Coffee x2 Rp 70.000
  /^(?<name>[^\t]{2,80})\t(?<quantity>\d{1,3})x?\t(?<price>\S.*)$/i, // Coffee <tab> 2 <tab> Rp 70.000
];

function findItems(lines: string[]): ReceiptItem[] | null {
  const items: ReceiptItem[] = [];
  for (const line of lines) {
    const groups = ITEM_PATTERNS.map((pattern) => pattern.exec(line)?.groups).find(Boolean);
    if (!groups || NOT_AN_ITEM.test(groups.name)) continue;
    const prices = findMoney(groups.price);
    // With two prices on the line we do not know which is per piece, so leave it empty.
    if (prices.length === 0) continue;
    const price = prices.length === 1 ? Number(prices[0].amount) : null;
    items.push({ name: groups.name.trim(), quantity: Number(groups.quantity), price });
  }
  return items.length > 0 ? items.slice(0, 50) : null;
}

const REFERENCE_LABEL =
  /^(?:(?:order|invoice|receipt|transaction|payment|booking|reference|ref)\s?(?:number|no\.?|id|#|code|ref(?:erence)?)|order|invoice|reference|(?:no\.?|nomor|kode|id)\s(?:pesanan|transaksi|invoice|faktur|referensi|struk|order|booking|pembayaran))$/i;
const REFERENCE = /^#?([A-Z0-9][A-Z0-9/_.-]{3,59})$/i;

function findReference(lines: string[]) {
  const isReference = (value: string) => REFERENCE.test(value) && /\d/.test(value) && !/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(value);
  const labelled = valueAfter(lines, REFERENCE_LABEL, isReference);
  if (labelled) return REFERENCE.exec(labelled)?.[1] ?? null;

  for (const line of lines) {
    const value = /\b(?:order|invoice|receipt|pesanan|transaksi)\s?(?:no\.?\s?|number\s)?#\s?([A-Z0-9][A-Z0-9/_-]{3,59})/i.exec(line)?.[1];
    if (value && isReference(value)) return value;
  }
  return null;
}

// ---------- Category ----------

const CATEGORY_WORDS: Partial<Record<Category, RegExp>> = {
  FOOD_BEVERAGE:
    /\b(?:starbucks|mcdonald'?s?|kfc|burger|pizza|coffee|kopi|cafe|café|restaurants?|restoran|resto|warung|bakery|bakso|nasi|ayam|sushi|gofood|grabfood|shopeefood|foodpanda|ubereats|doordash|americano|latte|makan(?:an)?|lunch|dinner)\b/i,
  TRANSPORTATION:
    /\b(?:uber|lyft|taxi|taksi|bluebird|gocar|goride|grabcar|grabbike|maxim|mrt|lrt|transjakarta|parking|parkir|toll|tol|pertamina|shell|bensin|fuel|trip with)\b/i,
  SHOPPING:
    /\b(?:amazon|tokopedia|shopee|lazada|blibli|zalora|uniqlo|h&m|ikea|ebay|etsy|indomaret|alfamart|supermarket)\b/i,
  ENTERTAINMENT:
    /\b(?:netflix|spotify|steam|disney|hbo|vidio|youtube premium|playstation|nintendo|xxi|cgv|cinema|bioskop|concert|konser|games?)\b/i,
  BILLS_UTILITIES:
    /\b(?:pln|electricity|listrik|pdam|water bill|internet|indihome|telkomsel|xl axiata|indosat|pulsa|bpjs|insurance|asuransi|google one|icloud)\b/i,
  HEALTHCARE:
    /\b(?:pharmacy|apotek|apotik|clinic|klinik|hospital|rumah sakit|halodoc|alodokter|doctor|dokter|dental|obat|medicine)\b/i,
  EDUCATION:
    /\b(?:udemy|coursera|skillshare|ruangguru|duolingo|course|kursus|tuition|spp|university|universitas|school|sekolah|gramedia)\b/i,
  TRAVEL:
    /\b(?:traveloka|tiket\.com|airbnb|booking\.com|agoda|hotel|flight|penerbangan|airlines?|airasia|garuda|citilink|kereta|kai access)\b/i,
};

// Looks at the merchant first, then the description, then the subject.
function findCategory(texts: (string | null)[]): Category | null {
  for (const text of texts) {
    const matches = Object.entries(CATEGORY_WORDS).filter(([, words]) => text && words.test(text));
    if (matches.length === 1) return matches[0][0] as Category;
    if (matches.length > 1) return null; // more than one fits, so let the user decide
  }
  return null;
}

// ---------- Emails that are not completed purchases ----------

const SKIP_RULES: { reason: SkipReason; subject: RegExp; text?: RegExp }[] = [
  {
    reason: "REFUND",
    subject: /\brefund(?:ed)?\b|pengembalian dana|dana dikembalikan/i,
    text: /\b(?:your refund (?:has been|was|of)|we(?:'ve| have) refunded|refund (?:has been |was )?(?:issued|processed))\b|pengembalian dana (?:anda )?(?:telah|sudah|berhasil)/i,
  },
  {
    reason: "PAYMENT_FAILED",
    subject: /\b(?:payment|transaction|card)\b.*\b(?:failed|declined|unsuccessful)\b|(?:pembayaran|transaksi)\b.*\b(?:gagal|ditolak|tidak berhasil)\b/i,
    text: /\b(?:your payment (?:has )?(?:failed|was declined|was unsuccessful|could not be processed)|pembayaran (?:anda )?(?:gagal|ditolak|tidak berhasil))\b/i,
  },
  {
    reason: "CANCELLED",
    subject: /\bcancel(?:l?ed|lation)\b|\b(?:dibatalkan|pembatalan)\b/i,
    text: /\b(?:your )?(?:order|booking|payment) (?:has been|was) cancell?ed\b|\b(?:pesanan|pembayaran|transaksi) (?:anda )?(?:telah |sudah )?dibatalkan\b/i,
  },
  {
    reason: "PAYMENT_PENDING",
    subject: /\b(?:awaiting payment|payment (?:is )?(?:due|pending|reminder)|unpaid)\b|\b(?:menunggu|selesaikan|segera|tagihan belum) (?:pembayaran|dibayar)\b/i,
    text: /\b(?:awaiting (?:your )?payment|menunggu pembayaran|selesaikan pembayaran)\b/i,
  },
  {
    reason: "SHIPPING_UPDATE",
    subject: /\b(?:has shipped|shipped|out for delivery|shipping (?:update|confirmation)|has been delivered)\b|\b(?:telah|sedang|sudah|dalam) (?:dikirim|pengiriman|diantar)\b/i,
  },
];
const PROMOTION = /\b\d{1,2}\s?% (?:off|discount)\b|\b(?:diskon|promo|voucher|flash sale|special offer|penawaran)\b/i;

function findSkipReason(email: DecodedEmail, text: string, hasTotal: boolean): SkipReason | null {
  for (const rule of SKIP_RULES) {
    if (rule.subject.test(email.subject) || rule.text?.test(text)) return rule.reason;
  }
  // A real receipt can mention a promo, so only skip when there is no total.
  return !hasTotal && PROMOTION.test(email.subject) ? "PROMOTION" : null;
}
