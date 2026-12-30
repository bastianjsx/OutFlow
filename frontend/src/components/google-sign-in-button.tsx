"use client"

import { useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim()
const SCRIPT_URL = "https://accounts.google.com/gsi/client"

// The part of Google Identity Services that we use.
type GoogleIdentity = {
  initialize: (options: {
    client_id: string
    callback: (response: { credential: string }) => void
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: { theme: string; size: string; text: string; width: number; locale: string }
  ) => void
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } }
  }
}

function loadGoogle() {
  return new Promise<GoogleIdentity>((resolve, reject) => {
    if (window.google) return resolve(window.google.accounts.id)
    const script = document.createElement("script")
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => {
      if (window.google) resolve(window.google.accounts.id)
      else reject(new Error("Google did not start"))
    }
    script.onerror = () => {
      script.remove() // so "Try again" loads it again
      reject(new Error("Google did not load"))
    }
    document.head.append(script)
  })
}

// Google draws this button itself. It gives us an ID token, which the backend checks.
export function GoogleSignInButton({ onToken }: { onToken: (idToken: string) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!CLIENT_ID) return
    let isCurrent = true
    loadGoogle().then(
      (google) => {
        const parent = container.current
        if (!isCurrent || !parent) return
        parent.replaceChildren()
        google.initialize({
          client_id: CLIENT_ID,
          callback: ({ credential }) => onToken(credential),
        })
        google.renderButton(parent, {
          theme: resolvedTheme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          width: 280,
          locale: "en",
        })
        setState("ready")
      },
      () => {
        if (isCurrent) setState("failed")
      }
    )
    return () => {
      isCurrent = false
    }
  }, [onToken, resolvedTheme, attempt])

  if (!CLIENT_ID) {
    return (
      <p role="alert" className="text-center text-sm text-destructive">
        Sign-in is not set up yet. Add NEXT_PUBLIC_GOOGLE_CLIENT_ID to frontend/.env.local and start
        the app again.
      </p>
    )
  }

  return (
    <div className="flex min-h-11 flex-col items-center justify-center gap-3">
      {state === "loading" && <Skeleton className="h-10 w-[280px]" />}
      {state === "failed" && (
        <>
          <p role="alert" className="text-center text-sm">
            Google sign-in did not load. Check your internet connection or ad blocker.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setState("loading")
              setAttempt((count) => count + 1)
            }}
          >
            Try again
          </Button>
        </>
      )}
      {/* "light" stops the browser from drawing a white box around Google's button. */}
      <div ref={container} hidden={state !== "ready"} className="[color-scheme:light]" />
    </div>
  )
}
