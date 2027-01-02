import type { Category } from "../../generated/prisma/client.js";
import type { DecodedEmail } from "./decodeMessage.js";
import { findDates } from "./parseDate.js";
import { CURRENCY_SYMBOL, findMoney, parseBareNumber, type Money } from "./parseMoney.js";
import type { ExtractedReceipt, ReceiptExtractor, ReceiptItem, ReviewFlag, SkipReason } from "./receiptTypes.js";

const MAX_LINE_LENGTH = 500; // keeps the regular expressions fast on strange emails

// Finds receipt data with rules and regular expressions, in English and Indonesian.
export const ruleExtractor: ReceiptExtractor = {
  async extract(email) {
    const lines = email.text
      .split("\n")
      // Some tables put the ":" in the second column: "Status<tab>: Successful"
      .map((line) => line.slice(0, MAX_LINE_LENGTH).replace(/\t ?:[ \t]*/, ": "));
    const text = lines.join("\n");
    const isGroupOrder = GROUP_ORDER.test(text);
    const total = isGroupOrder ? findFirstTotal(lines, text) : findTotal(lines, text);
    const date = findDate(lines, text, email.receivedAt);
    // The list has the food of everybody, and does not say which is yours.
    const items = isGroupOrder ? null : findItems(lines);
    const isIncome = INCOME_WORDS.test(`${email.subject}\n${text}`);
    const merchant =
      (isIncome ? valueAfter(lines, PAYER_LABEL) : null) ??
      findMerchant(lines, email.subject) ??
      (/^steam (?:support|store)$/i.test(email.senderName ?? "") ? "Steam" : null);
    const description =
      (isGroupOrder ? "Group order" : null) ??
      items?.map((item) => item.name).join(", ") ??
      valueAfter(lines, /^(?:item|items|description|product|produk|barang|deskripsi|keterangan|layanan)$/i, isNotTableHeader) ??
      findFirstTableItem(lines);

    return {
      merchant,
      description,
      amount: total.amount,
      currency: total.currency,
      date: date.value,
      category: isIncome
        ? "INCOME"
        : (findMoneyMove(lines, merchant, description, email.subject) ??
          findCategory([merchant ?? email.senderName, findService(lines), description, email.subject])),
      transactionRef: findReference(lines),
      paymentMethod: findPaymentMethod(lines),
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
    // When the label has no value, the value is on the next line, unless that is another label.
    const next = (lines[index + 1] ?? "").split("\t")[0];
    const value = parts[1] || (next.includes(":") ? "" : next);
    const firstCell = value.split("\t")[0].trim();
    if (firstCell && isValid(firstCell)) return firstCell;
  }
  return null;
}

// A table can start with "Description<tab>Qty<tab>Price". Those words are not a value.
const isNotTableHeader = (value: string) =>
  !/^(?:qty|quantity|price|amount|jumlah|harga|total|kuantitas)$/i.test(value);

// For a table with only "Item<tab>Price": the name is in the first cell below it.
function findFirstTableItem(lines: string[]) {
  const header = lines.findIndex((line) =>
    /^(?:items?|product|produk|description|deskripsi)\t(?:.*\t)?(?:price|harga|amount|jumlah)$/i.test(line),
  );
  return header < 0 ? null : (lines[header + 1] ?? "").split("\t")[0].trim() || null;
}

// ---------- Total ----------

// Best label first. "Total paid" is a better answer than "Total" when both are in the email.
const TOTAL_LABELS = [
  /\b(?:grand total|total paid|amount paid|you paid|total charged|amount charged|total (?:di)?bayar|total pembayaran|total dibayarkan|jumlah (?:yang )?(?:di)?bayar(?:kan)?|jumlah pembayaran|nominal pembayaran)\b/i,
  /\b(?:order total|invoice total|total amount|total payment|payment amount|total tagihan|total transaksi|nominal transaksi|total pesanan|total belanja|total due|transfer amount|(?:jumlah|nominal) transfer|top[ -]?up amount|(?:jumlah|nominal) top[ -]?up)\b/i,
  /^total\b/i,
];
const NOT_A_TOTAL =
  /sub-?\s?total|\b(?:tax(?:es)?|pajak|ppn|vat|gst|discount|diskon|potongan|hemat|sav(?:ed|ings?)|items?|barang|produk|harga|qty|quantity|ongkir|ongkos|shipping|delivery|points?|poin|before|sebelum|kembalian|change|refund|saldo|balance|cashback|tips?|fees?|biaya)\b/i;

type Total = { amount: string | null; currency: string | null; flags: ReviewFlag[] };

function findTotal(lines: string[], text: string): Total {
  for (const label of TOTAL_LABELS) {
    const found = lines.flatMap((line, index) => moneyAfterLabel(label, line, lines[index + 1] ?? ""));
    if (found.length === 0) continue;
    const amounts = new Set(found.map((money) => money.amount));
    // "Rp9.000" and later only "9.000" is the same total, so compare only the currencies we know.
    const currencies = new Set(found.flatMap((money) => money.currency ?? []));
    // Two different "final" totals: we cannot know which one is right.
    if (amounts.size > 1 || currencies.size > 1) {
      return { amount: null, currency: null, flags: ["AMBIGUOUS_TOTAL"] };
    }
    const clearest =
      found.find((money) => money.currency) ?? found.find((money) => money.isAmbiguousSymbol) ?? found[0];
    return { amount: clearest.amount, ...findCurrency(clearest, text) };
  }
  return { amount: null, currency: null, flags: [] };
}

// Friends order together, and each one gets an email. The first total is what you paid yourself.
// The totals below it are for the whole group.
const GROUP_ORDER = /\bgroup order\b|\bsemua orang membayar pesanan mereka\b/i;

function findFirstTotal(lines: string[], text: string): Total {
  for (const [index, line] of lines.entries()) {
    for (const label of TOTAL_LABELS) {
      const [money] = moneyAfterLabel(label, line, lines[index + 1] ?? "");
      if (money) return { amount: money.amount, ...findCurrency(money, text) };
    }
  }
  return { amount: null, currency: null, flags: [] };
}

function moneyAfterLabel(label: RegExp, line: string, nextLine: string): Money[] {
  const match = label.exec(line);
  if (!match) return [];
  // Leave out "(includes VAT of Rp 981)", which is not another total.
  const rest = line
    .slice(match.index + match[0].length)
    .replace(/\(\s*(?:incl|termasuk)[^)]*\)/gi, "");
  // Check the words of the label itself, so "Total discount: $5" is not a total.
  // "Total (incl. tax)" is a final total, so leave that part out.
  const words = (line.slice(0, match.index) + rest.split(/[:\t\d]/)[0]).replace(
    /\(?\b(?:incl|termasuk)[^)]*\)?/i,
    "",
  );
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
  /^(?:merchant|merchant name|nama merchant|store|store name|toko|nama toko|penjual|seller|sold by|restaurant|restoran|outlet|paid to|payment to|order(?:ed)? from|pesanan dari|dibayar ke|pembayaran ke|penerima|nama penerima|transfer to|beneficiary(?: name)?|recipient(?: name)?|company\/product name)$/i;
