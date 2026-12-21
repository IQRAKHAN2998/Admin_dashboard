import { useSyncExternalStore } from 'react'

/**
 * In-app toast messages. The store lives outside React so non-component code (the query client's error
 * handler) can raise a toast. ToastViewport (components/ui/ToastViewport.tsx) renders whatever is in it.
 */

export type ToastKind = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  kind: ToastKind
  message: string
}

/** Older toasts are dropped when more than this many are on screen. */
export const MAX_VISIBLE_TOASTS = 4

/** Errors stay longer than other messages, because they usually need a response. */
export const TOAST_DURATION_MS: Record<ToastKind, number> = {
  success: 5000,
  info: 5000,
  error: 8000,
}

let toasts: readonly Toast[] = []
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()

function publish(next: readonly Toast[]): void {
  toasts = next
  listeners.forEach((listener) => listener())
}

function stopTimer(id: number): void {
  const timer = timers.get(id)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

function startTimer(id: number, durationMs: number): void {
  stopTimer(id)
  timers.set(
    id,
    setTimeout(() => dismissToast(id), durationMs),
  )
}

/**
 * Show a message. A toast with the same kind and text that is already visible is not added again; its timer
 * restarts instead, so a repeated failure does not stack up identical messages. Returns the toast's id.
 */
export function showToast(kind: ToastKind, message: string, durationMs: number = TOAST_DURATION_MS[kind]): number {
  const existing = toasts.find((item) => item.kind === kind && item.message === message)
  if (existing) {
    startTimer(existing.id, durationMs)
    return existing.id
  }

  const created: Toast = { id: nextId++, kind, message }
  let next = [...toasts, created]
  while (next.length > MAX_VISIBLE_TOASTS) {
    const [oldest, ...rest] = next
    stopTimer(oldest.id)
    next = rest
  }
  publish(next)
  startTimer(created.id, durationMs)
  return created.id
}

export function dismissToast(id: number): void {
  stopTimer(id)
  if (toasts.some((item) => item.id === id)) {
    publish(toasts.filter((item) => item.id !== id))
  }
}

export function clearToasts(): void {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  if (toasts.length > 0) publish([])
}

export function getToasts(): readonly Toast[] {
  return toasts
}

export const toast = {
  success: (message: string) => showToast('success', message),
  error: (message: string) => showToast('error', message),
  info: (message: string) => showToast('info', message),
  dismiss: dismissToast,
  clear: clearToasts,
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The toasts currently on screen. Re-renders the caller whenever they change. */
export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(subscribe, getToasts, getToasts)
}
