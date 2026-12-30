"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon } from "lucide-react"
import { toast } from "sonner"
import { CategorySelect } from "@/components/category"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Field, WarningText } from "@/components/field"
import { CurrencySelect } from "@/components/receipts/currency-select"
import { DuplicateComparison } from "@/components/receipts/duplicate-comparison"
import { useSession } from "@/components/session-provider"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError, errorMessage } from "@/lib/api"
import { parseForeignAmount, parseRupiah } from "@/lib/format"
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

const toForm = (receipt: Receipt): FormValues => ({
  merchant: receipt.merchant ?? "",
  amount: receipt.amount === null ? "" : String(receipt.amount),
  currency: receipt.currency,
  amountIdr: receipt.amountIdr === null ? "" : String(receipt.amountIdr),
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
      : !parseRupiah(form.amount) && "Please enter whole rupiah, for example 35000."
  return {
    ...(!form.merchant.trim() && { merchant: "Please enter a shop or person." }),
    ...(amountError && { amount: amountError }),
    ...(!form.currency && { currency: "Please choose a currency." }),
    ...(isForeign(form) &&
      !parseRupiah(form.amountIdr) && {
        amountIdr: "Please enter the amount in whole rupiah, for example 35000.",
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
  const { refreshPendingCount } = useSession()
  const [form, setForm] = useState(() => toForm(receipt))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<"save" | "confirm" | null>(null)
  const [question, setQuestion] = useState<"duplicate" | "reject" | null>(null)

  const set = (changes: Partial<FormValues>) => setForm((old) => ({ ...old, ...changes }))
  const saved = toForm(receipt)
  const isChanged = (Object.keys(saved) as (keyof FormValues)[]).some(
    (name) => form[name] !== saved[name]
  )
  const warningsFor = (field: ReceiptField) => getWarnings(receipt.flags, field)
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

  async function save(type: "save" | "confirm") {
    const problems = validate(form)
    setErrors(problems)
    if (Object.keys(problems).length > 0) return

    setBusy(type)
    try {
      const updated = await saveChanges()
      if (type === "confirm" && !updated.flags.includes("POSSIBLE_DUPLICATE")) {
        await confirm()
        return // stay busy until the next page opens
      }
      if (type === "save") toast.success("Changes saved")
      else setQuestion("duplicate")
    } catch (failure) {
      await showFailure(failure)
    }
    setBusy(null)
  }

  async function confirm() {
    await api.confirmReceipt(receipt.id)
    toast.success("Saved as a transaction")
    await openNext()
  }

  async function reject() {
    await api.rejectReceipt(receipt.id)
    toast.success("Receipt rejected")
    await openNext()
  }

  async function openNext() {
    setBusy("confirm") // no more clicks while the next page opens
    refreshPendingCount()
    let next: Receipt | undefined
    try {
      next = (await api.listReceipts({ status: "PENDING_REVIEW", pageSize: 1 })).items[0]
    } catch {
      // Go to the list. It shows its own error.
    }
    router.push(next ? `/receipts/${next.id}` : "/receipts")
  }

  // The questions show their own errors, except when somebody already reviewed the receipt.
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
                {(props) => (
                  <Input
                    {...props}
                    value={form.amount}
                    inputMode="decimal"
                    autoComplete="off"
                    onChange={(event) => set({ amount: event.target.value })}
                  />
                )}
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
                    onChange={(currency) => set({ currency })}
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
                    <Input
                      {...props}
                      value={form.amountIdr}
                      inputMode="numeric"
                      autoComplete="off"
                      onChange={(event) => set({ amountIdr: event.target.value })}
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
                onClick={() => setQuestion("reject")}
              >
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
              <Button type="submit" disabled={busy !== null}>
                {busy === "confirm" && <Loader2Icon aria-hidden className="animate-spin" />}
                Confirm
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={question === "duplicate"}
        onOpenChange={(open) => !open && setQuestion(null)}
        title="Save it anyway?"
        description="This may already be saved. If you confirm, you may count the same purchase twice."
        confirmLabel="Yes, save it"
        onConfirm={() => answer(confirm)}
      />
      <ConfirmDialog
        open={question === "reject"}
        onOpenChange={(open) => !open && setQuestion(null)}
        title="Reject this receipt?"
        description="It will not become a transaction. You cannot undo this."
        confirmLabel="Reject"
        isDestructive
        onConfirm={() => answer(reject)}
      />
    </>
  )
}
