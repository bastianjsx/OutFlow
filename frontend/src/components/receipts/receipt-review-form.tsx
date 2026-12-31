"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2Icon } from "lucide-react"
import { toast } from "sonner"
import { CategorySelect } from "@/components/category"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Field, WarningText } from "@/components/field"
import { CurrencySelect } from "@/components/receipts/currency-select"
import { DuplicateComparison } from "@/components/receipts/duplicate-comparison"
import { RupiahInput } from "@/components/rupiah-input"
import { useSession } from "@/components/session-provider"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError, errorMessage } from "@/lib/api"
import { groupDigits, parseForeignAmount, parseRupiah } from "@/lib/format"
import { getWarning, getWarnings, type ReceiptField } from "@/lib/receipts"
import type { Category, Receipt, ReceiptChanges } from "@/lib/types"

type FormValues = {
  merchant: string
  amount: string
  currency: string | null
  amountIdr: string
  date: string
  category: Category | null
  description: string
}

// Whole numbers get dots, "35.000". Others stay as they are, so you can see what is wrong.
const showRupiah = (amount: number | string) =>
  /^\d+$/.test(String(amount)) ? groupDigits(String(amount)) : String(amount)

const toForm = (receipt: Receipt): FormValues => ({
  merchant: receipt.merchant ?? "",
  amount:
    receipt.amount === null
      ? ""
      : receipt.currency === "IDR"
        ? showRupiah(receipt.amount)
        : String(receipt.amount),
  currency: receipt.currency,
  amountIdr: receipt.amountIdr === null ? "" : showRupiah(receipt.amountIdr),
  date: receipt.date ?? "",
  category: receipt.category,
  description: receipt.description ?? "",
})

const isForeign = (form: FormValues) => form.currency !== null && form.currency !== "IDR"

// Everything must be filled in before you can confirm.
function validate(form: FormValues): Record<string, string> {
  const amountError =
    isForeign(form)
      ? !parseForeignAmount(form.amount) && "Please enter an amount with a dot, for example 10.99."
      : !parseRupiah(form.amount) && "Please enter whole rupiah, for example 35.000."
  return {
    ...(!form.merchant.trim() && { merchant: "Please enter a shop or person." }),
    ...(amountError && { amount: amountError }),
    ...(!form.currency && { currency: "Please choose a currency." }),
    ...(isForeign(form) &&
      !parseRupiah(form.amountIdr) && {
        amountIdr: "Please enter the amount in whole rupiah, for example 35.000.",
      }),
    ...(!form.date && { date: "Please choose a date." }),
    ...(!form.category && { category: "Please choose a category." }),
  }
}

// Only the fields that are different from the saved receipt. Use after validate().
function getChanges(form: FormValues, receipt: Receipt): ReceiptChanges {
  const amount = isForeign(form) ? parseForeignAmount(form.amount) : parseRupiah(form.amount)
  const amountIdr = isForeign(form) ? parseRupiah(form.amountIdr) : null
  const description = form.description.trim() || null
  return {
    ...(form.merchant.trim() !== receipt.merchant && { merchant: form.merchant.trim() }),
    ...(description !== receipt.description && { description }),
    ...(amount !== null && amount !== receipt.amount && { amount }),
    ...(form.currency !== null && form.currency !== receipt.currency && { currency: form.currency }),
    ...(amountIdr !== null && amountIdr !== receipt.amountIdr && { amountIdr }),
    ...(form.date !== receipt.date && { date: form.date }),
    ...(form.category !== null && form.category !== receipt.category && { category: form.category }),
  }
}

