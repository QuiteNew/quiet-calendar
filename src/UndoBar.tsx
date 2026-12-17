interface Props {
  message: string
  onUndo: () => void
  /** Keeps the bar up while the pointer or focus is on it. */
  onHold: (holding: boolean) => void
}

/** A short-lived bar at the bottom with a way to take something back. */
export function UndoBar({ message, onUndo, onHold }: Props) {
  return (
    <div
      className="undo-bar"
      role="status"
      onPointerEnter={() => onHold(true)}
      onPointerLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
      onBlur={() => onHold(false)}
    >
      <span>{message}</span>
      <button onClick={onUndo}>Undo</button>
    </div>
  )
}
