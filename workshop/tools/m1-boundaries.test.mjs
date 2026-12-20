// Physics and rule fixtures for the production revision. These do not count as T02 plays.
import R from '@dimforge/rapier3d-compat'
import {afterEach, beforeAll, expect, it} from 'vitest'
import {simulate} from '../engine/world.ts'
import rail from '../../production/levels/L02/6/level.json'
import route from '../../production/levels/L02/6/solution.json'
import kitchen from '../../production/levels/L03/6/level.json'

let sim
beforeAll(async () => { await R.init() })
afterEach(() => sim?.dispose())
function advance(n) {
  for (let i = 0; i < n; ++i) sim.step()
}

function slide(car, destination) {
  expect(sim.grab(car)).toBe(true)
  sim.move(car, destination)
  sim.step()
  sim.release(car)
}

// Use the route only for setup. Inspect the actual clearances independently.
function clearTrack() {
  sim = simulate(structuredClone(rail))
  let car
  for (const action of route.steps) {
    if (action.type === 'down') car = sim.items.find(o => o.s.id === action.target)
    if (action.type === 'up') slide(car, action.world)
  }
  expect(sim.moves).toBe(10)
  expect(sim.count).toBe(0)
  expect(sim.hold.elapsed).toBe(0)
  const targets = sim.items.filter(o => o.s.tags?.includes('obstacle'))
  expect(targets).toHaveLength(3)
  for (const target of targets) {
    expect(Math.abs(target.body.translation().z) - target.size[2] / 2).toBeGreaterThan(.6)
  }
  return car
}

it('G02@6 returns after exactly 0.300 s clear and needs 30 fresh steps after re-clearing', () => {
  const car = clearTrack()
  const end = sim.snapshot().objects.find(o => o.id === car.s.id).position
  for (let i = 1; i <= 18; ++i) {
    sim.step()
    expect(sim.count).toBe(0)
    expect(sim.hold.elapsed).toBe(i)
    expect(sim.hold.events).toBe(0)
  }
  slide(car, car.s.position)
  expect(sim.count).toBe(1)
  expect(sim.hold.elapsed).toBe(0)
  advance(30)
  expect(sim.hold.events).toBe(0)
  slide(car, end)
  advance(29)
  expect(sim.hold.elapsed).toBe(29)
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(sim.hold.events).toBe(1)
  expect(sim.grab(car)).toBe(false)
  expect(sim.undoRail()).toBe(false)
})

it.each(['missing', 'disabled', 'outside', 'touching', 'overlap'])(
  'G02@6 interrupts 29 clear steps with a target %s', fault => {
    const car = clearTrack()
    advance(29)
    expect(sim.hold.elapsed).toBe(29)
    const body = car.body
    if (fault === 'missing') sim.world.removeRigidBody(body)
    else if (fault === 'disabled') body.setEnabled(false)
    else {
      // Off-grid positions are unreachable with normal rail input.
      const edge = (rail.zones[0].size[2] + car.size[2]) / 2
      const z = fault === 'outside' ? 7 : fault === 'touching' ? edge : edge - .0001
      const pose = {...body.translation(), z}
      body.setTranslation(pose, true)
      body.setNextKinematicTranslation(pose)
    }
    sim.step()
    if (fault === 'outside') {
      expect(car.resetting).toBe(true)
      expect(car.escapePosition[2]).toBe(7)
      expect(body.translation().z).toBeCloseTo(car.s.position[2], 5)
    }
    if (fault === 'touching' || fault === 'overlap') expect(sim.count).toBe(1)
    expect(sim.hold.elapsed).toBe(0)
    advance(30)
    expect(sim.hold.events).toBe(0)
  }
)

it.each([42, 43, 44])('G03@6 restores both speeds and counts only live hits for seed %i', seed => {
  for (const first of [0, 1]) {
    sim = simulate({...structuredClone(kitchen), seed})
    const positions = () => sim.snapshot().objects.map(o => o.position)
    const before = positions()
    expect(sim.items.every(o => o.alive)).toBe(true)
    expect(sim.hold.events).toBe(0)
    sim.step()
    const after = positions()
    const speed = (a, b) => Math.hypot(...a.map((v, j) => v - b[j])) * 60
    expect(speed(before[0], after[0])).toBeCloseTo(3.35, 4)
    expect(speed(before[1], after[1])).toBeCloseTo(4.10, 4)
    expect(sim.hold.detail.actual).toBe(0)
    expect(sim.click(sim.items[first])).toBe(true)
    expect(sim.click(sim.items[first])).toBe(false)
    const last = 1 - first
    const waypoint = sim.items[last].waypoint
    sim.step()
    const moved = positions()[last]
    // Seed 43 reaches a waypoint partway through the first accelerated step.
    // Require the remaining distance on that step and full speed on the next.
    if (waypoint && speed(after[last], waypoint) < 5.10) {
      moved.forEach((v, i) => expect(v).toBeCloseTo(waypoint[i], 6))
      sim.step()
      expect(speed(moved, positions()[last])).toBeCloseTo(5.10, 4)
    } else {
      expect(speed(after[last], moved)).toBeCloseTo(5.10, 4)
    }
    expect(sim.hold.detail.actual).toBe(1)
    expect(sim.hold.events).toBe(0)
    expect(sim.click(sim.items[last])).toBe(true)
    sim.step()
    expect(sim.hold.detail.actual).toBe(2)
    expect(sim.hold.events).toBe(1)
    expect(sim.click(sim.items[last])).toBe(false)
    sim.dispose()
  }
})

it('G03@6 does not credit an escaped, resetting or disabled survivor', () => {
  sim = simulate(structuredClone(kitchen))
  const [first, last] = sim.items
  expect(sim.click(first)).toBe(true)
  last.body.setTranslation({x: 6, y: 1, z: 0}, true)
  expect(sim.click(last)).toBe(false)
  sim.step()
  expect(last.resetting).toBe(true)
  expect(last.alive).toBe(true)
  expect(sim.click(last)).toBe(false)
  sim.step()
  expect(sim.hold.detail.actual).toBe(1)
  last.body.setEnabled(false)
  expect(sim.click(last)).toBe(false)
  advance(60)
  expect(sim.hold.events).toBe(0)
})
