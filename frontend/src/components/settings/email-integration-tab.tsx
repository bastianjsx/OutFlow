"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  CircleAlertIcon,
  CircleCheckIcon,
  Loader2Icon,
  MailIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { LinkButton } from "@/components/link-button"
import { useSession } from "@/components/session-provider"
import { CardSkeleton } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useLoad } from "@/hooks/use-load"
import { api, ApiError, errorMessage } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import type { GmailConnection, GmailSync } from "@/lib/types"
import { cn } from "@/lib/utils"

const POLL_MS = 3000

type Tone = "good" | "warning" | "bad" | "neutral"

// The backend adds one of these to the address when you come back from Google.
const CONNECT_RESULTS: Record<string, { tone: Tone; text: string }> = {
  connected: { tone: "good", text: "Gmail is connected." },
  cancelled: { tone: "neutral", text: "You cancelled. Gmail is not connected." },
  invalid_state: {
    tone: "warning",
    text: "This took too long, or you used another browser. Please connect again.",
  },
  missing_permission: {
    tone: "warning",
    text: "Outflow needs permission to read your email. Please connect again and allow it.",
  },
  missing_refresh_token: {
    tone: "warning",
    text: "Google did not give lasting access. Please connect again.",
  },
  gmail_api_disabled: {
    tone: "bad",
    text: "The Gmail API is turned off in your Google Cloud project. Turn it on and connect again.",
  },
}
const CONNECT_FAILED = { tone: "bad" as const, text: "We could not connect Gmail. Please try again." }

const SYNC_ERRORS: Record<string, string> = {
  NEEDS_RECONNECT: "Google no longer lets us read your email. Please connect Gmail again.",
  GOOGLE_UNAVAILABLE: "Google did not answer. Please try again in a few minutes.",
  TEMPORARY: "Google did not answer. Please try again in a few minutes.",
  GMAIL_API_DISABLED: "The Gmail API is turned off in your Google Cloud project. Turn it on first.",
  DISCONNECTED: "Gmail was disconnected during the sync.",
  SERVER_RESTARTED: "The server stopped during the sync.",
}

async function loadGmail() {
  const [connection, sync] = await Promise.all([api.getGmailConnection(), api.getLatestSync()])
  return { connection, sync }
}

export function EmailIntegrationTab() {
  const { data, error, refreshError, isLoading, reload } = useLoad(loadGmail)
  const { refreshPendingCount } = useSession()
  const [isConnecting, setIsConnecting] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [isDisconnecting, setIsDisconnecting] = useState(false)
  const [isAskingReadAgain, setIsAskingReadAgain] = useState(false)

  const isRunning = data?.sync?.status === "RUNNING"
  const finishedAt = data?.sync?.finishedAt

  // Asks for progress every 3 seconds. Stops when the sync ends or you leave this page.
  // One failed request does not stop it: the next one may work.
  useEffect(() => {
    if (!isRunning || isLoading) return
    const timer = setTimeout(reload, POLL_MS)
    return () => clearTimeout(timer)
  }, [isRunning, isLoading, reload])

  // A finished sync can add receipts, so update the number in the sidebar.
  useEffect(() => {
    if (finishedAt) refreshPendingCount()
  }, [finishedAt, refreshPendingCount])

  // The browser can bring back this page as it was when you press "back" on Google's page.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsConnecting(false)
    }
    window.addEventListener("pageshow", onShow)
    return () => window.removeEventListener("pageshow", onShow)
  }, [])

  const connect = useCallback(async () => {
    setIsConnecting(true)
    try {
      const { url } = await api.connectGmail()
      window.location.assign(url)
    } catch (failure) {
      toast.error(errorMessage(failure))
      setIsConnecting(false)
    }
  }, [])

  async function start(request: () => Promise<GmailSync>) {
    setIsStarting(true)
    try {
      await request()
    } catch (failure) {
      // 409: already running, or not connected any more. Loading again shows which one.
      if (!(failure instanceof ApiError && failure.status === 409)) toast.error(errorMessage(failure))
    } finally {
      setIsStarting(false)
      reload()
    }
  }

  const sync = () => start(api.startSync)

  async function disconnect() {
    await api.disconnectGmail()
    toast.success("Gmail disconnected")
    reload()
  }

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <CardSkeleton />

  const { connection } = data
  const isConnected = connection.status === "CONNECTED"
  return (
    <div className="space-y-4">
      <ConnectResult />
      {!isRunning && <RefreshFailed error={refreshError} onRetry={reload} />}

      <Card>
        <CardHeader>
          <CardTitle>Gmail</CardTitle>
          <CardDescription>Import receipts from your email</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {connection.status === "NOT_CONNECTED" ? (
            <NotConnected isBusy={isConnecting} onConnect={connect} />
          ) : (
            <>
              {connection.status === "NEEDS_RECONNECT" && (
                <Notice tone="warning">
                  Outflow cannot read this Gmail account any more. Connect it again to import new
                  receipts. Your saved receipts are safe.
                </Notice>
              )}
              <ConnectionDetails connection={connection} />
              <div className="flex flex-wrap gap-2">
                {isConnected ? (
                  <Button onClick={sync} disabled={isRunning || isStarting}>
                    <RefreshCwIcon
                      aria-hidden
                      className={cn((isRunning || isStarting) && "animate-spin")}
                    />
                    {isRunning ? "Syncing…" : "Sync now"}
                  </Button>
                ) : (
                  <Button onClick={connect} disabled={isConnecting}>
                    {isConnecting && <Loader2Icon aria-hidden className="animate-spin" />}
                    Reconnect Gmail
                  </Button>
                )}
                {isConnected && (
                  <Button
                    variant="outline"
                    onClick={() => setIsAskingReadAgain(true)}
                    disabled={isRunning || isStarting}
                  >
                    Read again
                  </Button>
                )}
                <Button variant="outline" onClick={() => setIsDisconnecting(true)}>
                  Disconnect
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {data.sync && isConnected && <SyncResult sync={data.sync} onRetry={sync} isBusy={isStarting} />}

      <ConfirmDialog
        open={isAskingReadAgain}
        onOpenChange={setIsAskingReadAgain}
        title="Read your receipts again?"
        description="Outflow corrects the shop, amount, and category of receipts that wait for review, and gives you 7 new days to review them. For confirmed receipts it only corrects the category. What you changed yourself stays as it is."
        confirmLabel="Read again"
        onConfirm={() => start(api.readReceiptsAgain)}
      />
      <ConfirmDialog
        open={isDisconnecting}
        onOpenChange={setIsDisconnecting}
        title="Disconnect Gmail?"
        description="Outflow stops reading your email. Your saved receipts and transactions stay."
        confirmLabel="Disconnect"
        isDestructive
        onConfirm={disconnect}
      />
    </div>
  )
}

// Shows the result once, then removes the code from the address.
function ConnectResult() {
  const router = useRouter()
  const code = useSearchParams().get("gmail")
  const [shownCode] = useState(code)

  useEffect(() => {
    if (code) router.replace("/settings?tab=email", { scroll: false })
  }, [code, router])

  if (!shownCode) return null
  const result = Object.hasOwn(CONNECT_RESULTS, shownCode)
    ? CONNECT_RESULTS[shownCode]
    : CONNECT_FAILED
  return <Notice tone={result.tone}>{result.text}</Notice>
}

function NotConnected({ isBusy, onConnect }: { isBusy: boolean; onConnect: () => void }) {
  return (
    <>
      <div className="space-y-2 text-sm">
        <p>
          Outflow asks Google for <strong>read-only access</strong>. It cannot send, change, or
          delete your email.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>It looks for emails that seem to be receipts or bank messages.</li>
          <li>It saves the shop, amount, date, and items. It does not save the full email.</li>
          <li>You check every receipt before it becomes a transaction.</li>
        </ul>
      </div>
      <Button onClick={onConnect} disabled={isBusy}>
        {isBusy ? <Loader2Icon aria-hidden className="animate-spin" /> : <MailIcon aria-hidden />}
        {isBusy ? "Opening Google…" : "Connect Gmail"}
      </Button>
    </>
  )
}

function ConnectionDetails({ connection }: { connection: GmailConnection }) {
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Connected account</dt>
        <dd className="mt-1 font-medium break-words">{connection.email}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Last sync</dt>
        <dd className="mt-1 font-medium">
          {connection.lastSyncedAt ? formatDateTime(connection.lastSyncedAt) : "Not yet"}
        </dd>
      </div>
    </dl>
  )
}

