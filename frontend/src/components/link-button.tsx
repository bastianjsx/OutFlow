import Link from "next/link"
import type { VariantProps } from "class-variance-authority"
import { buttonVariants } from "@/components/ui/button"

// Looks like a button, but is a link: it opens a page, also in a new tab.
export function LinkButton({
  variant = "outline",
  size,
  ...props
}: { href: string; children: React.ReactNode } & VariantProps<typeof buttonVariants>) {
  return <Link className={buttonVariants({ variant, size })} {...props} />
}
