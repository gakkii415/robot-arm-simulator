import {appleHome, blocked, distance, forward, interpolate, plan, solve, obstacle} from './motion.js'

export const scenes = [
  {x:110.5,y:30.2,z:110.5,grip:.5},
  {x:-85,y:75,z:92,grip:.2},
  {x:95,y:-60,z:135,grip:.85},
]
const floorSpot = {x:88,y:36,z:10.3}
const reach = [
  {x:65,y:66,z:58,grip:.95}, {x:-55,y:85,z:105,grip:.3},
  {x:-97,y:6,z:70,grip:.8}, {x:30,y:-80,z:125,grip:.25}, scenes[0]
]
const avoidance = [
  {x:95,y:50,z:30,grip:.7}, {x:-45,y:80,z:40,grip:.3},
]
const xyz = ({x,y,z}) => ({x,y,z})
const overStand = p => Math.abs(p.x+90)<18.75 && Math.abs(p.y-65)<18.75
const overBlock = p => Math.abs(p.x-obstacle.x)<obstacle.halfWidth && Math.abs(p.y-obstacle.y)<obstacle.halfWidth
const smooth = t => t*t*(3-2*t)

export class Simulator {
  mode = 'reach'
  showGrid = true
  demo = false
  held = false
  fallSpeed = 0
  queue = []
  route = []
  log = () => {}

  constructor() {
    this.load(scenes[0])
  }

  load(pose) {
    this.stop()
    this.target=xyz(pose)
    this.gripper=pose.grip
    this.apple={...(pose.apple || appleHome)}
    this.fallSpeed=0
    this.held=pose.held || false
    this.setPose(pose.joints || solve(pose))
    this.clearStats()
  }

  clearStats() {
    this.stats={count:0,success:0,cost:0,path:0}
    this.travel=0
    this.pending=false
  }

  setPose(joints) {
    this.joints=joints
    this.tip=forward(joints).tip
    this.error=distance(this.tip,this.target)
    if (this.held) this.apple={...this.tip}
  }

  stop() {
    this.demo=false
    this.queue=[]
    this.route=[]
    this.pause=0
  }

  changeMode(mode) {
    this.stop()
    this.mode=mode
    if (mode==='avoid' && (blocked(this.joints) || overBlock(this.apple))) this.load(scenes[0])
    this.clearStats()
    this.move(this.target)
  }

  move(point,grip=this.gripper,manual=false) {
    this.target=xyz(point)
    this.error=distance(this.tip,this.target)
    const goal=solve(point,this.joints[0])
    const path=plan(this.joints,goal,this.mode==='avoid')
    this.pending=true
    this.route=[]
    this.pause=0
    if (!path.length) {
      this.log('障害物に接触するため停止しました。目標を変更してください')
      this.finish(true)
      return
    }
    if (path.length>1) this.log('障害物を避けて上方を経由します')
    let start=this.joints
    let aperture=this.gripper
    for(const end of path) {
      const angle=Math.max(...interpolate(start,end,1).map((v,i)=>Math.abs(v-start[i])))
      const duration=manual ? Math.min(.65,.09+angle*.25) :
        Math.max(.28,Math.sqrt(angle)*.95,Math.abs(grip-aperture)*.65)
      this.route.push({start,end,aperture,grip,duration,time:0})
      start=end
      aperture=grip
    }
  }

  finish(collision=false) {
    if (!this.pending) return
    this.pending=false
    const s=this.stats
    s.count++
    if (!collision && this.error<1) s.success++
    s.path+=this.travel
    s.cost+=(this.travel+this.error)/177
    this.travel=0
    if (!collision && this.error>=1) this.log('可動範囲外です。目標座標を変更してください')
  }

  // Approach from above before closing around the fruit.
  pick() {
    const a=this.apple
    this.queue.push({...a,z:a.z+33,grip:1},{...a,grip:1},{...a,grip:.25})
  }

  startDemo() {
    this.stop()
    this.demo=true
    this.fillQueue()
  }

  fillQueue() {
    if (this.mode==='pick') {
      const dest = overStand(this.apple) ? floorSpot : appleHome
      if (!this.held) this.pick()
      this.queue.push({...this.apple,z:85,grip:.25},{...dest,z:85,grip:.25},
        {...dest,grip:.25},{...dest,grip:1},{...dest,z:85,grip:1})
    } else {
      if(this.held) this.queue.push({...this.tip,grip:1})
      this.queue.push(...(this.mode==='avoid' ? avoidance : reach))
    }
  }

  updateApple(dt) {
    if (this.held && this.gripper>.8) {
      this.held=false
      this.log('リンゴを離しました')
    } else if (!this.held && this.gripper<=.77 && distance(this.apple,this.tip)<3) {
      this.held=true
      this.apple={...this.tip}
      this.fallSpeed=0
      this.log('リンゴをつかみました。グリッパーを開くと離します')
    }
    if (this.held) return false
    const height = overStand(this.apple) ? appleHome.z :
      this.mode==='avoid' && overBlock(this.apple) ? obstacle.z+10.3 : floorSpot.z
    if (this.apple.z===height) return false
    this.fallSpeed+=981*dt
    this.apple.z=Math.max(height,this.apple.z-this.fallSpeed*dt)
    if (this.apple.z===height) this.fallSpeed=0
    return true
  }

  update(dt) {
    if (!this.route.length && (this.demo || this.queue.length)) {
      this.pause-=dt
      if(this.pause<=0 && !this.fallSpeed) {
        if (!this.queue.length) this.fillQueue()
        const point=this.queue.shift()
        this.move(point,point.grip)
      }
    }
    const segment=this.route[0]
    if (segment) {
      segment.time=Math.min(segment.duration,segment.time+dt)
      const t=smooth(segment.time/segment.duration)
      this.gripper=segment.aperture+(segment.grip-segment.aperture)*t
      const previous=this.tip
      this.setPose(interpolate(segment.start,segment.end,t))
      this.travel+=distance(this.tip,previous)
      if (segment.time===segment.duration) {
        this.route.shift()
        if(!this.route.length) {
          this.finish()
          this.pause=.3
        }
      }
    }
    return this.updateApple(dt) || !!segment
  }
}
