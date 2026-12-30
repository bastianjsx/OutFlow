import type { Metadata } from "next"
import { DashboardPageClient } from "@/components/dashboard/dashboard-page-client"

export const metadata: Metadata = { title: "Dashboard" }

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Dashboard</h1>
      <DashboardPageClient />
    </>
  )
}
