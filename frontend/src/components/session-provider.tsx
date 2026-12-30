"use client"

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon } from "lucide-react"
import { ErrorState } from "@/components/error-state"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { clearToken, getToken, subscribeToToken } from "@/lib/session"
import type { User } from "@/lib/types"

type Session = {
  user: User
  logout: () => void
  pendingCount: number | undefined // receipts waiting for review
  refreshPendingCount: () => void
}

const SessionContext = createContext<Session | null>(null)

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error("useSession must be used inside SessionProvider")
  return session
}

// undefined = not known yet (the page is still starting), null = signed out
export function useToken() {
  return useSyncExternalStore<string | null | undefined>(subscribeToToken, getToken, () => undefined)
}

// Shows its children only to a signed-in user. The backend checks the token on every request.
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const token = useToken()
  const router = useRouter()

  useEffect(() => {
    if (token === null) router.replace("/sign-in")
  }, [token, router])

  if (!token) return <FullPageLoading />
  // The key starts everything again for another user, so no data of the first user stays.
  return <SignedIn key={token}>{children}</SignedIn>
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const me = useLoad(api.getMe)
  const loadPending = useCallback(
    () => api.listReceipts({ status: "PENDING_REVIEW", pageSize: 1 }),
    []
  )
  const pending = useLoad(loadPending)

  if (me.data) {
    const session = {
      user: me.data,
      logout: () => clearToken(),
      pendingCount: pending.data?.total,
      refreshPendingCount: pending.reload,
    }
    return <SessionContext value={session}>{children}</SessionContext>
  }
  if (me.error) {
    return (
      <main className="flex min-h-svh items-center justify-center p-4">
        <ErrorState message={me.error} onRetry={me.reload} className="w-full max-w-md" />
      </main>
    )
  }
  return <FullPageLoading />
}

function FullPageLoading() {
  return (
    <div role="status" className="flex min-h-svh items-center justify-center">
      <Loader2Icon aria-hidden className="size-6 animate-spin text-muted-foreground" />
      <span className="sr-only">Loading…</span>
    </div>
  )
}
