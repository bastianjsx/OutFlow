import { useCallback, useEffect, useState } from "react"
import { errorMessage } from "@/lib/api"

type Load<T> = () => Promise<T>
// "dataFrom" is the load that gave the data. After an error that can be an older one.
type Result<T> = { load: Load<T>; attempt: number; data?: T; dataFrom?: Load<T>; error?: string }

// Loads data when the component appears and again when "load" changes.
// "load" must be a fixed function: one from "api", or one inside useCallback.
// While new data loads, "data" is still the old data.
// "error" means there is nothing right to show. "refreshError" means loading the same thing again
// failed, so "data" is still useful but can be out of date: show it with a RefreshFailed.
export function useLoad<T>(load: Load<T>) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)

  useEffect(() => {
    let isCurrent = true // false when a newer request has started
    load().then(
      (data) => {
        if (isCurrent) setResult({ load, attempt, data, dataFrom: load })
      },
      (error: unknown) => {
        if (isCurrent) {
          setResult((old) => ({
            load,
            attempt,
            data: old?.data,
            dataFrom: old?.dataFrom,
            error: errorMessage(error),
          }))
        }
      }
    )
    return () => {
      isCurrent = false
    }
  }, [load, attempt])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])
  const isLoading = !result || result.load !== load || result.attempt !== attempt

  const failure = isLoading ? undefined : result.error
  const hasRightData = result?.dataFrom === load

  return {
    data: result?.data,
    error: hasRightData ? undefined : failure,
    refreshError: hasRightData ? failure : undefined,
    isLoading,
    reload,
  }
}
