import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { applyAttachment, createOrnament, disposePreview, ornaments, prepareOrnament } from './ornaments.js'
import { makeThumbnails, mountCalendar } from './calendar.js'
import { createHistory, readState, writeState } from './state.js'
import { createPresentation } from './presentation.js'
import './style.css'

const viewport = document.querySelector('#viewport')
const status = document.querySelector('#status')
const instruction = document.querySelector('#instructions')
const lightsButton = document.querySelector('#lights')
const rotateButton = document.querySelector('#auto-rotate')
const editor = document.querySelector('#editor')
const scaleTools = document.querySelector('#scale-tools')
const tools = [...editor.querySelectorAll('[data-edit]')]
const undoButton = document.querySelector('#undo')
const redoButton = document.querySelector('#redo')

function showStatus(message, isError = false) {
  status.textContent = message
  status.classList.toggle('error', isError)
  status.hidden = !message
}

async function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearAlpha(0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.transmissionResolutionScale = 0.75
  const canvas = renderer.domElement
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', '3D 트리. 방향키로 회전, 플러스 및 마이너스로 확대와 축소')
  canvas.setAttribute('aria-describedby', 'instructions')
  viewport.append(canvas)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(36, 1, 0.025, 35)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableDamping = true
  controls.dampingFactor = 0.085
  controls.autoRotateSpeed = 1.1
  controls.minPolarAngle = 0.06
  controls.maxPolarAngle = Math.PI - 0.06
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN
  // Pointer routing below gives each gesture to either the gizmo or OrbitControls.
  const transform = new TransformControls(camera)
  transform.setSize(0.82)
  const gizmo = transform.getHelper()
  scene.add(gizmo)
  transform.detach()

  const environment = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(environment, 0.05).texture
  scene.environmentIntensity = 0.9
  environment.dispose()
  pmrem.dispose()

  const key = new THREE.DirectionalLight(0xfff1dd, 2.1)
  key.position.set(-3, 5, 4)
  key.target.position.y = 0.95
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.left = key.shadow.camera.bottom = -2.4
  key.shadow.camera.right = key.shadow.camera.top = 2.4
  key.shadow.camera.near = 0.1
  key.shadow.camera.far = 12
  key.shadow.normalBias = 0.015
  key.shadow.bias = -0.0002
  scene.add(key, key.target, new THREE.HemisphereLight(0xf1f9ff, 0xaeb19b, 1.1))

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.ShadowMaterial({ color: 0x173a2c, opacity: 0.22 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const loader = new GLTFLoader()
  const load = (name) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`)
  const [tree, light, star, ball] = (await Promise.all(['tree', 'light', 'star', 'ball'].map(load)))
    .map((gltf) => gltf.scene)

  // Both exported scenes stay in the same coordinate system at their original transforms.
  scene.add(tree, light)
  const treeMeshes = []
  tree.traverse((node) => {
    if (!node.isMesh) return
    node.castShadow = true
    node.receiveShadow = true
    treeMeshes.push(node)
  })
  scene.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(tree, true)
  const center = bounds.getCenter(new THREE.Vector3())
  const size = bounds.getSize(new THREE.Vector3())
  floor.position.y = bounds.min.y - 0.004
  const assets = { star: prepareOrnament(star, 'star'), ball: prepareOrnament(ball, 'ball') }
  const thumbnails = makeThumbnails(renderer, assets, scene.environment)
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const outline = new OutlinePass(new THREE.Vector2(), scene, camera)
  outline.edgeStrength = 3.2
  outline.edgeThickness = 1.3
  outline.visibleEdgeColor.set(0xffe397)
  outline.hiddenEdgeColor.set(0x000000)
  composer.addPass(outline)
  composer.addPass(new OutputPass())
  const bulbMaterials = new Map()
  light.traverse((node) => {
    if (!node.isMesh) return
    const surfaces = Array.isArray(node.material) ? node.material : [node.material]
    for (const surface of surfaces) {
      if (surface.emissive) bulbMaterials.set(surface, surface.emissiveIntensity)
    }
  })

  const homeDirection = new THREE.Vector3(0.27, 0.16, 1).normalize()
  let fittedDistance = 0
  const decorations = new Set()
  const pickable = []
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const normalMatrix = new THREE.Matrix3()

  let selected = null
  let preview = null
  let activeCell = null
  let editMode = null
  let lightsOn = true
  const activePointers = new Map()
  let gestureMoved = false
  let gizmoPointer = null
  let pendingEdit = null
  let screen = 'editor'
  let stageElement = viewport
  let editorView = null
  let editorAutoRotate = false
  let cameraSaveTimer
  let readyToSave = false

  function captureOrnaments() {
    return [...decorations].map(({ type, object, surfaceRotation }) => ({
      type,
      position: object.position.toArray(),
      rotation: object.quaternion.toArray(),
      scale: object.scale.x,
      surfaceRotation: surfaceRotation.toArray(),
    }))
  }

  function restoreOrnaments(records) {
    select(null)
    for (const ornament of decorations) ornament.object.removeFromParent()
    decorations.clear()
    pickable.length = 0
    for (const record of records) {
      const ornament = createOrnament(record.type, assets)
      ornament.object.position.fromArray(record.position)
      ornament.object.quaternion.fromArray(record.rotation).normalize()
      ornament.object.scale.setScalar(record.scale)
      ornament.surfaceRotation.fromArray(record.surfaceRotation).normalize()
      attachOrnament(ornament)
    }
    scene.updateMatrixWorld(true)
  }

  function captureView() {
    return { position: camera.position.toArray(), target: controls.target.toArray(), fit: fittedDistance }
  }

  function restoreView(view) {
    const damping = controls.enableDamping
    controls.enableDamping = false
    controls.update()
    controls.target.fromArray(view.target)
    camera.position.fromArray(view.position).sub(controls.target)
      .multiplyScalar(fittedDistance / view.fit).add(controls.target)
    controls.update()
    controls.enableDamping = damping
  }

  function persist() {
    if (!readyToSave) return
    writeState({
      ornaments: pendingEdit ?? captureOrnaments(),
      days: calendar.opened(),
      lights: lightsOn,
      camera: editorView ?? captureView(),
    })
  }

  const history = createHistory(captureOrnaments, restoreOrnaments, () => {
    undoButton.disabled = !history.canUndo
    redoButton.disabled = !history.canRedo
    persist()
  })

  function useHistory(action) {
    if (screen === 'editor' && gizmoPointer === null) history[action]()
  }

  function setLights(on) {
    lightsOn = on
    for (const [material, original] of bulbMaterials) material.emissiveIntensity = on ? original : 0
    lightsButton.setAttribute('aria-pressed', String(on))
    document.querySelector('#lights-state').textContent = on ? '켜짐' : '꺼짐'
  }

  function setAutoRotate(on) {
    controls.autoRotate = on
    rotateButton.setAttribute('aria-pressed', String(on))
  }

  function fitDistance() {
    const halfVertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const halfHorizontal = halfVertical * camera.aspect
    return Math.max(size.y * 0.57 / halfVertical, Math.max(size.x, size.z) * 0.61 / halfHorizontal) + 0.27
  }

  function resetView() {
    setAutoRotate(false)
    controls.enableDamping = false
    controls.update()
    controls.target.copy(center)
    controls.target.y += size.y * 0.025
    camera.position.copy(controls.target).addScaledVector(homeDirection, fittedDistance)
    controls.update()
    controls.enableDamping = true
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stageElement
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    composer.setSize(width, height)
    const previous = fittedDistance
    fittedDistance = fitDistance()
    controls.minDistance = 0.45
    controls.maxDistance = Math.max(14, fittedDistance * 3)
    if (previous) {
      camera.position.sub(controls.target).multiplyScalar(fittedDistance / previous).add(controls.target)
      controls.update()
    } else {
      resetView()
    }
  }

  function updateInstruction(message = '') {
    instruction.textContent = message
    instruction.hidden = !message
  }

  function setEditMode(mode = null) {
    editMode = mode
    transform.detach()
    if (selected && (mode === 'translate' || mode === 'rotate')) {
      setAutoRotate(false)
      transform.setMode(mode)
      transform.setSpace(mode === 'rotate' ? 'local' : 'world')
      transform.attach(selected.object)
    }
    scaleTools.hidden = mode !== 'scale'
    for (const button of tools) {
      const attribute = button.dataset.edit === 'scale' ? 'aria-expanded' : 'aria-pressed'
      button.setAttribute(attribute, String(button.dataset.edit === mode))
    }
  }

  function cancelPlacement() {
    disposePreview(preview)
    preview = null
    activeCell?.setAttribute('aria-pressed', 'false')
    activeCell = null
    canvas.classList.remove('placing')
  }

  function select(ornament) {
    cancelPlacement()
    selected = ornament
    setEditMode(selected ? 'translate' : null)
    editor.hidden = !selected
    outline.selectedObjects = selected ? [selected.object] : []
    updateInstruction()
  }

  function beginPlacement(type, cell, source) {
    select(null)
    setAutoRotate(false)
    activeCell = cell
    activeCell?.setAttribute('aria-pressed', 'true')
    preview = createOrnament(type, assets, true)
    if (source) {
      preview.size = source.object.scale.x
      preview.relativeRotation.copy(source.surfaceRotation).invert().multiply(source.object.quaternion)
    }
    preview.object.visible = false
    scene.add(preview.object)
    canvas.classList.add('placing')
    updateInstruction(source
      ? '트리 표면을 눌러 복제한 장식을 달아 주세요.'
      : `트리 표면을 눌러 ${ornaments[type].label} 장식을 달아 주세요.`)
  }

  function setPointer(event) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2,
    )
    return pointer
  }

  function aim(event) {
    setPointer(event)
    camera.updateMatrixWorld()
    raycaster.setFromCamera(pointer, camera)
    return raycaster.intersectObjects(treeMeshes, false)[0]
  }

  function getAttachment(hit) {
    const normal = hit.face.normal.clone()
      .applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld))
    if (normal.dot(raycaster.ray.direction) > 0) normal.negate()
    const front = normal.x ** 2 + normal.z ** 2 > 0.02 ? normal : camera.position.clone().sub(hit.point)
    return { point: hit.point.clone(), normal, facing: Math.atan2(front.x, front.z) }
  }

  function paintPreview(event) {
    if (!preview) return
    const hit = aim(event)
    preview.object.visible = Boolean(hit)
    if (hit) applyAttachment(preview, getAttachment(hit))
  }

  function interact(event) {
    const hit = aim(event)
    if (!preview) {
      const nearest = raycaster.intersectObjects(pickable, false)[0]
      const ornament = nearest && (!hit || nearest.distance < hit.distance) ? nearest.object.userData.ornament : null
      if (!ornament || selected !== ornament) select(ornament)
      return
    }
    if (!hit) {
      select(null)
      return
    }
    const attachment = getAttachment(hit)
    const before = captureOrnaments()
    const ornament = createOrnament(preview.type, assets)
    ornament.size = preview.size
    ornament.relativeRotation.copy(preview.relativeRotation)
    attachOrnament(ornament)
    applyAttachment(ornament, attachment)
    select(ornament)
    history.commit(before)
  }

  function attachOrnament(ornament) {
    ornament.meshes = []
    ornament.object.traverse((node) => {
      if (!node.isMesh) return
      node.userData.ornament = ornament
      ornament.meshes.push(node)
      pickable.push(node)
    })
    decorations.add(ornament)
    scene.add(ornament.object)
  }

  function removeSelected() {
    if (!selected || gizmoPointer !== null) return
    const before = captureOrnaments()
    const { object, meshes } = selected
    object.removeFromParent()
    for (const mesh of meshes) pickable.splice(pickable.indexOf(mesh), 1)
    decorations.delete(selected)
    select(null)
    history.commit(before)
  }

  function transformPointer(event) {
    setPointer(event)
    return { x: pointer.x, y: pointer.y, button: event.button }
  }

  function hoverGizmo(event) {
    gizmo.updateMatrixWorld(true)
    const input = transformPointer(event)
    transform.pointerHover(input)
    return input
  }

  // Capture gizmo gestures before OrbitControls sees them. Other gestures still reach OrbitControls.
  canvas.addEventListener('pointerdown', (event) => {
    if (screen !== 'editor') return
    if (gizmoPointer !== null) {
      event.stopImmediatePropagation()
      return
    }
    if (event.button !== 0) return
    if (transform.object && !activePointers.size) {
      const input = hoverGizmo(event)
      transform.pointerDown(input)
      if (transform.dragging) {
        pendingEdit = captureOrnaments()
        gizmoPointer = event.pointerId
        controls.enabled = false
        setAutoRotate(false)
        canvas.setPointerCapture(event.pointerId)
        event.stopImmediatePropagation()
        return
      }
    }
    if (!activePointers.size) gestureMoved = false
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (activePointers.size > 1) gestureMoved = true
    if (gestureMoved && preview) preview.object.visible = false
    else paintPreview(event)
  }, true)
  canvas.addEventListener('pointermove', (event) => {
    if (screen !== 'editor') return
    if (gizmoPointer !== null) {
      if (gizmoPointer === event.pointerId) transform.pointerMove(transformPointer(event))
      event.stopImmediatePropagation()
      return
    }
    if (transform.object && !activePointers.size && event.pointerType !== 'touch') hoverGizmo(event)
    const start = activePointers.get(event.pointerId)
    const threshold = event.pointerType === 'touch' ? 10 : 6
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > threshold) gestureMoved = true
    if (activePointers.size && gestureMoved) {
      if (preview) preview.object.visible = false
      return
    }
    if (!start) paintPreview(event)
  }, true)
  function endTransform(event) {
    if (gizmoPointer === null) return false
    if (gizmoPointer === event.pointerId) {
      transform.pointerUp(null)
      gizmoPointer = null
      controls.enabled = true
      const before = pendingEdit
      pendingEdit = null
      if (before) history.commit(before)
    }
    event.stopImmediatePropagation()
    return true
  }
  canvas.addEventListener('pointerup', (event) => {
    if (screen !== 'editor') return
    if (endTransform(event)) return
    const start = activePointers.get(event.pointerId)
    activePointers.delete(event.pointerId)
    if (!start) return
    const threshold = event.pointerType === 'touch' ? 10 : 6
    if (!gestureMoved && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= threshold) interact(event)
    if (preview) preview.object.visible = false
  }, true)
  canvas.addEventListener('pointercancel', (event) => {
    if (screen !== 'editor') return
    if (endTransform(event)) return
    activePointers.delete(event.pointerId)
    gestureMoved = true
    if (preview) preview.object.visible = false
  }, true)
  canvas.addEventListener('lostpointercapture', endTransform)
  canvas.addEventListener('pointerleave', () => {
    if (preview) preview.object.visible = false
  })
  canvas.addEventListener('wheel', (event) => {
    if (gizmoPointer !== null) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    if (preview) preview.object.visible = false
  }, { capture: true, passive: false })
  const keyActions = {
    ArrowLeft: () => controls.rotateLeft(0.12), ArrowRight: () => controls.rotateLeft(-0.12),
    ArrowUp: () => controls.rotateUp(-0.12), ArrowDown: () => controls.rotateUp(0.12),
    '+': () => controls.dollyIn(1.15), '=': () => controls.dollyIn(1.15), '-': () => controls.dollyOut(1.15),
    Delete: removeSelected,
  }
  canvas.addEventListener('keydown', (event) => {
    if (gizmoPointer !== null || !Object.hasOwn(keyActions, event.key)) return
    if (event.key === 'Delete' && screen !== 'editor') return
    event.preventDefault()
    keyActions[event.key]()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && gizmoPointer === null) {
      if (screen === 'editor') select(null)
      else presentation.back()
    }
    if (screen !== 'editor' || !event.ctrlKey || event.altKey || event.metaKey) return
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input,textarea,select'))) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    useHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo')
  })

  undoButton.addEventListener('click', () => useHistory('undo'))
  redoButton.addEventListener('click', () => useHistory('redo'))
  lightsButton.addEventListener('click', () => {
    setLights(!lightsOn)
    persist()
  })
  document.querySelector('#reset-view').addEventListener('click', () => {
    if (gizmoPointer === null) resetView()
  })
  rotateButton.addEventListener('click', () => {
    if (gizmoPointer !== null) return
    if (preview) select(null)
    if (transform.object) setEditMode()
    setAutoRotate(!controls.autoRotate)
  })
  for (const button of tools) button.addEventListener('click', () => {
    if (selected && gizmoPointer === null) setEditMode(editMode === button.dataset.edit ? null : button.dataset.edit)
  })
  document.querySelector('#duplicate').addEventListener('click', () => {
    if (selected && gizmoPointer === null) beginPlacement(selected.type, null, selected)
  })
  document.querySelector('#delete').addEventListener('click', removeSelected)
  function changeSize(factor) {
    if (!selected || gizmoPointer !== null) return
    const before = captureOrnaments()
    selected.object.scale.setScalar(THREE.MathUtils.clamp(selected.object.scale.x * factor, 0.2, 2))
    history.commit(before)
  }
  document.querySelector('#scale-up').addEventListener('click', () => changeSize(1.12))
  document.querySelector('#scale-down').addEventListener('click', () => changeSize(1 / 1.12))
  const calendar = mountCalendar(
    document.querySelector('#calendar'),
    thumbnails,
    (type, cell) => { if (gizmoPointer === null) beginPlacement(type, cell) },
    (day) => {
      if (gizmoPointer !== null) return
      select(null)
      updateInstruction(`${day}번 장식은 준비 중이에요.`)
    },
    persist,
  )
  const resetDecorations = document.querySelector('#reset-decorations')
  resetDecorations.addEventListener('click', () => {
    if (gizmoPointer !== null || !window.confirm('배치한 장식과 캘린더 개봉 상태를 초기화할까요?')) return
    restoreOrnaments([])
    calendar.restore([])
    history.clear()
  })

  function renderPhoto(context, width, height) {
    const previousSize = renderer.getSize(new THREE.Vector2())
    const previousRatio = renderer.getPixelRatio()
    const previousAspect = camera.aspect
    const wasVisible = gizmo.visible
    try {
      gizmo.visible = false
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      context.drawImage(canvas, 0, 0, width, height)
    } finally {
      renderer.setPixelRatio(previousRatio)
      renderer.setSize(previousSize.x, previousSize.y, false)
      camera.aspect = previousAspect
      camera.updateProjectionMatrix()
      gizmo.visible = wasVisible
    }
  }

  const presentation = createPresentation({
    changeMode(next, previous, stage) {
      if (previous === 'editor') {
        editorView = captureView()
        editorAutoRotate = controls.autoRotate
        select(null)
        setAutoRotate(false)
        canvas.removeAttribute('aria-describedby')
      }
      screen = next
      stageElement = next === 'editor' ? viewport : stage
      if (canvas.parentElement !== stageElement) stageElement.append(canvas)
      resize()
      if (previous === 'editor' && editorView) restoreView(editorView)
      if (next === 'editor' && editorView) {
        restoreView(editorView)
        editorView = null
        setAutoRotate(editorAutoRotate)
        canvas.setAttribute('aria-describedby', 'instructions')
        persist()
      }
    },
    renderTree: renderPhoto,
  })
  const photoButton = document.querySelector('#photo-mode')
  const cardButton = document.querySelector('#card-mode')
  photoButton.addEventListener('click', () => { if (gizmoPointer === null) presentation.open('photo', photoButton) })
  cardButton.addEventListener('click', () => { if (gizmoPointer === null) presentation.open('compose', cardButton) })

  const saved = readState()
  setLights(saved?.lights ?? true)
  resize()
  if (saved) {
    restoreOrnaments(saved.ornaments)
    calendar.restore(saved.days)
    if (saved.camera) restoreView(saved.camera)
  }
  readyToSave = true
  for (const button of [lightsButton, rotateButton, document.querySelector('#reset-view'), photoButton, cardButton, resetDecorations]) {
    button.disabled = false
  }
  let lastCameraSave = 0
  controls.addEventListener('change', () => {
    if (screen !== 'editor') return
    clearTimeout(cameraSaveTimer)
    if (performance.now() - lastCameraSave > 180) {
      lastCameraSave = performance.now()
      persist()
    } else {
      cameraSaveTimer = setTimeout(persist, 120)
    }
  })
  window.addEventListener('pagehide', persist)
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist() })
  const observer = new ResizeObserver(resize)
  observer.observe(viewport)
  observer.observe(document.querySelector('#presentation-stage'))
  let lastTime
  renderer.setAnimationLoop((time) => {
    const delta = lastTime === undefined ? 0 : Math.min((time - lastTime) / 1000, 0.05)
    lastTime = time
    if (gizmoPointer === null) controls.update(delta)
    if (selected) composer.render(delta)
    else renderer.render(scene, camera)
  })
  viewport.dataset.ready = 'true'
  showStatus('')
}

start().catch((error) => {
  showStatus('트리 장면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 페이지를 새로고침해 주세요.', true)
  console.error(error)
})
