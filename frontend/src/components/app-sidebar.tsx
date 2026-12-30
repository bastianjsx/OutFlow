"use client"

import Link from "next/link"
import {
  ArrowLeftRightIcon,
  ChartAreaIcon,
  LayoutDashboardIcon,
  ReceiptTextIcon,
  SettingsIcon,
  WalletIcon,
} from "lucide-react"
import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import { useSession } from "@/components/session-provider"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

export function AppSidebar() {
  const { pendingCount } = useSession()

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/dashboard" />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <WalletIcon aria-hidden className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">Outflow</span>
                <span className="truncate text-xs text-muted-foreground">Expense tracker</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain
          items={[
            { title: "Dashboard", url: "/dashboard", icon: <LayoutDashboardIcon /> },
            { title: "Transactions", url: "/transactions", icon: <ArrowLeftRightIcon /> },
            {
              title: "Receipts",
              url: "/receipts",
              icon: <ReceiptTextIcon />,
              badge: pendingCount,
              badgeLabel: "waiting for review",
            },
            { title: "Analytics", url: "/analytics", icon: <ChartAreaIcon /> },
            { title: "Settings", url: "/settings", icon: <SettingsIcon /> },
          ]}
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  )
}
