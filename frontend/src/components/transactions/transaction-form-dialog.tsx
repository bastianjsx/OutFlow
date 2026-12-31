"use client"

import { useState } from "react"
import { Loader2Icon } from "lucide-react"
import { CategorySelect } from "@/components/category"
import { Field } from "@/components/field"
import { RupiahInput } from "@/components/rupiah-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError, errorMessage } from "@/lib/api"
import { isNeverCounted } from "@/lib/categories"
import { groupDigits, parseRupiah, today } from "@/lib/format"
import type { Category, Transaction } from "@/lib/types"

// Suggestions only. You can type any other name.
const PAYMENT_METHODS = ["Cash", "BCA", "Mandiri", "BRI", "BNI", "OVO", "GoPay", "DANA", "ShopeePay"]

// Adds a new transaction, or edits one when "transaction" is given.
// Show it only while it is open, so every time starts with a clean form.
export function TransactionFormDialog({
  transaction,
  onClose,
  onSaved,
}: {
  transaction?: Transaction
  onClose: () => void
  onSaved: () => void
}) {
  const [merchant, setMerchant] = useState(transaction?.merchant ?? "")
  const [amount, setAmount] = useState(transaction ? groupDigits(String(transaction.amount)) : "")
  const [date, setDate] = useState(transaction?.date ?? today())
  const [category, setCategory] = useState<Category | null>(transaction?.category ?? null)
  const [description, setDescription] = useState(transaction?.description ?? "")
  const [paymentMethod, setPaymentMethod] = useState(transaction?.paymentMethod ?? "")
  const [isExcluded, setIsExcluded] = useState(transaction?.isExcluded ?? false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isBusy, setIsBusy] = useState(false)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (isBusy) return

    const rupiah = parseRupiah(amount)
    if (!merchant.trim() || !rupiah || !date || !category) {
      setErrors({
        ...(!merchant.trim() && { merchant: "Please enter a shop or person." }),
        ...(!rupiah && { amount: "Please enter whole rupiah, for example 35.000." }),
        ...(!date && { date: "Please choose a date." }),
        ...(!category && { category: "Please choose a category." }),
      })
      return
    }

    setIsBusy(true)
    setErrors({})
    try {
      const input = {
        merchant: merchant.trim(),
        description: description.trim() || null,
        amount: rupiah,
        date,
        category,
        paymentMethod: paymentMethod.trim() || null,
        isExcluded,
      }
      if (transaction) await api.updateTransaction(transaction.id, input)
      else await api.createTransaction(input)
      onSaved()
    } catch (failure) {
      setErrors({
        ...(failure instanceof ApiError && failure.fieldErrors),
        form: errorMessage(failure),
      })
      setIsBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isBusy && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <form onSubmit={save} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>{transaction ? "Edit transaction" : "Add transaction"}</DialogTitle>
            <DialogDescription>
              {transaction?.source === "EMAIL"
                ? "This transaction came from an email receipt."
                : "Amounts are in rupiah."}
            </DialogDescription>
          </DialogHeader>

          <Field id="merchant" label="Shop or person" error={errors.merchant}>
            {(props) => (
              <Input
                {...props}
                value={merchant}
                maxLength={200}
                autoComplete="off"
                onChange={(event) => setMerchant(event.target.value)}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="amount" label="Amount (Rp)" error={errors.amount}>
              {(props) => (
                <RupiahInput {...props} value={amount} onChange={setAmount} />
              )}
            </Field>
            <Field id="date" label="Date" error={errors.date}>
              {(props) => (
                <Input
                  {...props}
                  type="date"
                  min="1900-01-01"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              )}
            </Field>
          </div>
          <Field
            id="category"
            label="Category"
            hint={
              transaction?.source === "EMAIL" && category !== transaction.category
                ? "Later emails like this from the same shop get this category too."
                : undefined
            }
            error={errors.category}
          >
            {(props) => <CategorySelect {...props} value={category} onChange={setCategory} />}
          </Field>
          <Field id="paymentMethod" label="Paid with" isOptional error={errors.paymentMethod}>
            {(props) => (
              <>
                <Input
                  {...props}
                  value={paymentMethod}
                  maxLength={100}
                  list="payment-methods"
                  autoComplete="off"
                  placeholder="OVO, BCA, GoPay…"
                  onChange={(event) => setPaymentMethod(event.target.value)}
                />
                <datalist id="payment-methods">
                  {PAYMENT_METHODS.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field id="description" label="Description" isOptional error={errors.description}>
            {(props) => (
              <Textarea
                {...props}
                value={description}
                maxLength={1000}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </Field>

          {category && isNeverCounted(category) ? (
            <p className="text-sm text-muted-foreground">This category is never in your totals.</p>
          ) : (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={isExcluded} onCheckedChange={setIsExcluded} />
              Don&apos;t count this in my totals
            </label>
          )}

          {errors.form && (
            <p role="alert" className="text-sm text-destructive">
              {errors.form}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isBusy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isBusy}>
              {isBusy && <Loader2Icon aria-hidden className="animate-spin" />}
              {transaction ? "Save changes" : "Add transaction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