function SyncResult({
  sync,
  isBusy,
  onRetry,
}: {
  sync: GmailSync
  isBusy: boolean
  onRetry: () => void
}) {
  const isRunning = sync.status === "RUNNING"
  const hasFailed = sync.status === "FAILED"
  const counts = [
    { label: "Emails found", value: sync.foundCount },
    { label: "Imported", value: sync.importedCount },
    { label: "Skipped", value: sync.skippedCount },
    { label: "Failed", value: sync.failedCount },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isRunning ? "Sync is running" : hasFailed ? "Sync failed" : "Sync finished"}</CardTitle>
        <CardDescription role="status">
          {isRunning
            ? "Reading your email. You can leave this page; the sync continues."
            : sync.finishedAt && formatDateTime(sync.finishedAt)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {hasFailed && (
          <Notice tone="bad">
            {SYNC_ERRORS[sync.errorCode ?? ""] ?? "Something went wrong during the sync. Please try again."}
          </Notice>
        )}
        {sync.status === "COMPLETED" && sync.foundCount === 0 && <p>There was nothing to read.</p>}
        {sync.errorCode === "LIMIT_REACHED" && (
          <Notice tone="neutral">There are more emails. Sync again to read the rest.</Notice>
        )}
        {sync.errorCode === "READ_AGAIN_LIMIT_REACHED" && (
          <Notice tone="neutral">There are more receipts. Click Read again to continue.</Notice>
        )}
        {sync.errorCode === "SOME_MESSAGES_NOT_READ" && (
          <Notice tone="warning">
            Some emails could not be read this time. Please try again later.
          </Notice>
        )}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {counts.map((count) => (
            <div key={count.label} className="rounded-lg bg-muted/50 p-3">
              <dt className="text-xs text-muted-foreground">{count.label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{count.value}</dd>
            </div>
          ))}
        </dl>
        {sync.skippedCount > 0 && !isRunning && (
          <p className="text-xs text-muted-foreground">
            Skipped emails are not purchases, such as refunds, cancelled orders, and advertisements.
          </p>
        )}

        {hasFailed && (
          <Button onClick={onRetry} disabled={isBusy}>
            Try again
          </Button>
        )}
        {!isRunning && !hasFailed && (
          <LinkButton href="/receipts">
            Open Receipts
          </LinkButton>
        )}
      </CardContent>
    </Card>
  )
}

const NOTICE_STYLES: Record<Tone, { icon: LucideIcon; className: string }> = {
  good: { icon: CircleCheckIcon, className: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" },
  warning: { icon: TriangleAlertIcon, className: "bg-amber-500/10 text-amber-800 dark:text-amber-300" },
  bad: { icon: CircleAlertIcon, className: "bg-destructive/10 text-destructive" },
  neutral: { icon: CircleAlertIcon, className: "bg-muted" },
}

function Notice({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const { icon: Icon, className } = NOTICE_STYLES[tone]
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn("flex items-start gap-2 rounded-lg p-3 text-sm", className)}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  )
}