const SUBJECT_MERCHANT = [
  /\b(?:receipt|invoice|order confirmation|payment confirmation|purchase|order)\b.*?\b(?:from|at)\s+(.+)$/i,
  /\b(?:struk|invoice|faktur|bukti pembayaran|konfirmasi pembayaran|pembelian|pesanan)\b.*?\b(?:dari|di|ke|kepada)\s+(.+)$/i,
  /\byour\s+(steam)\s+purchase\b/i,
  /\bthank you for your (?:purchase|order|payment)\s+[-–—]\s+(.+)$/i,
  /\byour\s+(.+?)\s+(?:e-?)?(?:receipt|invoice|order confirmation|payment confirmation)\b/i,
];
const NOT_A_MERCHANT =
  /^(?:your|the|an?|my|recent|latest|new|digital|monthly|online|order|payment|purchase|transaction|trip|tax|sales|e|kami|anda|us)$/i;

function findMerchant(lines: string[], subject: string) {
  // Needs a ":" or a tab, because words such as "Toko" also appear in normal sentences.
  for (const [index, line] of lines.entries()) {
    if (!/[:\t]/.test(line)) continue;
    const labelled = valueAfter(lines.slice(index, index + 2), MERCHANT_LABEL);
    if (labelled) return labelled;
  }

  for (const pattern of SUBJECT_MERCHANT) {
    const name = pattern
      .exec(subject)?.[1]
      .replace(/\s*(?:[#([|]|\s[-–—]\s|\b(?:no|nomor|on|pada|tanggal)\b\.?\s).*$/i, "")
      .replace(/[\s.,!:]+$/, "")
      .replace(/\s+(?:order|payment|purchase)$/i, "");
    // "Receipt from Dec 15, 2026" has a date there, not a shop.
    if (name && findDates(name, false).length === 0 && !NOT_A_MERCHANT.test(name) && !/^\d/.test(name)) return name;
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
  /^(?:(?:order|invoice|receipt|transaction|payment|booking|reference|ref)\s?(?:number|no\.?|id|#|code|ref(?:erence)?)|order|invoice|reference|(?:pesanan|transaksi)\sid|(?:no\.?|nomor|kode|id)\s(?:pesanan|transaksi|invoice|faktur|referensi|struk|order|booking|pembayaran))$/i;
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

// ---------- Payment method ----------

const PAYMENT_LABEL =
  /^(?:payment method|metode pembayaran|cara pembayaran|paid with|paid using|dibayar dengan|pembayaran via|source of funds?|sumber dana)$/i;
// A wallet with an amount behind it, such as "OVO Cash : Rp 41.000"
const WALLET_LINE = /^((?:OVO|GoPay|DANA|ShopeePay|LinkAja|GrabPay|QRIS)\b[^:\t\d]{0,20}?) ?[:\t]/;

function findPaymentMethod(lines: string[]) {
  const labelled = valueAfter(lines, PAYMENT_LABEL);
  if (labelled) return labelled;
  const line = lines.find((text) => WALLET_LINE.test(text) && findMoney(text).length > 0);
  return (line && WALLET_LINE.exec(line)?.[1].trim()) || null;
}

// ---------- Category ----------

// ---------- Income, top-ups and transfers ----------

// Only when YOU received money. "We received your payment" is a normal purchase.
const INCOME_WORDS =
  /\byou(?:'ve| have)?(?: just)? received (?:an? )?(?:incoming )?(?:transfer|payment|money|funds|Rp|IDR)|\bincoming transfer\b|\b(?:transfer|dana|uang) masuk\b|\banda (?:telah |baru saja |sudah )?menerima (?:transfer|dana|uang|pembayaran)\b/i;
const PAYER_LABEL =
  /^(?:from|dari|sender|sender name|pengirim|nama pengirim|transfer from|transfer dari|received from|diterima dari)$/i;

const WALLET = "gopay|go-pay|ovo|dana|shopeepay|linkaja|e-?wallet|e-?money|flazz|brizzi|tapcash";
const WALLET_WORD = new RegExp(String.raw`\b(?:${WALLET})\b`, "i");
const TOP_UP_WORD = /\btop[ -]?up\b|\bisi (?:ulang )?saldo\b/i;
const ONLY_A_WALLET = new RegExp(String.raw`^(?:${WALLET})(?: (?:top[ -]?up|customer|wallet|indonesia))*$`, "i");

// Returns null for a normal purchase.
function findMoneyMove(
  lines: string[],
  merchant: string | null,
  description: string | null,
  subject: string,
): Category | null {
  const type = valueAfter(lines, /^(?:(?:transaction|transfer) type|(?:jenis|tipe) (?:transaksi|transfer))$/i);
  const texts = [type, merchant, description, subject].join("\n");
  // Both words are needed: "Top up Mobile Legends" is spending, "Top up GoPay" is not.
  if (TOP_UP_WORD.test(texts) && WALLET_WORD.test(texts)) return "TOP_UP";
  if (merchant && ONLY_A_WALLET.test(merchant)) return "TOP_UP";

  if (type && /\btransfer\b/i.test(type) && !/\bqr(?:is)?\b/i.test(type)) {
    if (/\bvirtual account\b/i.test(type) && merchant) {
      // Only here, because "Dana" can also be the name of a person.
      if (WALLET_WORD.test(merchant)) return "TOP_UP";
      // Shops also take payments through a virtual account. A shop we know is a purchase.
      if (findCategory([merchant])) return null;
    }
    return "TRANSFER";
  }

  // The email greets you by name. The same name as the receiver means it is your own account.
  const greeting = lines
    .map((line) => /^(?:hello|hi|dear|halo|hai|yth\.?)\s+([^,:\t]{3,60})/i.exec(line)?.[1])
    .find(Boolean);
  const letters = (name: string) => name.toUpperCase().replace(/[^A-Z]/g, "");
  const isTransfer = /\btransfer\b/i.test(subject);
  return isTransfer && greeting && merchant && letters(greeting) === letters(merchant) ? "TRANSFER" : null;
}

// Apps such as Grab sell both rides and food. This finds the part that says which one it was.
const SERVICE_LINE =
  /\b(?:enjoyed your (?:ride|trip)|enjoy(?:ed)? your (?:meal|food)|menikmati (?:makanan|perjalanan))\b/i;

function findService(lines: string[]) {
  return (
    valueAfter(lines, /^(?:jenis kendaraan|vehicle type|jenis layanan|service type)$/i) ??
    SERVICE_LINE.exec(lines.join(" "))?.[0] ??
    null
  );
}

  const CATEGORY_WORDS: Partial<Record<Category, RegExp>> = {
  FOOD_BEVERAGE:
    /\b(?:starbucks|mcdonald'?s?|kfc|burger|pizza|coffee|kopi|cafe|café|restaurants?|restoran|resto|warung|bakery|bakso|nasi|ayam|sushi|gofood|grabfood|shopeefood|foodpanda|ubereats|doordash|americano|latte|solaria|red ?dog|geprek|makan(?:an)?|meal|food|lunch|dinner)\b/i,
  TRANSPORTATION:
    /\b(?:uber|lyft|taxi|taksi|bluebird|gocar|goride|grabcar|grabbike|maxim|mrt|lrt|transjakarta|parking|parkir|toll|tol|pertamina|shell|bensin|fuel|trip with|your ride|your trip|perjalanan)\b/i,
  GROCERIES:
    /\b(?:indomaret|alfamart|alfamidi|lawson|circle[ -]?k|ck|family ?mart|fmi|super ?indo|hypermart|minimarket|supermarket)\b/i,
  SHOPPING:
    /\b(?:amazon|tokopedia|shopee|lazada|blibli|zalora|ebay|etsy|tiktok(?: ?shop)?)\b/i,
  ENTERTAINMENT:
    /\b(?:netflix|spotify|disney|hbo|vidio|youtube|xxi|cgv|cinema|bioskop|concert|konser|playstation|nintendo|xbox|epic games|riot games|garena|codashop|unipin|razer gold|mobile legends|free fire|pubg|valorant|roblox|genshin|hoyoverse|minecraft|gaming|games?)\b/i,
  // "Salon mobil" is a place that cleans cars.
  LIFESTYLE:
    /\b(?:uniqlo|h&m|zara|erigo|eiger|ikea|informa|miniso|barber ?(?:shop)?|salon(?! mobil)|pangkas rambut|potong rambut|haircut|gym|fitness|yoga|pilates|spa|massage|pijat|skincare|sociolla|watsons)\b/i,
  // "Cuci steam" and "steam motor" are places that wash vehicles.
  STEAM:
    /(?<!\b(?:cuci|motor|mobil|car wash)\b.*)\bsteam(?:powered|games)?\b(?!.*\b(?:cuci|motor|mobil|car wash)\b)/i,
  BILLS_UTILITIES:
    /\b(?:pln|electricity|listrik|pdam|water bill|internet (?:bill|service|plan)|(?:tagihan|paket) internet|indihome|telkomsel|xl axiata|indosat|pulsa|bpjs|insurance|asuransi|google one|icloud)\b/i,
  HEALTHCARE:
    /\b(?:pharmacy|apotek|apotik|clinic|klinik|hospital|rumah sakit|rs(?:ud|ia|up|pi)?|halodoc|alodokter|doctor|dokter|dental|obat|medicine)\b/i,
  EDUCATION:
    /\b(?:udemy|coursera|skillshare|ruangguru|duolingo|course|kursus|tuition|spp|university|universitas|school|sekolah|gramedia)\b/i,
  TRAVEL:
    /\b(?:traveloka|tiket\.com|airbnb|booking\.com|agoda|hotel|flight|penerbangan|airlines?|airasia|garuda|citilink|kereta|kai access)\b/i,
};

function matchCategories(text: string | null) {
  return Object.entries(CATEGORY_WORDS).flatMap(([category, words]) => {
    const position = text?.search(words) ?? -1;
    return position < 0 ? [] : [{ category: category as Category, position }];
  });
}

// Looks at the merchant first, then the description, then the subject.
export function findCategory([merchant, ...texts]: (string | null)[]): Category | null {
  // In a shop name the first word counts, because a location often follows: "KFC - Shell S Parman"
  const [first] = matchCategories(merchant).sort((a, b) => a.position - b.position);
  if (first) return first.category;

  for (const text of texts) {
    const matches = matchCategories(text);
    if (matches.length === 1) return matches[0].category;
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
    text: /\b(?:your payment (?:has )?(?:failed|was declined|was unsuccessful|could not be processed)|pembayaran (?:anda )?(?:gagal|ditolak|tidak berhasil))\b|^status ?: ?(?:failed|unsuccessful|declined|gagal|ditolak|tidak berhasil)\b/im,
  },
  {
    reason: "CANCELLED",
    subject: /\bcancel(?:l?ed|lation)\b|\b(?:dibatalkan|pembatalan)\b/i,
    text: /\b(?:your )?(?:order|booking|payment) (?:has been|was) cancell?ed\b|\b(?:pesanan|pembayaran|transaksi) (?:anda )?(?:telah |sudah )?dibatalkan\b/i,
  },
  {
    reason: "PAYMENT_PENDING",
    subject: /\b(?:awaiting payment|payment (?:is )?(?:due|pending|reminder)|upcoming payment|unpaid)\b|\b(?:menunggu|selesaikan|segera|tagihan belum) (?:pembayaran|dibayar)\b/i,
    text: /\b(?:awaiting (?:your )?payment|menunggu pembayaran|selesaikan pembayaran)\b/i,
  },
  {
    reason: "SHIPPING_UPDATE",
    subject: /\b(?:has shipped|shipped|out for delivery|shipping (?:update|confirmation)|has been delivered)\b|\b(?:telah|sedang|sudah|dalam) (?:dikirim|pengiriman|diantar)\b/i,
  },
];
const PROMOTION = /\b\d{1,2}\s?% (?:off|discount)\b|\b(?:diskon|promo|voucher|flash sale|special offer|penawaran)\b/i;

// "Payment" is also in subjects such as "Update your payment method".
const RECEIPT_SUBJECT =
  /receipt|invoice|struk|\b(?:order|payment) confirmation\b|\b(?:bukti|konfirmasi) pembayaran\b/i;
const MAYBE_RECEIPT_SUBJECT = /\b(?:payment|purchase|pembayaran|pembelian)\b/i;

function findSkipReason(email: DecodedEmail, text: string, hasTotal: boolean): SkipReason | null {
  for (const rule of SKIP_RULES) {
    if (rule.subject.test(email.subject) || rule.text?.test(text)) return rule.reason;
  }
  // A real receipt can mention a promo, so only skip when there is no total.
  if (hasTotal) return null;
  if (PROMOTION.test(email.subject)) return "PROMOTION";
  const isUnlikely = MAYBE_RECEIPT_SUBJECT.test(email.subject) && !RECEIPT_SUBJECT.test(email.subject);
  return isUnlikely && !email.hasReceiptAttachment ? "NO_TOTAL" : null;
}
