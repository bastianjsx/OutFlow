"use client"

import { Fragment } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

const LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  transactions: "Transactions",
  receipts: "Receipts",
  analytics: "Analytics",
  settings: "Settings",
}

export function DynamicBreadcrumb() {
  const segments = usePathname().split("/").filter(Boolean)

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, index) => {
          const label = LABELS[segment] ?? "Details" // an ID, such as in /receipts/[id]
          if (index === segments.length - 1) {
            return (
              <BreadcrumbItem key={segment}>
                <BreadcrumbPage>{label}</BreadcrumbPage>
              </BreadcrumbItem>
            )
          }
          const href = "/" + segments.slice(0, index + 1).join("/")
          return (
            <Fragment key={segment}>
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link href={href} />}>{label}</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
