// Controls and telemetry are in cm. Three.js uses +Y as the vertical axis.
export const SCALE = .02
export const L1 = 1.65, L2 = 1.45
const upper = L1 / SCALE, lower = L2 / SCALE, tool = 22
const shoulder = { x: 0, y: 0, z: 32.5 }
export const appleHome = {x: -90, y: 65, z: 42.8}
export const obstacle = {x: 30, y: 60, z: 67.5, halfWidth: 16.25}
export const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)
export const clamp = (x, min, max) => Math.max(min,Math.min(max,x))
const turn = a => Math.atan2(Math.sin(a),Math.cos(a))

// Use the elbow-up solution in the vertical plane through the base and TCP.
// For distant targets, progressively straighten the wrist to gain reach.
export function solve({x,y,z}, previousYaw = 0) {
  const r = Math.hypot(x,y)
  // Reserve clearance for the carried object above the pedestal and the turret.
  if (Math.abs(x-appleHome.x)<19 && Math.abs(y-appleHome.y)<19) z=Math.max(z,appleHome.z)
  if (r<33) z=Math.max(z,56)
  const height = z - shoulder.z
  const yaw = r < .001 ? previousYaw : Math.atan2(x,y)
  const line = Math.atan2(r,height)
  let pitch = Math.PI - clamp((z-60)/50,0,1) * 1.18
  const wristDistance = angle => Math.hypot(r-tool*Math.sin(angle),height-tool*Math.cos(angle))
  if (wristDistance(pitch) > upper+lower) {
    const cosine = (r*r+height*height + tool*tool - (upper+lower)**2) / (2*tool*Math.hypot(r,height))
    pitch = line + Math.sign(pitch-line)*Math.acos(clamp(cosine,-1,1))
  }
  const dx = r-tool*Math.sin(pitch), dz = height-tool*Math.cos(pitch)
  const d = clamp(wristDistance(pitch),15,upper+lower)
  const elbow = Math.acos(clamp((d*d-upper*upper-lower*lower)/(2*upper*lower),-1,1))
  const arm = Math.atan2(dx,dz) - Math.atan2(lower*Math.sin(elbow),upper+lower*Math.cos(elbow))
  return [yaw, arm, elbow, pitch-arm-elbow]
}

export function forward([yaw,arm,elbow,wrist]) {
  function extend(p, length, angle) {
    const r = length*Math.sin(angle)
    return {x:p.x + r*Math.sin(yaw), y:p.y + r*Math.cos(yaw), z:p.z + length*Math.cos(angle)}
  }
  const e = extend(shoulder,upper,arm)
  const w = extend(e,lower,arm+elbow)
  return {shoulder, elbow:e, wrist:w, tip:extend(w,tool,arm+elbow+wrist)}
}

export function interpolate(a,b,t) {
  return a.map((v,i) => v + t*(i===0 ? turn(b[i]-v) : b[i]-v))
}

// Slab intersection against an obstacle expanded by the link's clearance.
function crossesBox(a,b,margin) {
  let start=0, end=1
  for (const k of ['x','y','z']) {
    const lo = k==='z' ? -margin : obstacle[k]-obstacle.halfWidth-margin
    const hi = k==='z' ? obstacle.z+margin : obstacle[k]+obstacle.halfWidth+margin
    const d = b[k]-a[k]
    if (Math.abs(d)<1e-8) {
      if (a[k]<lo || a[k]>hi) return false
    } else {
      const t1=(lo-a[k])/d, t2=(hi-a[k])/d
      start=Math.max(start,Math.min(t1,t2))
      end=Math.min(end,Math.max(t1,t2))
      if (start>end) return false
    }
  }
  return true
}

export function blocked(joints) {
  const p = forward(joints)
  return crossesBox(p.shoulder,p.elbow,10) || crossesBox(p.elbow,p.wrist,10)
    || crossesBox(p.wrist,p.tip,16)
}

function clearArc(a,b) {
  const steps = Math.ceil(Math.max(...b.map((q,i)=>Math.abs(i===0 ? turn(q-a[i]) : q-a[i])))*80)
  for (let i=0; i<=steps; i++) {
    if (blocked(interpolate(a,b,i/(steps||1)))) return false
  }
  return true
}

// Lift before turning if the direct joint-space trajectory intersects the box.
export function plan(from,goal,avoid) {
  if (!avoid || clearArc(from,goal)) return [goal]
  if (blocked(goal) || blocked(from)) return []
  for (const posture of [[.08,1.1,1.2],[-.46,1.5,1.35],[.5,.5,1]]) {
    const a=[from[0],...posture], b=[goal[0],...posture]
    if (clearArc(from,a) && clearArc(a,b) && clearArc(b,goal)) return [a,b,goal]
  }
  return []
}