export function ReceiptReviewForm({
  receipt,
  onChange,
}: {
  receipt: Receipt
  onChange: (receipt: Receipt) => void
}) {
  const router = useRouter()
  const params = useSearchParams()
  const { pendingCount, refreshPendingCount } = useSession()
  const [form, setForm] = useState(() => toForm(receipt))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<"save" | "confirm" | "next" | "reject" | null>(null)
  // Asks if a possible duplicate must be saved, and remembers which button you clicked.
  const [question, setQuestion] = useState<"confirm" | "next" | null>(null)

  const set = (changes: Partial<FormValues>) => setForm((old) => ({ ...old, ...changes }))
  const saved = toForm(receipt)
  const isChanged = (Object.keys(saved) as (keyof FormValues)[]).some(
    (name) => form[name] !== saved[name]
  )
  const warningsFor = (field: ReceiptField) => getWarnings(receipt.flags, field)
  const categoryHint = !receipt.foundCategory
    ? undefined
    : form.category !== receipt.category
      ? "Later emails like this from the same shop get this category too."
      : receipt.category !== receipt.foundCategory
        ? "Outflow remembered this from your earlier choice for this shop."
        : undefined
  const hasMore = (pendingCount ?? 0) > 1
  const isDuplicate = receipt.flags.includes("POSSIBLE_DUPLICATE")
  const otherWarnings = warningsFor("receipt").filter(
    (message) => message !== getWarning("POSSIBLE_DUPLICATE").message
  )

  async function showFailure(failure: unknown) {
    // Already confirmed or rejected, for example in another tab. Show how it is now.
    if (failure instanceof ApiError && failure.status === 409) {
      toast.info("This receipt was already reviewed.")
      refreshPendingCount()
      try {
        onChange(await api.getReceipt(receipt.id))
        return
      } catch {
        // Show the first error below.
      }
    }
    setErrors({
      ...(failure instanceof ApiError && failure.fieldErrors),
      form: errorMessage(failure),
    })
  }

  // Returns the saved receipt. Throws if saving fails.
  async function saveChanges() {
    const changes = getChanges(form, receipt)
    if (Object.keys(changes).length === 0) return receipt
    const updated = await api.updateReceipt(receipt.id, changes)
    onChange(updated)
    setForm(toForm(updated))
    return updated
  }

  async function save(type: "save" | "confirm" | "next") {
    const problems = validate(form)
    setErrors(problems)
    if (Object.keys(problems).length > 0) return

    setBusy(type)
    try {
      const updated = await saveChanges()
      if (type === "save") toast.success("Changes saved")
      else if (updated.flags.includes("POSSIBLE_DUPLICATE")) setQuestion(type)
      else {
        await confirm(type)
        return // stay busy until the other page opens
      }
    } catch (failure) {
      await showFailure(failure)
    }
    setBusy(null)
  }

  async function confirm(type: "confirm" | "next") {
    const nextId = type === "next" ? await findNext() : null // while this one is still in the list
    await api.confirmReceipt(receipt.id)
    toast.success("Saved as a transaction")
    if (!nextId) return closePage()
    setBusy("next")
    refreshPendingCount()
    // "replace", so "Back" goes to the list and not to every receipt you did.
    router.replace(`/receipts/${nextId}${params.size > 0 ? `?${params}` : ""}`)
  }

  // The one below this receipt in the list. After the last one, start at the top.
  async function findNext() {
    const order = params.get("order") === "asc" ? "asc" : "desc"
    const { items } = await api.listReceipts({ status: "PENDING_REVIEW", order, pageSize: 100 })
    const index = items.findIndex((item) => item.id === receipt.id)
    const others = [...items.slice(index + 1), ...items.slice(0, Math.max(index, 0))]
    return others[0]?.id ?? null
  }

  async function reject() {
    setBusy("reject")
    try {
      await api.rejectReceipt(receipt.id)
    } catch (failure) {
      await showFailure(failure)
      setBusy(null)
      return
    }
    toast.success("Receipt rejected", {
      duration: 8000,
      action: { label: "Undo", onClick: undoReject },
    })
    closePage()
  }

  // Opens the receipt again, so you can continue with it.
  async function undoReject() {
    try {
      await api.undoReject(receipt.id)
      refreshPendingCount()
      router.push(`/receipts/${receipt.id}`)
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
  }

  function closePage() {
    setBusy((old) => old ?? "confirm") // no more clicks while the list opens
    refreshPendingCount()
    // This receipt is gone, so its page in the list may be gone too. Start at the first page.
    router.push(params.get("order") === "asc" ? "/receipts?order=asc" : "/receipts")
  }

  // The question shows its own errors, except when somebody already reviewed the receipt.
  async function answer(action: () => Promise<void>) {
    try {
      await action()
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 409)) throw failure
      await showFailure(failure)
    }
  }

  return (
    <>
      {isDuplicate && <DuplicateComparison receipt={receipt} />}
      <Card>
        <CardHeader>
          <CardTitle>Check this receipt</CardTitle>
          <CardDescription>Correct what is wrong, then confirm to save a transaction.</CardDescription>
          {otherWarnings.map((message) => (
            <WarningText key={message}>{message}</WarningText>
          ))}
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy) save("confirm")
            }}
          >
            <Field
              id="merchant"
              label="Merchant"
              warnings={warningsFor("merchant")}
              error={errors.merchant}
            >
              {(props) => (
                <Input
                  {...props}
                  value={form.merchant}
                  maxLength={200}
                  autoComplete="off"
                  onChange={(event) => set({ merchant: event.target.value })}
                />
              )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="amount"
                label="Amount"
                warnings={warningsFor("amount")}
                error={errors.amount}
              >
                {(props) =>
                  form.currency === "IDR" ? (
                    <RupiahInput {...props} value={form.amount} onChange={(amount) => set({ amount })} />
                  ) : (
                    <Input
                      {...props}
                      value={form.amount}
                      inputMode="decimal"
                      autoComplete="off"
                      onChange={(event) => set({ amount: event.target.value })}
                    />
                  )
                }
              </Field>
              <Field
                id="currency"
                label="Currency"
                warnings={warningsFor("currency")}
                error={errors.currency}
              >
                {(props) => (
                  <CurrencySelect
                    {...props}
                    value={form.currency}
                    onChange={(currency) => {
                      // "35.000" is 35000 in rupiah. In dollars the dot starts the cents.
                      const plain =
                        form.currency === "IDR"
                          ? String(parseRupiah(form.amount) ?? form.amount)
                          : form.amount
                      set({ currency, amount: currency === "IDR" ? showRupiah(plain) : plain })
                    }}
                  />
                )}
              </Field>
              {isForeign(form) && (
                <Field
                  id="amountIdr"
                  label="Amount in rupiah"
                  hint={`Outflow saves rupiah. Enter what you paid for ${form.currency} in rupiah.`}
                  error={errors.amountIdr}
                  className="sm:col-span-2"
                >
                  {(props) => (
                    <RupiahInput
                      {...props}
                      value={form.amountIdr}
                      onChange={(amountIdr) => set({ amountIdr })}
                    />
                  )}
                </Field>
              )}
              <Field id="date" label="Date" warnings={warningsFor("date")} error={errors.date}>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    min="1900-01-01"
                    value={form.date}
                    onChange={(event) => set({ date: event.target.value })}
                  />
                )}
              </Field>
              <Field
                id="category"
                label="Category"
                hint={categoryHint}
                warnings={warningsFor("category")}
                error={errors.category}
              >
                {(props) => (
                  <CategorySelect
                    {...props}
                    value={form.category}
                    onChange={(category) => set({ category })}
                  />
                )}
              </Field>
            </div>

            <Field id="description" label="Description" isOptional error={errors.description}>
              {(props) => (
                <Textarea
                  {...props}
                  value={form.description}
                  maxLength={1000}
                  onChange={(event) => set({ description: event.target.value })}
                />
              )}
            </Field>

            {errors.form && (
              <p role="alert" className="text-sm text-destructive">
                {errors.form}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={busy !== null}
                onClick={reject}
              >
                {busy === "reject" && <Loader2Icon aria-hidden className="animate-spin" />}
                Reject
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null || !isChanged}
                onClick={() => save("save")}
              >
                {busy === "save" && <Loader2Icon aria-hidden className="animate-spin" />}
                Save changes
              </Button>
              <Button
                type="submit"
                variant={hasMore ? "outline" : "default"}
                disabled={busy !== null}
              >
                {busy === "confirm" && <Loader2Icon aria-hidden className="animate-spin" />}
                Confirm
              </Button>
              {hasMore && (
                <Button type="button" disabled={busy !== null} onClick={() => save("next")}>
                  {busy === "next" && <Loader2Icon aria-hidden className="animate-spin" />}
                  Confirm and next
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={question !== null}
        onOpenChange={(open) => !open && setQuestion(null)}
        title="Save it anyway?"
        description="This may already be saved. If you confirm, you may count the same purchase twice."
        confirmLabel="Yes, save it"
        onConfirm={() => answer(() => confirm(question ?? "confirm"))}
      />
    </>
  )
}
