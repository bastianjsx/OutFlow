import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import type { User } from "@/lib/types"

// The Google profile photo, or the first letters of the name.
export function UserAvatar({ user, className }: { user: User; className?: string }) {
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join("")
  return (
    <Avatar className={className}>
      {user.picture && <AvatarImage src={user.picture} alt="" referrerPolicy="no-referrer" />}
      <AvatarFallback>{initials || "?"}</AvatarFallback>
    </Avatar>
  )
}
