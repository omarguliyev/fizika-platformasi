"use client"

import { useSyncExternalStore } from "react"

const THEME_STORAGE_KEY = "rfo-fizika-theme"
const themeListeners = new Set<() => void>()

function getIsDark() {
  return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark"
}

function subscribeToTheme(listener: () => void) {
  themeListeners.add(listener)
  const isDark = window.localStorage.getItem(THEME_STORAGE_KEY) === "dark"
  document.documentElement.classList.toggle("dark-mode", isDark)

  function handleStorage(event: StorageEvent) {
    if (event.key !== THEME_STORAGE_KEY) return
    document.documentElement.classList.toggle("dark-mode", event.newValue === "dark")
    themeListeners.forEach((notify) => notify())
  }

  window.addEventListener("storage", handleStorage)
  return () => {
    themeListeners.delete(listener)
    window.removeEventListener("storage", handleStorage)
  }
}

export function ThemeToggle() {
  const isDark = useSyncExternalStore(subscribeToTheme, getIsDark, () => false)

  function toggleTheme() {
    const nextIsDark = !isDark
    window.localStorage.setItem(THEME_STORAGE_KEY, nextIsDark ? "dark" : "light")
    document.documentElement.classList.toggle("dark-mode", nextIsDark)
    themeListeners.forEach((notify) => notify())
  }

  return (
    <div className="theme-toggle">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "İşıq rejimini aktiv et" : "Qaranlıq rejimi aktiv et"}
        aria-pressed={isDark}
        title={isDark ? "İşıq rejimi" : "Qaranlıq rejim"}
        className="theme-toggle-button"
      >
        {isDark ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <circle cx="12" cy="12" r="4" strokeWidth="1.8" />
            <path strokeLinecap="round" strokeWidth="1.8" d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20.2 15.5A8.5 8.5 0 0 1 8.5 3.8 8.6 8.6 0 1 0 20.2 15.5Z" />
          </svg>
        )}
      </button>
    </div>
  )
}
