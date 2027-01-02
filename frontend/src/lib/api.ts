import { clearToken, getToken } from "@/lib/session"
import type {
  GmailConnection,
  GmailSync,
  Page,
  Receipt,
  ReceiptChanges,
  ReceiptStatus,
  Summary,
  Transaction,
  TransactionFilterQuery,
  TransactionInput,
  TransactionPage,
  TransactionQuery,
  User,
} from "@/lib/types"

// The only file that talks to the backend. next.config.ts passes "/api" on to it.
// Long, because a free server that is asleep needs about a minute to start.
const TIMEOUT_MS = 90_000

const UNREACHABLE = "We cannot reach the server. Check that it is running and try again."

type FieldError = { field: string; message: string }

export class ApiError extends Error {
  constructor(
    readonly status: number, // 0 means: no answer from the server
    message: string,
    readonly details: FieldError[] = []
  ) {
    super(message)
  }

  // { amount: "Is required" }, to show next to each input.
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries(this.details.map(({ field, message }) => [field, message]))
  }
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again."
}

type RequestOptions = {
  query?: Record<string, string | number | undefined>
  body?: unknown
  credentials?: RequestCredentials
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(path, window.location.origin)
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(name, String(value))
  }

  const token = getToken()
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: options.credentials ?? "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }

  if (response.status === 204) return undefined as T
  const body = (await response.json().catch(() => null)) as {
    data?: T
    error?: { message?: string; details?: FieldError[] }
  } | null
  if (response.ok && body && "data" in body) return body.data as T

  // The backend always answers with JSON, so this error comes from the server in front of it.
  if (response.status >= 500 && !body) throw new ApiError(0, UNREACHABLE)

  // Sign out, but only if nobody signed in again while we were waiting.
  if (response.status === 401 && token && token === getToken()) clearToken("expired")
  throw new ApiError(
    response.status,
    body?.error?.message ?? "Something went wrong. Please try again.",
    body?.error?.details
  )
}

export const api = {
  signIn: (idToken: string) =>
    request<{ token: string; user: User }>("POST", "/api/auth/google", { body: { idToken } }),
  signInToDemo: () => request<{ token: string; user: User }>("POST", "/api/auth/demo"),
  getMe: () => request<User>("GET", "/api/auth/me"),

  getSummary: (month?: string) => request<Summary>("GET", "/api/summary", { query: { month } }),

  listTransactions: (query: TransactionQuery) =>
    request<TransactionPage>("GET", "/api/transactions", { query }),
  exportTransactions: (query: TransactionFilterQuery) =>
    request<Transaction[]>("GET", "/api/transactions/export", { query }),
  listPaymentMethods: () => request<string[]>("GET", "/api/transactions/payment-methods"),
  getTransaction: (id: string) =>
    request<Transaction>("GET", `/api/transactions/${encodeURIComponent(id)}`),
  createTransaction: (body: TransactionInput) =>
    request<Transaction>("POST", "/api/transactions", { body }),
  updateTransaction: (id: string, body: Partial<TransactionInput>) =>
    request<Transaction>("PATCH", `/api/transactions/${id}`, { body }),
  deleteTransaction: (id: string) => request<void>("DELETE", `/api/transactions/${id}`),
  restoreTransaction: (id: string) =>
    request<Transaction>("POST", `/api/transactions/${id}/restore`),

  getGmailConnection: () => request<GmailConnection>("GET", "/api/gmail/status"),
  // The backend sets a cookie here. It checks that the same browser comes back from Google.
  connectGmail: () =>
    request<{ url: string }>("GET", "/api/gmail/connect", { credentials: "include" }),
  disconnectGmail: () => request<void>("DELETE", "/api/gmail/disconnect"),
  startSync: () => request<GmailSync>("POST", "/api/gmail/sync"),
  readReceiptsAgain: () => request<GmailSync>("POST", "/api/gmail/receipts/read-again"),
  getLatestSync: () => request<GmailSync | null>("GET", "/api/gmail/sync-status"),

  listReceipts: (query: {
    status: ReceiptStatus
    order?: "asc" | "desc" // by the date of the receipt
    page?: number
    pageSize?: number
  }) => request<Page<Receipt>>("GET", "/api/gmail/receipts", { query }),
  getReceipt: (id: string) =>
    request<Receipt>("GET", `/api/gmail/receipts/${encodeURIComponent(id)}`),
  updateReceipt: (id: string, body: ReceiptChanges) =>
    request<Receipt>("PATCH", `/api/gmail/receipts/${id}`, { body }),
  confirmReceipt: (id: string) =>
    request<{ receipt: Receipt; transaction: Transaction }>(
      "POST",
      `/api/gmail/receipts/${id}/confirm`
    ),
  // "left" still wait, because details are missing or they may already be saved.
  confirmReceipts: (body: { ids: string[] } | { all: true }) =>
    request<{ confirmed: number; left: number }>("POST", "/api/gmail/receipts/confirm", { body }),
  rejectReceipt: (id: string) => request<Receipt>("POST", `/api/gmail/receipts/${id}/reject`),
  undoReject: (id: string) => request<Receipt>("POST", `/api/gmail/receipts/${id}/undo-reject`),
}
