import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  isIsoDate,
  pageParam,
  readChoice,
  readDate,
  readDateOrDefault,
  readId,
  readPage,
  useClampPage,
  useSyncedText,
  useUrlParams,
} from './urlState'

function params(query: string): URLSearchParams {
  return new URLSearchParams(query)
}

describe('readChoice', () => {
  const allowed = ['active', 'blocked'] as const

  it('returns the value when it is allowed', () => {
    expect(readChoice(params('status=blocked'), 'status', allowed, 'all')).toBe('blocked')
  })

  it('returns the fallback when the parameter is missing, unknown, or differs only by case', () => {
    expect(readChoice(params(''), 'status', allowed, 'all')).toBe('all')
    expect(readChoice(params('status=bogus'), 'status', allowed, 'all')).toBe('all')
    expect(readChoice(params('status=Blocked'), 'status', allowed, 'all')).toBe('all')
    expect(readChoice(params('status='), 'status', allowed, 'all')).toBe('all')
  })
})

describe('readPage and pageParam', () => {
  it.each([
    ['page=2', 2],
    ['page=15', 15],
    ['', 1],
    ['page=0', 1],
    ['page=-3', 1],
    ['page=abc', 1],
    ['page=2.5', 1],
    ['page=1e3', 1],
    ['page=02', 1],
    ['page=', 1],
    ['page=99999999999', 1],
  ])('reads %j as page %i', (query, expected) => {
    expect(readPage(params(query))).toBe(expected)
  })

  it('leaves page 1 out of the URL and writes the others', () => {
    expect(pageParam(1)).toBeNull()
    expect(pageParam(0)).toBeNull()
    expect(pageParam(3)).toBe('3')
  })
})

describe('readId', () => {
  it('reads a positive whole number', () => {
    expect(readId(params('customer=7'), 'customer')).toBe(7)
  })

  it.each(['', 'customer=0', 'customer=-1', 'customer=abc', 'customer=1.5', 'customer='])(
    'returns null for %j',
    (query) => {
      expect(readId(params(query), 'customer')).toBeNull()
    },
  )
})

describe('dates', () => {
  it('accepts real calendar dates only', () => {
    expect(isIsoDate('2026-12-20')).toBe(true)
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('2026-1-5')).toBe(false)
    expect(isIsoDate('not-a-date')).toBe(false)
    expect(isIsoDate('')).toBe(false)
  })

  it('readDate gives the date, or an empty string when it is missing or invalid', () => {
    expect(readDate(params('created_from=2026-12-01'), 'created_from')).toBe('2026-12-01')
    expect(readDate(params(''), 'created_from')).toBe('')
    expect(readDate(params('created_from=garbage'), 'created_from')).toBe('')
  })

  it('readDateOrDefault uses the fallback for a missing or invalid value but keeps a cleared field empty', () => {
    expect(readDateOrDefault(params('from=2026-12-01'), 'from', '2026-11-21')).toBe('2026-12-01')
    expect(readDateOrDefault(params(''), 'from', '2026-11-21')).toBe('2026-11-21')
    expect(readDateOrDefault(params('from=garbage'), 'from', '2026-11-21')).toBe('2026-11-21')
    expect(readDateOrDefault(params('from='), 'from', '2026-11-21')).toBe('')
  })
})

/** Shows the current address, so a test can read what a hook wrote to the URL. */
function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

describe('useUrlParams', () => {
  function Harness() {
    const { searchParams, update } = useUrlParams()
    return (
      <div>
        <p data-testid="q">{searchParams.get('q') ?? '(none)'}</p>
        <button onClick={() => update({ q: 'ada', page: '2' })}>set</button>
        <button onClick={() => update({ page: null })}>clear page</button>
        <button onClick={() => update({ q: 'bob' }, { replace: true })}>replace</button>
        <LocationProbe />
      </div>
    )
  }

  function renderAt(path: string) {
    const router = createMemoryRouter([{ path: '/list', element: <Harness /> }], { initialEntries: [path] })
    render(<RouterProvider router={router} />)
    return router
  }

  it('adds, changes, and removes parameters while keeping the others', async () => {
    const user = userEvent.setup()
    renderAt('/list?status=blocked')

    await user.click(screen.getByRole('button', { name: 'set' }))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/list\?status=blocked&q=ada&page=2$/)

    await user.click(screen.getByRole('button', { name: 'clear page' }))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/list\?status=blocked&q=ada$/)
  })

  it('adds a history entry by default and replaces the current one when asked', async () => {
    const user = userEvent.setup()
    const router = renderAt('/list')

    await user.click(screen.getByRole('button', { name: 'set' }))
    expect(router.state.historyAction).toBe('PUSH')

    await user.click(screen.getByRole('button', { name: 'replace' }))
    expect(router.state.historyAction).toBe('REPLACE')
  })
})

