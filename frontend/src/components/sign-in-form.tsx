"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon } from "lucide-react"
import { GoogleSignInButton } from "@/components/google-sign-in-button"
import { useToken } from "@/components/session-provider"
import { api, errorMessage } from "@/lib/api"
import { setToken, wasSessionExpired } from "@/lib/session"

export function SignInForm() {
  const token = useToken()
  const router = useRouter()
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Also runs right after signing in, because that sets the token.
  useEffect(() => {
    if (token) router.replace("/dashboard")
  }, [token, router])

  const signIn = useCallback(async (idToken: string) => {
    setIsBusy(true)
    setError(null)
    try {
      setToken((await api.signIn(idToken)).token)
    } catch (failure) {
      setError(errorMessage(failure))
      setIsBusy(false)
    }
  }, [])

  return (
    <div className="space-y-4">
      {!token && wasSessionExpired() && !error && (
        <p role="status" className="rounded-lg bg-muted p-3 text-center text-sm">
          Your session ended. Please sign in again.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-center text-sm text-destructive">
          {error}
        </p>
      )}
      {isBusy || token ? (
        <p role="status" className="flex h-11 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon aria-hidden className="size-4 animate-spin" />
          Signing in…
        </p>
      ) : (
        <GoogleSignInButton onToken={signIn} />
      )}
    </div>
  )
}
