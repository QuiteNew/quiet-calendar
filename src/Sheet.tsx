import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A glass sheet over the page: centred on larger screens, sliding up from the
 * bottom on phones. It is a native dialog, so focus stays inside it, Esc
 * closes it and screen readers announce it. Clicking outside closes it too.
 * The element marked with data-autofocus gets the focus when it opens, and
 * again when `shows` changes while it is open, such as when it moves from
 * one entry to another.
 */
export function Sheet({
  open,
  onClose,
  label,
  shows,
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  shows?: string
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (!open) {
      if (d.open) d.close()
      return
    }
    if (!d.open) d.showModal()
    // Opening moves focus to the first control; the field to type in first
    // is marked instead.
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [open, shows])

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        // The dialog itself only receives clicks on the dimmed area around it.
        if (e.target === dialog.current) onClose()
      }}
    >
      {open && <div className="sheet-body">{children}</div>}
    </dialog>
  )
}
