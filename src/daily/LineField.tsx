/** A field for the line of a day. It grows with it, and Enter is done. */
export function LineField({
  label,
  text,
  placeholder,
  onText,
}: {
  label: string
  text: string
  placeholder?: string
  onText: (text: string) => void
}) {
  return (
    <textarea
      className="line-text"
      rows={1}
      value={text}
      placeholder={placeholder}
      aria-label={label}
      maxLength={500}
      onChange={(e) => onText(e.target.value)}
      onBlur={() => {
        if (text.trim() !== text) onText(text.trim())
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}
