import * as THREE from 'three'
import { L1,L2,SCALE,distance,clamp } from './motion.js'

export async function createView(state) {
  let dirty = true
  // Three.js Scene
  let canvas = document.getElementById("sim-canvas");
  const reachTag = document.getElementById("reach-tag");
  let renderer, scene, camera;
  let basePivot, shoulderPivot, elbowPivot, wristPivot;
  let fingerLeft, fingerRight, rail;
  let targetSphere, gridHelper, obstacleMesh, appleGroup;
  let camSpherical = { theta: 0.72, phi: 1.08, radius: 7.4 };
  let camTarget = { theta: 0.72, phi: 1.08, radius: 7.4 };


  function setCameraPreset(preset) {
    document.querySelectorAll('.tool-btn:not(#tool-grid)').forEach(b => b.classList.remove('active'));
    if (preset === 'iso') {
      camTarget = { theta: 0.72, phi: 1.08, radius: 7.4 };
      document.getElementById('tool-orbit').classList.add('active');
    } else if (preset === 'top') {
      camTarget = { theta: 0.01, phi: 0.18, radius: 8.2 };
      document.getElementById('tool-top').classList.add('active');
    } else if (preset === 'side') {
      camTarget = { theta: Math.PI / 2, phi: 1.32, radius: 7.6 };
      document.getElementById('tool-side').classList.add('active');
    }
  }

  document.getElementById('tool-orbit').addEventListener('click', () => setCameraPreset('iso'));
  document.getElementById('tool-top').addEventListener('click', () => setCameraPreset('top'));
  document.getElementById('tool-side').addEventListener('click', () => setCameraPreset('side'));
  document.getElementById('tool-grid').addEventListener('click', (e) => {
    state.showGrid = !state.showGrid;
    dirty = true;
    e.currentTarget.setAttribute('aria-pressed',state.showGrid);
    e.currentTarget.classList.toggle('active', state.showGrid);
  });

  async function initThree() {
    const context = canvas.getContext('webgl2',{antialias:true}) || canvas.getContext('webgl',{antialias:true})
    if (context) {
      renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      canvas.addEventListener('webglcontextrestored', () => { dirty = true })
    } else {
      const {SVGRenderer} = await import('three/addons/renderers/SVGRenderer.js')
      renderer = new SVGRenderer()
      const svg = renderer.domElement
      for(const attr of canvas.attributes) svg.setAttribute(attr.name,attr.value)
      canvas.replaceWith(svg)
      canvas = svg
    }
    renderer.setClearColor(0x161618, 1);

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x161618, 10, 22);

    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);

    // Studio Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(4.5, 8.5, 5.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.001;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8c66d1, 0.45);
    rimLight.position.set(-5, 4, -4);
    scene.add(rimLight);

    // Ground & Grid
    const floorGeo = new THREE.PlaneGeometry(30, 30);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.92, metalness: 0.05 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    gridHelper = new THREE.GridHelper(14, 28, 0x333338, 0x242428);
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);
    if (!context) {
      // SVG uses painter's order and has no shadow maps or per-vertex line colors.
      scene.background = new THREE.Color(0x161618)
      floor.visible = false
      gridHelper.renderOrder = -1
      gridHelper.material.color.setHex(0x242428)
      ambient.color.multiplyScalar(.175)
      rimLight.intensity *= .36
      keyLight.intensity *= .36
    }

    // Materials
    const matWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.32, metalness: 0.12 });
    const matJoint = new THREE.MeshStandardMaterial({ color: 0x9c9ca4, roughness: 0.4, metalness: 0.35 });
    const matDark = new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.55, metalness: 0.25 });
    const matAccent = new THREE.MeshStandardMaterial({ color: 0x753cff, roughness: 0.3, metalness: 0.2, emissive: 0x2a1066, emissiveIntensity: 0.4 });

    // Robot Base
    const basePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.28, 32), matDark);
    basePedestal.position.y = 0.14;
    basePedestal.castShadow = true;
    basePedestal.receiveShadow = true;
    scene.add(basePedestal);

    basePivot = new THREE.Group();
    basePivot.position.y = 0.28;
    scene.add(basePivot);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.38, 28), matWhite);
    turret.position.y = 0.19;
    turret.castShadow = true;
    basePivot.add(turret);

    // Shoulder Pivot (J2)
    shoulderPivot = new THREE.Group();
    shoulderPivot.position.y = 0.37;
    basePivot.add(shoulderPivot);

    const shoulderJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 24), matJoint);
    shoulderJoint.rotation.z = Math.PI / 2;
    shoulderJoint.castShadow = true;
    shoulderPivot.add(shoulderJoint);

    const shoulderRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.02, 12, 28), matAccent);
    shoulderRing.rotation.y = Math.PI / 2;
    shoulderRing.position.x = 0.25;
    shoulderPivot.add(shoulderRing);

    // Upper Arm (L1)
    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, L1, 0.28), matWhite);
    upperArm.position.y = L1 / 2;
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    // Elbow Pivot (J3)
    elbowPivot = new THREE.Group();
    elbowPivot.position.y = L1;
    shoulderPivot.add(elbowPivot);

    const elbowJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.42, 24), matJoint);
    elbowJoint.rotation.z = Math.PI / 2;
    elbowJoint.castShadow = true;
    elbowPivot.add(elbowJoint);

    // Forearm (L2)
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, L2, 20), matWhite);
    forearm.position.y = L2 / 2;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    // Wrist Pivot (J4)
    wristPivot = new THREE.Group();
    wristPivot.position.y = L2;
    elbowPivot.add(wristPivot);

    const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 20), matJoint);
    wristJoint.castShadow = true;
    wristPivot.add(wristJoint);

    const gripperBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.14), matDark);
    gripperBase.position.y = 0.14;
    gripperBase.castShadow = true;
    wristPivot.add(gripperBase);

    fingerLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.08), matWhite);
    fingerLeft.position.set(-0.1, 0.37, 0);
    fingerLeft.castShadow = true;
    wristPivot.add(fingerLeft);

    fingerRight = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.08), matWhite);
    fingerRight.position.set(0.1, 0.37, 0);
    fingerRight.castShadow = true;
    wristPivot.add(fingerRight);

    // Pedestal & Red Apple
    appleGroup = new THREE.Group();

    scene.add(appleGroup);

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.75), matWhite);
    pedestal.position.y = 0.325;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    pedestal.position.set(-1.8, 0.325, 1.3);
    scene.add(pedestal);

    const appleMat = new THREE.MeshStandardMaterial({ color: 0xe02b29, roughness: 0.25, metalness: 0.05 });
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 24), appleMat);
    apple.scale.set(1.05, 0.94, 1.05);
    apple.position.y = 0;
    apple.castShadow = true;
    appleGroup.add(apple);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 8), matDark);
    stem.position.set(0, 0.23, 0);
    stem.rotation.z = 0.2;
    appleGroup.add(stem);

    // Obstacle block (visible in Arm Avoidance mode)
    obstacleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 1.35, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.6, metalness: 0.15 })
    );
    obstacleMesh.position.set(0.6, 0.675, 1.2);
    obstacleMesh.castShadow = true;
    obstacleMesh.receiveShadow = true;
    obstacleMesh.visible = false;
    scene.add(obstacleMesh);

    // Reach Target Point (#478dff)
    const targetMat = new THREE.MeshBasicMaterial({ color: 0x478dff });
    targetSphere = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 20), targetMat);
    scene.add(targetSphere);

    const haloMat = new THREE.MeshBasicMaterial({ color: 0x478dff, transparent: true, opacity: 0.22 });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 20), haloMat);
    targetSphere.add(halo);

    rail = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.06, 0.10), matDark);
    rail.position.y = 0.17;
    wristPivot.add(rail);
    // Pointer Orbit Controls
    const pointers = new Map()
    const span = () => {
      const [a,b] = pointers.values()
      return Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY)
    }
    canvas.addEventListener('pointerdown', e => {
      pointers.set(e.pointerId, e)
      canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove', e => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      const oldSpan = pointers.size===2 ? span() : 0
      pointers.set(e.pointerId,e)
      if (pointers.size===2) {
        camTarget.radius = clamp(camTarget.radius*oldSpan/Math.max(1,span()),4.2,13)
      } else {
        camTarget.theta -= (e.clientX-prev.clientX)*.007
        camTarget.phi = clamp(camTarget.phi-(e.clientY-prev.clientY)*.007,.15,1.48)
      }
    })
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      canvas.addEventListener(event, e => pointers.delete(e.pointerId))
    }
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      camTarget.radius = Math.max(4.2, Math.min(13.0, camTarget.radius + e.deltaY * 0.005));
    }, { passive: false });

    // ResizeObserver
    const ro = new ResizeObserver(() => resizeRenderer());
    ro.observe(canvas.parentElement);
    resizeRenderer();
  }

  function resizeRenderer() {
    if (!renderer || !camera) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(21 * Math.PI/180) * Math.max(1, 1.12 / camera.aspect)));
    camera.updateProjectionMatrix();
    dirty = true;
  }

  await initThree()
  function draw(dt, changed) {
    for (const axis of ['phi','theta','radius']) {
      const d = camTarget[axis] - camSpherical[axis]
      if (!d) continue
      dirty = true
      camSpherical[axis] = Math.abs(d)<.0001 ? camTarget[axis] : camSpherical[axis] + d*(1-Math.exp(-9*dt))
    }
    if (!dirty && !changed) return
    dirty = false
    const [j1,j2,j3,j4] = state.joints
    basePivot.rotation.y = j1
    shoulderPivot.rotation.x = j2
    elbowPivot.rotation.x = j3
    wristPivot.rotation.x = j4
    const spread = .025 + Math.max(state.held ? .231 : 0, state.gripper*.30)
    fingerLeft.position.x = -spread
    fingerRight.position.x = spread
    rail.scale.x = Math.max(.5,spread*2/.51)
    const {apple,target} = state
    appleGroup.position.set(apple.x*SCALE,apple.z*SCALE,apple.y*SCALE)
    obstacleMesh.visible = state.mode === 'avoid'
    gridHelper.visible = state.showGrid
    targetSphere.position.set(target.x*SCALE,target.z*SCALE,target.y*SCALE)
    targetSphere.visible = !state.held && distance(target,apple)>12
    const {radius:r,phi,theta} = camSpherical
    camera.position.set(
      r * Math.sin(phi) * Math.sin(theta),
      r * Math.cos(phi) + 1.1,
      r * Math.sin(phi) * Math.cos(theta)
    )
    camera.lookAt(0,1.15,0)
    renderer.render(scene,camera)
    const proj = targetSphere.position.clone().project(camera)
    const rect = canvas.getBoundingClientRect()
    const sx = (proj.x*.5+.5)*rect.width
    const sy = (-proj.y*.5+.5)*rect.height
    reachTag.style.display = proj.z<1 && sx>=0 && sx<=rect.width && sy>=0 && sy<=rect.height ? 'inline-flex':'none'
    // Keep the indicator off the fingers when the gripper reaches the target.
    const pxPerUnit = rect.height * camera.projectionMatrix.elements[5] /
      (-2 * targetSphere.position.clone().applyMatrix4(camera.matrixWorldInverse).z)
    const nearTool = state.error < 24 || !targetSphere.visible
    const gap = nearTool ? pxPerUnit * .25 + 7 : 0
    const below = sy + gap + 32
    const tagY = !nearTool ? sy : below < rect.height - 38 ? below : sy - gap
    const nearRail = Math.abs(tagY - 19 - rect.height/2)<90
    const limit = nearRail ? (window.innerWidth<=540 ? 87:99) : 34
    reachTag.style.left = clamp(sx,34,rect.width-limit)+'px'
    reachTag.style.top = clamp(tagY,32,rect.height)+'px'
  }
  return {draw,reset:()=>setCameraPreset('iso')}
}
