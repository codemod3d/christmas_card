import { Box3, Color, PerspectiveCamera, Scene, Vector3 } from 'three'
import { createOrnament, ornaments } from './ornaments.js'

const gifts = ['ball', 'star']

export function makeThumbnails(renderer, assets, environment) {
  const scene = new Scene()
  scene.environment = environment
  scene.environmentIntensity = 1.4
  scene.background = new Color(0xe2eddf)
  const camera = new PerspectiveCamera(32, 1, 0.01, 5)
  const thumbs = {}
  renderer.setSize(64, 64, false)
  for (const type of gifts) {
    const { object } = createOrnament(type, assets)
    scene.add(object)
    const size = new Box3().setFromObject(object).getSize(new Vector3()).length()
    camera.position.set(0.3, 0.22, 1).normalize().multiplyScalar(size * 1.9)
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
    thumbs[type] = renderer.domElement.toDataURL()
    object.removeFromParent()
  }
  return thumbs
}

export function mountCalendar(container, thumbnails, onPick, onUnavailable, onChange) {
  const cells = Array.from({ length: 24 }, (_, index) => {
    const day = index + 1
    const type = gifts[index]
    const cell = document.createElement('button')
    cell.type = 'button'
    cell.className = 'day'
    cell.dataset.day = String(day)
    function render(open) {
      cell.dataset.opened = String(open)
      if (!open) {
        cell.textContent = String(day)
        cell.setAttribute('aria-label', `${day}번 열기`)
        cell.removeAttribute('aria-pressed')
        return
      }
      if (!type) {
        const placeholder = document.createElement('span')
        placeholder.className = 'placeholder'
        placeholder.textContent = '·'
        cell.replaceChildren(placeholder)
        cell.setAttribute('aria-label', `${day}번 장식 준비 중`)
        return
      }
      const img = document.createElement('img')
      img.src = thumbnails[type]
      img.alt = ''
      cell.replaceChildren(img)
      cell.setAttribute('aria-label', `${day}번 ${ornaments[type].label} 배치`)
      cell.setAttribute('aria-pressed', 'false')
    }
    render(false)
    cell.addEventListener('click', () => {
      if (cell.dataset.opened === 'true') {
        if (type) onPick(type, cell)
        else onUnavailable(day)
        return
      }
      render(true)
      onChange()
      if (!type) onUnavailable(day)
    })
    return { cell, render, day }
  })
  container.replaceChildren(...cells.map(({ cell }) => cell))
  return {
    opened() { return cells.filter(({ cell }) => cell.dataset.opened === 'true').map(({ day }) => day) },
    restore(days) {
      for (const { day, render } of cells) render(days.includes(day))
    },
  }
}
