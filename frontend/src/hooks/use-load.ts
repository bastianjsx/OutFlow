import { useCallback, useEffect, useState } from "react"
import { errorMessage } from "@/lib/api"

type Result<T> = { load: () => Promise<T>; attempt: number; data?: T; error?: string }

// Loads data when the component appears and again when "load" changes.
// "load" must be a fixed function: one from "api", or one inside useCallback.
// While new data loads, "data" is still the old data.
export function useLoad<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)

  useEffect(() => {
    let isCurrent = true // false when a newer request has started
    load().then(
      (data) => {
        if (isCurrent) setResult({ load, attempt, data })
      },
      (error: unknown) => {
        if (isCurrent) {
          setResult((old) => ({ load, attempt, data: old?.data, error: errorMessage(error) }))
        }
      }
    )
    return () => {
      isCurrent = false
    }
  }, [load, attempt])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])
  const isLoading = !result || result.load !== load || result.attempt !== attempt

  return { data: result?.data, error: isLoading ? undefined : result.error, isLoading, reload }
}
