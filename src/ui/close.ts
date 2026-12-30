export const closeIcon = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"/></svg>`

// Callers supply only static attributes used by their existing event handlers.
export function closeButton(label: string, attributes = '') {
  return `<button type="button" class="wr-close-btn" aria-label="${label}" ${attributes}>${closeIcon}</button>`
}