describe('useSyncedText', () => {
  /** A search box backed by the URL, the way the list pages use it. */
  function SearchBox() {
    const { searchParams, update } = useUrlParams()
    const urlValue = searchParams.get('q') ?? ''
    const [text, setText] = useSyncedText(urlValue, (value) => update({ q: value || null }, { replace: true }))
    return (
      <div>
        <input aria-label="Search" value={text} onChange={(event) => setText(event.target.value)} />
        <LocationProbe />
      </div>
    )
  }

  function renderBox(path: string) {
    const router = createMemoryRouter([{ path: '/list', element: <SearchBox /> }], { initialEntries: [path] })
    render(<RouterProvider router={router} />)
    return router
  }

  it('starts with the value from the URL', () => {
    renderBox('/list?q=ada')

    expect(screen.getByLabelText('Search')).toHaveValue('ada')
  })

  it('keeps every typed character and writes the text to the URL', async () => {
    const user = userEvent.setup()
    renderBox('/list')

    await user.type(screen.getByLabelText('Search'), 'lovelace')

    expect(screen.getByLabelText('Search')).toHaveValue('lovelace')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/list\?q=lovelace$/)
  })

  it('removes the parameter when the box is emptied', async () => {
    const user = userEvent.setup()
    renderBox('/list?q=ada')

    await user.clear(screen.getByLabelText('Search'))

    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/list$/)
  })

  it('follows the URL when it changes from outside, such as Back or a link to the plain page address', async () => {
    const user = userEvent.setup()
    const router = renderBox('/list')
    await user.type(screen.getByLabelText('Search'), 'ada')

    await act(async () => {
      await router.navigate('/list?q=bob')
    })
    expect(screen.getByLabelText('Search')).toHaveValue('bob')

    await act(async () => {
      await router.navigate('/list')
    })
    expect(screen.getByLabelText('Search')).toHaveValue('')
  })
})

describe('useClampPage', () => {
  function setup(args: { page: number; total: number | undefined; ready: boolean }) {
    const onClamp = vi.fn()
    const hook = renderHook((props: typeof args) => useClampPage({ ...props, pageSize: 10, onClamp }), {
      initialProps: args,
    })
    return { onClamp, ...hook }
  }

  it('moves to the last page when the page is past the end', () => {
    const { onClamp } = setup({ page: 9, total: 25, ready: true })

    expect(onClamp).toHaveBeenCalledWith(3)
  })

  it('treats an empty result as one page', () => {
    const { onClamp } = setup({ page: 4, total: 0, ready: true })

    expect(onClamp).toHaveBeenCalledWith(1)
  })

  it('does nothing for a page inside the range, including the last page', () => {
    const inside = setup({ page: 3, total: 25, ready: true })
    expect(inside.onClamp).not.toHaveBeenCalled()
  })

  it('waits until the result belongs to the current page', () => {
    const loading = setup({ page: 9, total: 25, ready: false })
    expect(loading.onClamp).not.toHaveBeenCalled()

    const noTotal = setup({ page: 9, total: undefined, ready: true })
    expect(noTotal.onClamp).not.toHaveBeenCalled()
  })

  it('acts when the result arrives', () => {
    const { onClamp, rerender } = setup({ page: 9, total: undefined, ready: false })
    expect(onClamp).not.toHaveBeenCalled()

    rerender({ page: 9, total: 25, ready: true })

    expect(onClamp).toHaveBeenCalledWith(3)
  })
})
