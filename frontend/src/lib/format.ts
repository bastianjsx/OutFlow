// The one place that decides how money and dates look.

const MAX_RUPIAH = 2_147_483_647 // the largest amount the backend can save

// Rupiah: "Rp 35.000". Other currencies: "USD 10.99", with the code so it is always clear.
export function formatMoney(amount: number, currency: string | null = "IDR") {
  if (currency === "IDR") {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount)
  }
  if (!currency) return amount.toLocaleString("en-US")
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "code",
    }).format(amount)
  } catch {
    return `${currency} ${amount}` // a code that this browser does not know
  }
}

// For chart axes: "Rp 1,2 jt".
export function formatShortRupiah(amount: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(amount)
}

// "35000" becomes "35.000". Expects only digits.
export function groupDigits(digits: string) {
  return digits.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ".")
}

// "35000", "35.000" and "Rp 35,000" all become 35000. Returns null if it is not clear.
export function parseRupiah(text: string) {
  const value = text.replace(/^\s*rp\.?/i, "").trim()
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(value)) return null
  const amount = Number(value.replace(/[.,]/g, ""))
  return amount > 0 && amount <= MAX_RUPIAH ? amount : null
}

// Other currencies: digits with a dot for decimals, such as "10.99".
export function parseForeignAmount(text: string) {
  const value = text.trim()
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return null
  return Number(value) > 0 ? Number(value) : null
}

// Dates from the backend are calendar days. Reading and showing them in UTC keeps the same day.
function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(date))
}

export function formatDate(date: string) {
  return formatDay(date, { day: "numeric", month: "short", year: "numeric" })
}

// For screen readers: "Thursday 31 December 2026".
export function formatLongDate(date: string) {
  return formatDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
}

// As short as possible: "1–31 Dec 2026" or "28 Dec 2026 – 3 Jan 2027".
export function formatDateRange(from: string, to: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(new Date(from), new Date(to))
}

// The heading above the transactions of one day.
export function formatDayHeading(date: string) {
  const daysAgo = Math.round((Date.parse(today()) - Date.parse(date)) / 86_400_000)
  if (daysAgo === 0) return "Today"
  if (daysAgo === 1) return "Yesterday"
  return formatDay(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}

export function formatMonth(month: string) {
  return formatDay(`${month}-01`, { month: "short", year: "numeric" })
}

export function formatShortMonth(month: string) {
  return formatDay(`${month}-01`, { month: "short" })
}

// "December"
export function formatMonthOnly(month: string) {
  return formatDay(`${month}-01`, { month: "long" })
}

// "This month", "Last month" or "Nov 2026".
export function formatMonthName(month: string) {
  const [year, number] = today().split("-").map(Number)
  if (month === toMonth(year, number)) return "This month"
  if (month === toMonth(year, number - 1)) return "Last month"
  return formatMonth(month)
}

// Month 0 is December of the year before.
export function toMonth(year: number, number: number) {
  return new Date(Date.UTC(year, number - 1, 1)).toISOString().slice(0, 7)
}

// A moment in time, shown in the time zone of this device.
export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value)
  )
}

// Today as "YYYY-MM-DD". The backend counts months in Jakarta time, so use the same here.
export function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date())
}
