import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Simulator,scenes} from '../src/simulator.js'
import {solve,forward,blocked,plan,appleHome,distance} from '../src/motion.js'

test('inverse and forward kinematics agree for the presets and apple',()=>{
  for(const target of [...scenes,appleHome]) {
    assert.ok(distance(forward(solve(target)).tip,target)<1e-6)
  }
})

test('out-of-bounds commands return finite joint angles and a measurable error',()=>{
  const sim=new Simulator()
  sim.move({x:140,y:140,z:175})
  for(let i=0;i<500;i++) sim.update(1/120)
  assert.ok(sim.joints.every(Number.isFinite))
  assert.ok(sim.error>1)
  assert.equal(sim.stats.success,0)
})

test('transfer to floor, then return to pedestal',()=>{
  const sim=new Simulator()
  sim.changeMode('pick')
  sim.startDemo()
  const releases=[]
  for(let i=0;i<20*120;i++) {
    const held=sim.held
    sim.update(1/120)
    if(sim.held) assert.ok(distance(sim.tip,sim.apple)<1e-6)
    if(held&&!sim.held) releases.push({...sim.apple})
  }
  assert.ok(Math.abs(releases[0].z-10.3)<1e-6)
  assert.ok(distance(releases[1],appleHome)<1e-6)
})

test('reject an obstructed destination and take a detour across the obstacle',()=>{
  const sim=new Simulator()
  sim.changeMode('avoid')
  sim.move({x:30,y:60,z:40})
  assert.equal(sim.route.length,0)
  assert.equal(sim.stats.success,0)
  const start=solve({x:95,y:50,z:30}), end=solve({x:-45,y:80,z:40})
  assert.ok(plan(start,end,true).length>1)
  sim.startDemo()
  for(let i=0;i<20*120;i++) {
    sim.update(1/120)
    assert.equal(blocked(sim.joints),false)
  }
  assert.ok(sim.stats.success>=3)
})
