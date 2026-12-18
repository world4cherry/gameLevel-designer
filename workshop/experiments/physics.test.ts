import R from '@dimforge/rapier3d-compat'
import { beforeAll, expect, test } from 'vitest'

// A03: isolated Rapier WASM experiments, SI units. No player or rule code.
const hz = 60
beforeAll(async () => { await R.init() })

function simulate<T>(gravityY: number, run: (world: R.World) => T): T {
  const world = new R.World({ x: 0, y: gravityY, z: 0 })
  try {
    world.timestep = 1 / hz
    return run(world)
  } finally {
    world.free()
  }
}

function report(name: string, measurements: object, assertions: Record<string, boolean>) {
  console.log(JSON.stringify({ id: 'A03', name, rapier: R.version(), hz, measurements, assertions }))
  for (const [label, passed] of Object.entries(assertions)) expect.soft(passed, label).toBe(true)
}

function table(world: R.World) {
  const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.25, 0))
  return world.createCollider(R.ColliderDesc.cuboid(30, 0.25, 5), body)
}

function drop(restitution: number) {
  return simulate(-9.81, world => {
    const floor = table(world)
    floor.setRestitution(restitution)
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 3, 0))
    const ball = world.createCollider(R.ColliderDesc.ball(0.5).setRestitution(restitution), body)
    let contactStep = 0, minY = 3, peakAboveRestM = 0, stillSteps = 0
    for (let step = 1; step <= 6 * hz; step++) {
      world.step()
      const y = body.translation().y
      minY = Math.min(minY, y)
      if (!contactStep) world.contactPair(ball, floor, m => {
        if (m.numSolverContacts() > 0) contactStep = step
      })
      if (contactStep && step > contactStep) peakAboveRestM = Math.max(peakAboveRestM, y - 0.5)
      const v = body.linvel(), w = body.angvel()
      stillSteps = Math.hypot(v.x, v.y, v.z) <= 0.05 && Math.hypot(w.x, w.y, w.z) <= 0.1
        ? stillSteps + 1 : 0
    }
    return { restitution, contactStep, minY, finalY: body.translation().y, finalVy: body.linvel().y, stillSteps, peakAboveRestM }
  })
}

test('A03 dynamic sphere stops on a fixed table', () => {
  const d = drop(0)
  report('table', d, {
    contact: d.contactStep > 0,
    blocked: d.minY > 0.45 && Math.abs(d.finalY - 0.5) < 0.01,
    'still for last second': d.stillSteps >= hz,
  })
})

test('A03 rebound height increases with restitution', () => {
  const low = drop(0.2), high = drop(0.8)
  report('restitution', { low, high }, {
    'both hit': low.contactStep > 0 && high.contactStep > 0,
    'higher rebound': high.peakAboveRestM > low.peakAboveRestM && low.peakAboveRestM > 0,
  })
})

test('A03 gravity changes free fall over 0.5 s', () => {
  const fall = (g: number) => simulate(g, world => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic())
    world.createCollider(R.ColliderDesc.ball(0.5), body)
    for (let i = 0; i < hz / 2; i++) world.step()
    return { g, y: body.translation().y, vy: body.linvel().y }
  })
  const weak = fall(-3), strong = fall(-9.81)
  report('gravity', { weak, strong }, {
    downward: strong.y < weak.y && weak.y < 0,
    'v = gt': [weak, strong].every(s => Math.abs(s.vy - s.g / 2) < 0.001),
  })
})

test('A03 equal impulses produce inverse-mass velocity changes', () => {
  const impulseNs = 6
  const launch = (kg: number) => simulate(0, world => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic())
    world.createCollider(R.ColliderDesc.ball(0.5).setMass(kg), body)
    const vx = body.linvel().x
    body.applyImpulse({ x: impulseNs, y: 0, z: 0 }, true)
    world.step()
    return { massKg: body.mass(), deltaV: body.linvel().x - vx }
  })
  const light = launch(1), heavy = launch(3)
  report('mass', { impulseNs, light, heavy }, {
    'inverse mass': light.massKg < heavy.massKg && light.deltaV > heavy.deltaV,
    'momentum change': [light, heavy].every(s => Math.abs(s.massKg * s.deltaV - impulseNs) < 0.001),
  })
})

