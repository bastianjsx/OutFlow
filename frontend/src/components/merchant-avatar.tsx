import Image from "next/image"

// Only logos saved in this project. Asking an outside logo service would share what you buy.
const LOGOS: Record<string, string> = {
  airbnb: "airbnb-com",
  amazon: "amazon-com",
  apple: "apple-com",
  doordash: "doordash-com",
  figma: "figma-com",
  github: "github-com",
  google: "google-com",
  "google play": "google-com",
  netflix: "netflix-com",
  notion: "notion-so",
  openai: "openai-com",
  shell: "shell-com",
  spotify: "spotify-com",
  starbucks: "starbucks-com",
  uber: "uber-com",
}

export function MerchantAvatar({ merchant }: { merchant: string }) {
  const name = merchant.trim().toLowerCase()
  if (Object.hasOwn(LOGOS, name)) {
    return (
      <Image
        src={`/logos/${LOGOS[name]}.png`}
        alt=""
        width={36}
        height={36}
        className="size-9 shrink-0 rounded-lg object-contain"
        unoptimized
      />
    )
  }
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-medium text-muted-foreground"
    >
      {[...merchant.trim()][0]?.toUpperCase() ?? "?"}
    </span>
  )
}
