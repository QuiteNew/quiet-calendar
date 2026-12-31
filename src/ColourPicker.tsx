import { COLOURS, hueOf } from './colours'

/** Picks a colour for something, or leaves it in the app's. */
export function ColourPicker({
  colour,
  onChange,
}: {
  colour?: string
  onChange: (colour: string | undefined) => void
}) {
  const hue = hueOf({ colour })
  return (
    <fieldset className="field">
      <legend>Colour</legend>
      <div className="hues">
        {[{ id: undefined, name: 'The app’s colour' }, ...COLOURS].map((x) => (
          <label key={x.name} data-hue={x.id} title={x.name}>
            <input
              type="radio"
              name="colour"
              checked={hue === x.id}
              onChange={() => onChange(x.id)}
            />
            <span className="visually-hidden">{x.name}</span>
          </label>
        ))}
      </div>
      <small className="field-hint">
        {COLOURS.find((x) => x.id === hue)?.name ?? 'The same as the app'}
      </small>
    </fieldset>
  )
}
