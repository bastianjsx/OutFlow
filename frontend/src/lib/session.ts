// Keeps the sign-in token in the browser and tells the app when it changes.
const KEY = "outflow-token"
const listeners = new Set<() => void>()
let isExpired = false

export function getToken() {
  return localStorage.getItem(KEY)
}

export function setToken(token: string) {
  isExpired = false
  localStorage.setItem(KEY, token)
  listeners.forEach((listener) => listener())
}

export function clearToken(reason?: "expired") {
  isExpired = reason === "expired"
  localStorage.removeItem(KEY)
  listeners.forEach((listener) => listener())
}

// True when the backend ended the session, so the sign-in page can explain why.
export function wasSessionExpired() {
  return isExpired
}

export function subscribeToToken(listener: () => void) {
  listeners.add(listener)
  window.addEventListener("storage", listener) // signed out in another browser tab
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}
