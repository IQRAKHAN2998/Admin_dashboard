import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastViewport } from '../components/ui/ToastViewport'
import { MAX_VISIBLE_TOASTS, TOAST_DURATION_MS, getToasts, toast } from './toast'

beforeEach(() => {
  vi.useFakeTimers()
  toast.clear()
})

afterEach(() => {
  toast.clear()
  vi.useRealTimers()
})

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('toast store', () => {
  it('starts empty', () => {
    expect(getToasts()).toHaveLength(0)
  })

  it('adds a toast with its kind and message', () => {
    toast.error('Save failed')

    expect(getToasts()).toMatchObject([{ kind: 'error', message: 'Save failed' }])
  })

  it('does not add an identical message twice and returns the same id', () => {
    const first = toast.error('Save failed')
    const second = toast.error('Save failed')

    expect(second).toBe(first)
    expect(getToasts()).toHaveLength(1)
  })

  it('treats the same text with a different kind as a different toast', () => {
    toast.error('Done')
    toast.success('Done')

    expect(getToasts()).toHaveLength(2)
  })

  it('dismisses one toast and ignores an unknown id', () => {
    const id = toast.info('First')
    toast.info('Second')

    toast.dismiss(999)
    expect(getToasts()).toHaveLength(2)

    toast.dismiss(id)
    expect(getToasts().map((item) => item.message)).toEqual(['Second'])
  })

  it('keeps at most the allowed number, dropping the oldest', () => {
    for (let index = 1; index <= MAX_VISIBLE_TOASTS + 1; index += 1) toast.info(`Message ${index}`)

    const messages = getToasts().map((item) => item.message)
    expect(messages).toHaveLength(MAX_VISIBLE_TOASTS)
    expect(messages).not.toContain('Message 1')
    expect(messages).toContain(`Message ${MAX_VISIBLE_TOASTS + 1}`)
  })

  it('removes a toast once its time is up, and keeps errors longer than other messages', () => {
    toast.success('Saved')
    toast.error('Save failed')

    advance(TOAST_DURATION_MS.success - 1)
    expect(getToasts()).toHaveLength(2)

    advance(1)
    expect(getToasts().map((item) => item.message)).toEqual(['Save failed'])

    advance(TOAST_DURATION_MS.error - TOAST_DURATION_MS.success)
    expect(getToasts()).toHaveLength(0)
  })

  it('restarts the timer when the same message is raised again', () => {
    toast.error('Save failed')
    advance(TOAST_DURATION_MS.error - 1000)

    toast.error('Save failed')
    advance(TOAST_DURATION_MS.error - 1000)
    expect(getToasts()).toHaveLength(1)

    advance(1000)
    expect(getToasts()).toHaveLength(0)
  })

  it('clear removes every toast and cancels their timers', () => {
    toast.error('One')
    toast.info('Two')

    toast.clear()

    expect(getToasts()).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('ToastViewport', () => {
  it('shows nothing until a toast is raised', () => {
    render(<ToastViewport />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('announces errors as alerts and other messages as status messages', () => {
    render(<ToastViewport />)

    act(() => {
      toast.error('Save failed')
      toast.success('Saved')
    })

    expect(screen.getByRole('alert')).toHaveTextContent('Save failed')
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
  })

  it('shows a toast raised from outside React, and removes it when its time is up', () => {
    render(<ToastViewport />)

    act(() => {
      toast.info('Heads up')
    })
    expect(screen.getByText('Heads up')).toBeInTheDocument()

    advance(TOAST_DURATION_MS.info)
    expect(screen.queryByText('Heads up')).not.toBeInTheDocument()
  })

  it('removes a toast with its dismiss button and leaves the others', () => {
    render(<ToastViewport />)
    act(() => {
      toast.info('First')
      toast.info('Second')
    })

    const [dismissFirst] = screen.getAllByRole('button', { name: 'Dismiss message' })
    fireEvent.click(dismissFirst)

    expect(screen.queryByText('First')).not.toBeInTheDocument()
    expect(screen.getByText('Second')).toBeInTheDocument()
  })
})
