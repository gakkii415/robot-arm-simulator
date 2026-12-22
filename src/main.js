import '@fontsource/roboto/latin-400.css'
import '@fontsource/roboto/latin-500.css'
import '@fontsource/roboto/latin-700.css'
import '@fontsource/roboto-mono/latin-400.css'
import '@fontsource/roboto-mono/latin-500.css'
import {Simulator,scenes} from './simulator.js'
import {createView} from './view.js'

const el = id => document.getElementById(id)
const state = new Simulator()
const view = await createView(state)
const tabs = [...document.querySelectorAll('.tab-btn')]
const axes = ['x','y','z','grip']
let changed=true, sceneIndex=0, toastTimer
const log = state.log = msg => el('log-line-1').textContent=msg
function toast(message) {
  el('toast').textContent=message
  el('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>el('toast').classList.remove('show'),2000)
}

function sync() {
  for (const axis of axes) {
    const value = axis==='grip' ? state.gripper.toFixed(2) : state.target[axis].toFixed(1)
    el('val-'+axis).textContent=value
    el('slider-'+axis).value=value
  }
  el('run-demo-label').textContent=state.demo?'自動デモを停止':'自動デモを実行'
  el('btn-grab-apple').querySelector('span').textContent=state.held?'リンゴを離す':'リンゴへ移動'
  const s=state.stats
  el('m-success').textContent=(s.count? Math.round(100*s.success/s.count):Number(state.error<1)*100)+'%'
  el('m-error').textContent=state.error.toFixed(2)+' cm'
  el('m-cost').textContent=((s.cost+(state.pending?(state.travel+state.error)/177:0))/(s.count+Number(state.pending)||1)).toFixed(2)
  el('m-path').textContent=((s.path+state.travel)/100/(s.count+Number(state.pending)||1)).toFixed(2)+' m'
  degrees().forEach((deg,i)=>el('j'+(i+1)+'-deg').textContent=deg.toFixed(1)+'°')
}

function degrees() {
  return state.joints.map((v,i)=>(i===0?Math.atan2(Math.sin(v),Math.cos(v)):v)*180/Math.PI)
}
el('m-success').parentElement.title='目標との距離が1 cm未満で終了した動作の割合'
el('m-cost').parentElement.title='経路長と位置誤差の合計を最大リーチ（177 cm）で割った値の平均'
el('m-path').parentElement.title='1回の移動でグリッパーの中心が通った距離の平均'
el('btn-record').title='停止時に軌道データをCSVでダウンロード'
el('btn-save').title='現在のシーンをこのブラウザーに保存'
el('slider-z').min=10.3
for (const axis of axes) {
  const slider=el('slider-'+axis)
  slider.oninput=()=>{
    state.stop()
    const target={...state.target}
    if(axis==='grip') state.gripper=slider.valueAsNumber
    else target[axis]=slider.valueAsNumber
    log('手動操作モード — 座標の単位は cm')
    state.move(target,state.gripper,true)
    changed=true
    sync()
  }
}

function highlightTabs() {
  tabs.forEach((tab,i)=>{
    const selected=tab.dataset.mode===state.mode
    tab.classList.toggle('active',selected)
    tab.setAttribute('aria-selected',selected)
    if(selected) {
      el('tab-indicator').style.transform='translateX('+i*100+'%)'
      el('left-mode-title').textContent=tab.textContent
    }
  })
}
tabs.forEach(tab=>tab.onclick=()=>{
  if(state.mode===tab.dataset.mode) return
  state.changeMode(tab.dataset.mode)
  highlightTabs()
  log({reach:'座標を指定するとグリッパーが追従します',pick:'「リンゴへ移動」でつかみ、開いて離します',avoid:'障害物を避けながら目標へ移動します'}[state.mode])
  changed=true
})

const storeKey='roboarm.scenes.v1'
let saved={poses:{}}
try {
  const data=JSON.parse(localStorage.getItem(storeKey))
  if(data?.poses && scenes[data.index]) saved=data
} catch {}
function loadScene(index,reset=false) {
  sceneIndex=(index+scenes.length)%scenes.length
  const pose=!reset && saved.poses[sceneIndex]
  state.load(pose||scenes[sceneIndex])
  if(pose) state.mode=pose.mode
  el('scene-title').textContent='シーン '+(sceneIndex+1)
  highlightTabs()
  log(el('scene-title').textContent+' を読み込みました')
  changed=true
}
if(saved.poses[saved.index]) loadScene(saved.index)
el('btn-prev-scene').onclick=()=>loadScene(sceneIndex-1)
el('btn-next-scene').onclick=()=>loadScene(sceneIndex+1)
el('btn-save').onclick=()=>{
  const pose={...state.target,grip:state.gripper,mode:state.mode,apple:{...state.apple},held:state.held,joints:[...state.joints]}
  const next={index:sceneIndex,poses:{...saved.poses,[sceneIndex]:pose}}
  try {
    localStorage.setItem(storeKey,JSON.stringify(next))
    saved=next
    toast(el('scene-title').textContent+' の設定を保存しました')
    log('現在の姿勢とターゲット座標を保存しました')
  } catch {
    toast('ブラウザーに保存できませんでした')
  }
}
el('btn-reset-top').onclick=()=>{
  state.mode='reach'
  loadScene(0,true)
  state.showGrid=true
  el('tool-grid').classList.remove('active')
  el('tool-grid').setAttribute('aria-pressed','true')
  view.reset()
  log('初期位置に戻しました')
}
el('btn-run-demo').onclick=()=>{
  if(state.demo) {
    state.stop()
    state.target={...state.tip}
    state.error=0
    state.finish()
    log('手動操作モードに切替')
  } else {
    state.startDemo()
    log('自動軌道デモを実行中...')
  }
  changed=true
}
el('btn-grab-apple').onclick=()=>{
  state.stop()
  if(state.held) state.move(state.tip,1)
  else {
    state.pick()
    log('リンゴの位置へ移動中...')
  }
  changed=true
}

let records=null, elapsed=0
function sample() {
  const {mode,target,tip,gripper,held,error,apple}=state
  const numbers=[target.x,target.y,target.z,tip.x,tip.y,tip.z,...degrees(),gripper,error,apple.x,apple.y,apple.z]
  records.push([elapsed.toFixed(3),mode,...numbers.map(v=>v.toFixed(4)),Number(held)].join(','))
}
function toggleRecord() {
  if(records) {
    sample()
    const url=URL.createObjectURL(new Blob([records.join('\r\n')],{type:'text/csv;charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url
    link.download='roboarm-'+Date.now()+'.csv'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
    records=null
    log('軌道データをCSVに書き出しました')
  } else {
    elapsed=0
    records=['time_s,mode,target_x_cm,target_y_cm,target_z_cm,tip_x_cm,tip_y_cm,tip_z_cm,j1_deg,j2_deg,j3_deg,j4_deg,grip,error_cm,apple_x_cm,apple_y_cm,apple_z_cm,held']
    sample()
    log('データセット軌道を記録中...')
  }
  el('btn-record').classList.toggle('is-recording',!!records)
  el('status-pill').classList.toggle('recording',!!records)
  el('status-text').textContent=records?'記録中':'稼働中'
  el('record-label').textContent=records?'停止':'記録'
}
el('btn-record').onclick=toggleRecord

let last=performance.now()
function frame(now) {
  const dt=Math.min(.25,(now-last)/1000)
  last=now
  if(!document.hidden) {
    // Substeps keep grip detection and path measurements stable across frame rates.
    let remaining=dt
    while(remaining>0) {
      const step=Math.min(1/120,remaining)
      changed=state.update(step)||changed
      remaining-=step
      if(records) {
        const tick=Math.floor(elapsed*20)
        elapsed+=step
        if(Math.floor(elapsed*20)>tick) sample()
      }
    }
    if(changed) sync()
    view.draw(dt,changed)
    changed=false
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
