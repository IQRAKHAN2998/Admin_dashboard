import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * List pages keep their filters and page number in the URL (?q=ada&status=blocked&page=2), so a reload, a
 * bookmark, and the browser's Back and Forward buttons all restore what was on screen.
 *
 * Rules every page follows:
 * - A value equal to its default is left out of the URL, so the plain page address stays clean.
 * - A value that is not valid (an unknown status, page=abc) is ignored and the default is used.
 */

/** Changes to make to the query string. A null value removes the parameter. */
export type ParamPatch = Record<string, string | null>

export interface UpdateOptions {
  /** Replace the current history entry instead of adding one. Used while typing, so Back skips keystrokes. */
  replace?: boolean
}

const PAGE_PATTERN = /^[1-9]\d{0,5}$/
const ID_PATTERN = /^[1-9]\d{0,9}$/
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function useUrlParams() {
  const [searchParams, setSearchParams] = useSearchParams()

  function update(patch: ParamPatch, options: UpdateOptions = {}): void {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace: options.replace ?? false },
    )
  }

  return { searchParams, update }
}

/** The parameter's value when it is one of the allowed choices, otherwise the fallback. */
export function readChoice<T extends string, F extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
  fallback: F,
): T | F {
  const value = params.get(key)
  return allowed.find((choice) => choice === value) ?? fallback
}

/** The page number from ?page=. Anything that is not a whole number of 1 or more is page 1. */
export function readPage(params: URLSearchParams): number {
  const value = params.get('page')
  return value !== null && PAGE_PATTERN.test(value) ? Number(value) : 1
}

/** The ?page= value to write for a page. Page 1 is the default, so it is left out. */
export function pageParam(page: number): string | null {
  return page > 1 ? String(page) : null
}

/** A positive whole number such as a record id, or null when the parameter is missing or not one. */
export function readId(params: URLSearchParams, key: string): number | null {
  const value = params.get(key)
  return value !== null && ID_PATTERN.test(value) ? Number(value) : null
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

/** A valid YYYY-MM-DD date from the URL, or an empty string (no date chosen). */
export function readDate(params: URLSearchParams, key: string): string {
  const value = params.get(key)
  return value !== null && isIsoDate(value) ? value : ''
}

/**
 * Like readDate, but for a field that has a default. A missing or invalid parameter gives the fallback.
 * An empty parameter (?from=) is kept as an empty string, because it means the person cleared the field.
 */
export function readDateOrDefault(params: URLSearchParams, key: string, fallback: string): string {
  const value = params.get(key)
  if (value === null) return fallback
  if (value === '') return ''
  return isIsoDate(value) ? value : fallback
}

const MAX_TRACKED_WRITES = 50

/**
 * State for a search box whose value lives in the URL.
 *
 * The box keeps its own text, so typing is never interrupted by the router updating a moment later. Each change is
 * written to the URL through commit. When the URL changes for any other reason (Back, Forward, a link to the plain
 * page address), the text follows the URL. Values this hook wrote itself are remembered and skipped, so a slow URL
 * update cannot overwrite characters typed since.
 */
export function useSyncedText(urlValue: string, commit: (value: string) => void): readonly [string, (value: string) => void] {
  const [text, setText] = useState(urlValue)
  const ownWrites = useRef<string[]>([])

  useEffect(() => {
    const index = ownWrites.current.indexOf(urlValue)
    if (index !== -1) {
      ownWrites.current = ownWrites.current.slice(index + 1)
      return
    }
    ownWrites.current = []
    setText(urlValue)
  }, [urlValue])

  function change(value: string): void {
    setText(value)
    ownWrites.current = [...ownWrites.current, value].slice(-MAX_TRACKED_WRITES)
    commit(value)
  }

  return [text, change] as const
}

interface ClampPageArgs {
  page: number
  /** Total rows from the server, or undefined until a result has loaded. */
  total: number | undefined
  pageSize: number
  /** True only when the result belongs to the current page and filters (not placeholder data from the previous ones). */
  ready: boolean
  onClamp: (lastPage: number) => void
}

/**
 * If the URL asks for a page past the end (an old bookmark, or rows deleted since), move to the last page.
 * The server answers such a request with an empty page, so without this the person would see "No results".
 */
export function useClampPage({ page, total, pageSize, ready, onClamp }: ClampPageArgs): void {
  const onClampRef = useRef(onClamp)
  useEffect(() => {
    onClampRef.current = onClamp
  })

  useEffect(() => {
    if (!ready || total === undefined) return
    const lastPage = Math.max(1, Math.ceil(total / pageSize))
    if (page > lastPage) onClampRef.current(lastPage)
  }, [page, total, pageSize, ready])
}
