"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowLeftRightIcon,
  ChartAreaIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  MoonIcon,
  ReceiptTextIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/format"

const PAGES = [
  { label: "Dashboard", icon: LayoutDashboardIcon, href: "/dashboard" },
  { label: "Transactions", icon: ArrowLeftRightIcon, href: "/transactions" },
  { label: "Receipts", icon: ReceiptTextIcon, href: "/receipts" },
  { label: "Analytics", icon: ChartAreaIcon, href: "/analytics" },
  { label: "Settings", icon: SettingsIcon, href: "/settings" },
]

const THEMES = [
  { id: "light", label: "Light mode", icon: SunIcon },
  { id: "dark", label: "Dark mode", icon: MoonIcon },
  { id: "system", label: "Same as my device", icon: MonitorIcon },
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const { setTheme } = useTheme()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((isOpen) => !isOpen)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  function go(href: string) {
    setOpen(false)
    router.push(href)
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        aria-label="Search"
        onClick={() => setOpen(true)}
      >
        <SearchIcon aria-hidden />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search pages and recent transactions"
      >
        <Command>
          <CommandInput placeholder="Search pages and recent transactions…" />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup heading="Pages">
              {PAGES.map((page) => (
                <CommandItem key={page.href} onSelect={() => go(page.href)}>
                  <page.icon aria-hidden className="mr-2 size-4" />
                  {page.label}
                </CommandItem>
              ))}
            </CommandGroup>
            {open && <RecentTransactionItems onSelect={(id) => go(`/transactions?id=${id}`)} />}
            <CommandSeparator />
            <CommandGroup heading="Theme">
              {THEMES.map((theme) => (
                <CommandItem
                  key={theme.id}
                  onSelect={() => {
                    setTheme(theme.id)
                    setOpen(false)
                  }}
                >
                  <theme.icon aria-hidden className="mr-2 size-4" />
                  {theme.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}

// Loads when the palette opens. If loading fails, the pages above still work.
function RecentTransactionItems({ onSelect }: { onSelect: (id: string) => void }) {
  const { data } = useLoad(api.getSummary)
  if (!data?.recent.length) return null
  return (
    <CommandGroup heading="Recent transactions">
      {data.recent.map((transaction) => (
        <CommandItem
          key={transaction.id}
          value={`${transaction.merchant} ${transaction.id}`}
          onSelect={() => onSelect(transaction.id)}
        >
          <ArrowLeftRightIcon aria-hidden className="mr-2 size-4 shrink-0" />
          <span className="truncate">{transaction.merchant}</span>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {formatMoney(transaction.amount)}
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  )
}