test('A03 higher friction shortens sliding distance', () => {
  const slide = (mu: number) => simulate(-9.81, world => {
    table(world).setFriction(mu)
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().lockRotations().setTranslation(0, 0.5, 0).setLinvel(4, 0, 0))
    world.createCollider(R.ColliderDesc.cuboid(0.5, 0.5, 0.5).setFriction(mu), body)
    for (let i = 0; i < 4 * hz; i++) world.step()
    return { mu, distanceM: body.translation().x, finalVx: body.linvel().x }
  })
  const low = slide(0.2), high = slide(0.8)
  report('friction', { low, high }, {
    'both stopped': [low, high].every(s => Math.abs(s.finalVx) <= 0.05),
    shorter: high.distanceM > 0 && high.distanceM < low.distanceM,
  })
})

test('A03 sensor detects entry and exit without affecting controlled motion', () => {
  // Velocity is set only once. A solid control must stop this same dynamic body.
  const cross = (sensor: boolean) => simulate(0, world => {
    const zone = world.createCollider(R.ColliderDesc.cuboid(0.5, 1, 1).setSensor(sensor))
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-2, 0, 0).setLinvel(2, 0, 0))
    const ball = world.createCollider(R.ColliderDesc.ball(0.25), body)
    const transitions: { step: number; inside: boolean; x: number }[] = []
    let inside = false
    for (let step = 1; step <= 2 * hz; step++) {
      world.step()
      if (sensor && inside !== world.intersectionPair(ball, zone)) {
        inside = !inside
        transitions.push({ step, inside, x: body.translation().x })
      }
    }
    return { sensor, transitions, x: body.translation().x, vx: body.linvel().x }
  })
  const sensor = cross(true), solid = cross(false)
  const [enter, exit] = sensor.transitions
  report('sensor', { sensor, solid }, {
    'one entry and exit': sensor.transitions.length === 2 && enter?.inside === true && exit?.inside === false,
    'crosses both boundaries': !!enter && !!exit && Math.abs(enter.x + 0.75) < 0.08 && Math.abs(exit.x - 0.75) < 0.08,
    unimpeded: Math.abs(sensor.x - 2) < 0.001 && Math.abs(sensor.vx - 2) < 0.001,
    'solid blocks': Math.abs(solid.x + 0.75) < 0.05 && Math.abs(solid.vx) < 0.05,
  })
})

test('A03 linear and angular damping dissipate motion over 1 s', () => {
  const coast = (damping: number) => simulate(0, world => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(damping).setAngularDamping(damping)
      .setLinvel(4, 0, 0).setAngvel({ x: 0, y: 4, z: 0 }))
    world.createCollider(R.ColliderDesc.ball(0.5), body)
    for (let i = 0; i < hz; i++) world.step()
    return { damping, vx: body.linvel().x, wy: body.angvel().y }
  })
  const free = coast(0), damped = coast(2)
  report('damping', { free, damped }, {
    baseline: Math.abs(free.vx - 4) < 0.001 && Math.abs(free.wy - 4) < 0.001,
    linear: damped.vx > 0 && damped.vx < free.vx,
    angular: damped.wy > 0 && damped.wy < free.wy,
  })
})

test('A03 axis locks suppress X translation and Y rotation, preserving Z motion', () => {
  const kick = (locked: boolean) => simulate(0, world => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .enabledTranslations(!locked, true, true).enabledRotations(true, !locked, true))
    world.createCollider(R.ColliderDesc.ball(0.5).setMass(1), body)
    body.applyImpulse({ x: 1, y: 0, z: 1 }, true)
    body.applyTorqueImpulse({ x: 0, y: 0.1, z: 0 }, true)
    for (let i = 0; i < hz; i++) world.step()
    return { locked, x: body.translation().x, z: body.translation().z, wy: body.angvel().y }
  })
  const free = kick(false), locked = kick(true)
  report('axes', { free, locked }, {
    translation: free.x > 0.9 && Math.abs(locked.x) < 0.001,
    rotation: free.wy > 0.9 && Math.abs(locked.wy) < 0.001,
    'Z preserved': free.z > 0.9 && Math.abs(locked.z - free.z) < 0.001,
  })
})
