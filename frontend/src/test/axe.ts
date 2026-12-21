import axe from 'axe-core'

/**
 * Runs axe-core on a rendered element and returns a readable list of problems (an empty list means none).
 *
 * Component tests and page tests differ in two rules:
 * - color-contrast is always off here, because jsdom has no layout. Contrast is checked in a real browser (see NOTES.md, Phase 5).
 * - region (every content block sits inside a landmark) is off for a single component. A page rendered inside the app
 *   shell has its landmarks, so page tests pass { pageLevel: true } to keep this rule on.
 */
export async function accessibilityProblems(element: Element, options: { pageLevel?: boolean } = {}): Promise<string[]> {
  const results = await axe.run(element, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: options.pageLevel === true },
    },
  })
  return results.violations.map(
    (violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} element(s))`,
  )
}
