"use client"

import { useSyncExternalStore } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  CheckIcon,
  MailIcon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  SunIcon,
  UserIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { useSession } from "@/components/session-provider"
import { EmailIntegrationTab } from "@/components/settings/email-integration-tab"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { UserAvatar } from "@/components/user-avatar"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

const TABS = [
  { id: "profile", label: "Profile", icon: UserIcon, content: <ProfileTab /> },
  { id: "email", label: "Email Integration", icon: MailIcon, content: <EmailIntegrationTab /> },
  { id: "appearance", label: "Appearance", icon: PaletteIcon, content: <AppearanceTab /> },
]

export function SettingsPageClient() {
  const router = useRouter()
  const tabParam = useSearchParams().get("tab")
  const active = TABS.find((tab) => tab.id === tabParam) ?? TABS[0]

  return (
    <div className="flex flex-1 flex-col gap-4 lg:flex-row lg:gap-6">
      <nav
        aria-label="Settings"
        className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1 lg:w-52 lg:shrink-0 lg:flex-col"
      >
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            variant={tab === active ? "secondary" : "ghost"}
            size="sm"
            aria-current={tab === active ? "page" : undefined}
            className={cn("shrink-0 justify-start gap-2", tab === active && "font-semibold")}
            onClick={() => router.replace(`/settings?tab=${tab.id}`, { scroll: false })}
          >
            <tab.icon aria-hidden />
            {tab.label}
          </Button>
        ))}
      </nav>
      <div className="min-w-0 flex-1">{active.content}</div>
    </div>
  )
}

function ProfileTab() {
  const { user } = useSession()
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>This comes from your Google account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <UserAvatar user={user} className="size-16 text-lg" />
        <dl className="grid gap-4 sm:grid-cols-2">
          <ProfileItem label="Name" value={user.name} />
          <ProfileItem label="Email address" value={user.email} />
          <ProfileItem label="Using Outflow since" value={formatDateTime(user.createdAt)} />
        </dl>
      </CardContent>
    </Card>
  )
}

function ProfileItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium break-words">{value}</dd>
    </div>
  )
}

const THEMES = [
  { id: "light", label: "Light", icon: SunIcon },
  { id: "dark", label: "Dark", icon: MoonIcon },
  { id: "system", label: "Same as my device", icon: MonitorIcon },
]

const subscribeToNothing = () => () => {}

function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  // The server does not know the theme, so wait for the browser.
  const isBrowser = useSyncExternalStore(subscribeToNothing, () => true, () => false)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>Choose how Outflow looks on this device</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-3">
          {THEMES.map((option) => {
            const isActive = isBrowser && theme === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setTheme(option.id)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border-2 p-6 transition-all outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                  isActive ? "border-primary" : "border-border"
                )}
              >
                <option.icon aria-hidden className="size-5" />
                <span className="text-sm font-medium">{option.label}</span>
                <CheckIcon aria-hidden className={cn("size-4", !isActive && "invisible")} />
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
