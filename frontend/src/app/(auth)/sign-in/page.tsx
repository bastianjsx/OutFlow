import type { Metadata } from "next"
import { WalletIcon } from "lucide-react"
import { SignInForm } from "@/components/sign-in-form"

export const metadata: Metadata = { title: "Sign in" }

export default function SignInPage() {
  return (
    <main className="flex min-h-svh">
      {/* Left panel (large screens) */}
      <div className="hidden w-1/2 flex-col justify-between bg-zinc-950 p-8 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-white text-black">
            <WalletIcon aria-hidden className="size-4" />
          </div>
          <span className="text-sm font-semibold">Outflow</span>
        </div>
        <div className="max-w-md space-y-3">
          <p className="text-3xl font-semibold tracking-tight">See where your money goes.</p>
          <p className="text-sm leading-relaxed text-white/70">
            Write down your spending, or import receipts from your email and check them before they
            are saved.
          </p>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center lg:hidden">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <WalletIcon aria-hidden className="size-5" />
            </div>
          </div>
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Welcome to Outflow</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Sign in with your Google account to continue
            </p>
          </div>
          <SignInForm />
        </div>
      </div>
    </main>
  )
}
