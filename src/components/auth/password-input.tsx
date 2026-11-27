"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/input"

const eyeOpen = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth="2"
    stroke="currentColor"
    className="w-5 h-5"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
    />
  </svg>
)

const eyeClosed = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth="2"
    stroke="currentColor"
    className="w-5 h-5"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M13.875 18.825A18.6 18.6 0 0112 19c-4.714 0-7.391-2.442-9.118-6.175C4.04 14.368 5.09 12 7.5 12s3.46 2.368 5.375 5.825c.472.85 1.19 1.483 2.083 1.825.893-.343 1.61-.976 2.042-1.825A10 10 0 0012 12c3.86 0 6.928-2.368 8.75-5.625.432-.85 1.15-1.483 2.042-1.825A9.5 9.5 0 0119.5 12c0 4.714-2.391 7.391-6.125 9.118zM15 7.5a3 3 0 11-6 0 3 3 0 016 0z"
    />
  </svg>
)

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  id: string
  label: string
  placeholder?: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  minLength?: number
  disabled?: boolean
  showToggle?: boolean
}

export function PasswordInput({
  id,
  label,
  placeholder = "••••••••",
  value,
  onChange,
  required = true,
  minLength,
  disabled = false,
  showToggle = true,
  ...props
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = React.useState(false)

  const toggleVisibility = () => {
    setShowPassword((prev) => !prev)
  }

  const toggleId = `${id}-toggle`
  const inputType = showPassword ? "text" : "password"
  const toggleLabel = showPassword ? "Şifrəni gizlət" : "Şifrəni göstər"

  return (
    <div className="relative">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={inputType}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          minLength={minLength}
          disabled={disabled}
          className="pr-10"
          aria-label={label}
          {...props}
        />
        {showToggle && (
          <button
            type="button"
            id={toggleId}
            onClick={toggleVisibility}
            disabled={disabled}
            aria-label={toggleLabel}
            aria-pressed={showPassword}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 rounded"
            title={toggleLabel}
          >
            {showPassword ? eyeClosed : eyeOpen}
          </button>
        )}
      </div>
    </div>
  )
}
