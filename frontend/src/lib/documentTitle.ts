import { useEffect } from 'react'

export const APP_NAME = 'Admin Dashboard'

/** The browser tab title for a page, for example "Customers · Admin Dashboard". */
export function documentTitle(page: string): string {
  return `${page} · ${APP_NAME}`
}

/**
 * Sets the tab title while a page is shown, so screen reader users and people with many tabs open can tell pages apart.
 * The previous title is restored when the page goes away. Call it before any early return in a page component.
 */
export function useDocumentTitle(page: string): void {
  useEffect(() => {
    const previous = document.title
    document.title = documentTitle(page)
    return () => {
      document.title = previous
    }
  }, [page])
}
