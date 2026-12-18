import type {XYZ} from './types'
import schema from '../contracts/Level.schema.json'

/** Gameplay bounds apply to targets, not to decorative scenery outside the play area. */
export function outside(position:XYZ) {
  return schema.definitions.playArea.items.some(({minimum, maximum},i) =>
    !(minimum<=position[i] && position[i]<=maximum))
}
