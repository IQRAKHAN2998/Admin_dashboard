import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.cookie = 'csrf_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  document.documentElement.className = ''
  window.localStorage.clear()
})

// Why this exists: the Vitest jsdom environment replaces AbortController and AbortSignal with jsdom's classes,
// but Request is still Node's (undici). React Router creates navigation requests with a jsdom AbortSignal, and
// Node's Request rejects it with "Expected signal ... to be an instance of AbortSignal".
//
// Fix: never hand a signal to the native constructor. The constructor gets init without its signal, and the
// original signal is attached to the instance afterwards, so request.signal still reports aborts from the router.
// The native constructor is never asked to validate a foreign signal, so no class comparison is needed.
const NativeRequest = globalThis.Request

class CompatRequest extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    const { signal, ...rest }: RequestInit = init ?? {}
    super(input, rest)
    if (signal) {
      Object.defineProperty(this, 'signal', { value: signal, configurable: true })
    }
  }
}

globalThis.Request = CompatRequest
