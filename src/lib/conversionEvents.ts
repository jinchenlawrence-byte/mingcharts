// These events never need form values, raw errors, URLs or order identifiers in props.
export const conversionEvents = [
  'quick_attempt', 'quick_rejected', 'quick_error',
  'annual_attempt', 'annual_preview_ready', 'annual_full_ready', 'annual_rejected', 'annual_error',
] as const
