const storageKey = 'christmas-tree-editor-v1'

function tuple(value, length) {
  return Array.isArray(value) && value.length === length && value.every(Number.isFinite)
}

function quaternion(value) {
  return tuple(value, 4) && Math.hypot(...value) > 0.0001 && Math.hypot(...value) < 2
}

export function readState() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey))
    if (!value || value.version !== 1) return null
    const ornaments = Array.isArray(value.ornaments) ? value.ornaments.filter((item) =>
      item && ['star', 'ball'].includes(item.type)
      && tuple(item.position, 3) && item.position.every((n) => Math.abs(n) < 10000)
      && quaternion(item.rotation) && quaternion(item.surfaceRotation)
      && Number.isFinite(item.scale) && item.scale >= 0.2 && item.scale <= 2) : []
    const days = Array.isArray(value.days) ? [...new Set(value.days.filter((day) =>
      Number.isInteger(day) && day >= 1 && day <= 24))] : []
    const view = value.camera
    const camera = view && tuple(view.position, 3) && tuple(view.target, 3)
      && view.position.every((n) => Math.abs(n) < 100)
      && view.target.every((n) => Math.abs(n) < 10)
      && Number.isFinite(view.fit) && view.fit >= 0.5 && view.fit < 200
      && Math.hypot(...view.position.map((n, i) => n - view.target[i])) > 0.01 ? view : null
    return { ornaments, days, lights: value.lights !== false, camera }
  } catch {
    return null
  }
}

export function writeState(state) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...state, version: 1 }))
  } catch {
    // Storage may be blocked or full. The current session remains usable.
  }
}

export function createHistory(capture, restore, change) {
  const past = []
  const future = []
  return {
    get canUndo() { return past.length > 0 },
    get canRedo() { return future.length > 0 },
    commit(before) {
      const after = capture()
      if (JSON.stringify(before) === JSON.stringify(after)) return
      past.push({ before, after })
      if (past.length > 80) past.shift()
      future.length = 0
      change()
    },
    undo() {
      const action = past.pop()
      if (!action) return
      future.push(action)
      restore(action.before)
      change()
    },
    redo() {
      const action = future.pop()
      if (!action) return
      past.push(action)
      restore(action.after)
      change()
    },
    clear() {
      past.length = 0
      future.length = 0
      change()
    },
  }
}
