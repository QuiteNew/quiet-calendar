import { Icon } from '../Icon'
import type { ChecklistItem } from '../calendar/types'
import { RewardFields } from '../streaks/RewardFields'
import { draftsOf, type RewardDraft } from '../streaks/rewards'

/** The rewards of the items in a checklist's sheet. */
export interface ItemRewards {
  /** Those changed in the sheet, by the id of their item. */
  drafts: Record<string, RewardDraft[]>
  onChange: (item: string, rewards: RewardDraft[]) => void
  /** The item whose rewards are open. */
  open?: string
  onOpen: (item?: string) => void
  /** How often in a row an item was done by now. */
  runOf: (item: ChecklistItem) => number
}

/** The items in a checklist's sheet, to rename, move and give rewards. */
export function SheetItems({
  items,
  onRename,
  onMove,
  rewards,
}: {
  items: ChecklistItem[]
  onRename: (id: string, title: string) => void
  onMove: (i: number, by: -1 | 1) => void
  /** Missing where items can't earn any. */
  rewards?: ItemRewards
}) {
  return (
    <fieldset className="field">
      <legend>Items</legend>
      <ul className="sheet-items">
        {items.map((item, i) => {
          const written = rewards?.drafts[item.id] ?? draftsOf(item.rewards)
          const open = rewards?.open === item.id
          return (
            <li key={item.id}>
              <input
                value={item.title}
                onChange={(e) => onRename(item.id, e.target.value)}
                aria-label={`Name of item ${i + 1}`}
              />
              {rewards && (
                <button
                  type="button"
                  className="icon-button check-remove"
                  aria-label={`Rewards for “${item.title}”${
                    written.length > 0 ? `, ${written.length}` : ''
                  }`}
                  title="Rewards"
                  aria-expanded={open}
                  data-on={written.length > 0 || undefined}
                  onClick={() => rewards.onOpen(open ? undefined : item.id)}
                >
                  <Icon name="gift" />
                </button>
              )}
              <button
                type="button"
                className="icon-button check-remove"
                aria-label={`Move “${item.title}” up`}
                disabled={i === 0}
                onClick={() => onMove(i, -1)}
              >
                <Icon name="up" />
              </button>
              <button
                type="button"
                className="icon-button check-remove"
                aria-label={`Move “${item.title}” down`}
                disabled={i === items.length - 1}
                onClick={() => onMove(i, 1)}
              >
                <Icon name="down" />
              </button>
              {rewards && open && (
                <RewardFields
                  rewards={written}
                  run={rewards.runOf(item)}
                  onChange={(x) => rewards.onChange(item.id, x)}
                />
              )}
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
