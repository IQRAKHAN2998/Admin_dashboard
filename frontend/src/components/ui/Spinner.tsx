interface SpinnerProps {
  size?: 'sm' | 'md'
  /** What is loading, for example "Loading orders". Announced to screen readers and, unless hidden, shown on screen. */
  label?: string
  /** Show the label on screen as well as to screen readers. Buttons turn this off so they keep their compact look. */
  showLabel?: boolean
  className?: string
}

export function Spinner({ size = 'md', label = 'Loading', showLabel = true, className = '' }: SpinnerProps) {
  const dimensions = size === 'sm' ? 'h-4 w-4 border-2' : 'h-8 w-8 border-[3px]'
  return (
    <span role="status" aria-label={label} className={`inline-flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300 ${className}`}>
      <span
        aria-hidden="true"
        className={`inline-block motion-safe:animate-spin rounded-full border-current border-t-transparent ${dimensions}`}
      />
      {showLabel && <span>{label}</span>}
    </span>
  )
}
