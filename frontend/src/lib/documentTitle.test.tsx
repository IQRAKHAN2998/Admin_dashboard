import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { documentTitle, useDocumentTitle } from './documentTitle'

describe('documentTitle', () => {
  it('appends the application name', () => {
    expect(documentTitle('Customers')).toBe('Customers · Admin Dashboard')
  })
})

describe('useDocumentTitle', () => {
  it('sets the page title and restores the previous title when the page goes away', () => {
    document.title = 'Before'

    const { unmount } = renderHook(() => useDocumentTitle('Customers'))
    expect(document.title).toBe('Customers · Admin Dashboard')

    unmount()
    expect(document.title).toBe('Before')
  })

  it('updates the title when the page name changes', () => {
    document.title = 'Before'

    const { rerender, unmount } = renderHook(({ page }: { page: string }) => useDocumentTitle(page), {
      initialProps: { page: 'Customer' },
    })
    rerender({ page: 'Ada Lovelace' })
    expect(document.title).toBe('Ada Lovelace · Admin Dashboard')

    unmount()
    expect(document.title).toBe('Before')
  })
})
