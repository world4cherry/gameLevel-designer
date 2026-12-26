// Only the trial harness knows which authored data to load. Keep this out
// of production and leave both the frozen Level and the generated art intact.
export const bounds = {
  L01: [[-4, -.5, -3.5], [4, 3.5, 3.5]],
  L02: [[-4.6, -.42, -3.5], [4.6, 1.5, 3.5]],
  L03: [[-4, -.5, -3.5], [4, 2.5, 3.5]]
}
export const profiles = {A:'parallel@1', B:'mild@1', C:'natural@1'}

export function trial(source, code) {
  if (!Object.hasOwn(bounds,source.id) || source.revision !== 6 || !Object.hasOwn(profiles,code))
    throw new Error('Unknown sample or lens')
  const [min,max]=bounds[source.id]
  return {...source,scene:{...source.scene,
    camera:code==='A'?'orthographic':'perspective',
    framing:{profile:profiles[code], min, max}}}
}
