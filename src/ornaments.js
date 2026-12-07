import { Box3, Group, Quaternion, Vector3 } from 'three'

const up = new Vector3(0, 1, 0)

export const ornaments = {
  star: { label: '별', size: 0.65, contactDepth: 0.014 },
  ball: { label: '볼', size: 1, contactDepth: 0.012 },
}

export function prepareOrnament(model, type) {
  const center = new Box3().setFromObject(model, true).getCenter(new Vector3())
  const points = []
  model.traverse((node) => {
    if (!node.isMesh) return
    const positions = node.geometry.getAttribute('position')
    const vertex = new Vector3()
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld).sub(center)
      points.push(vertex.clone())
    }
  })
  if (!points.length) throw new Error(`${type} requires mesh geometry`)

  // The GLBs include the authoring position. Center their geometry before instancing.
  const template = new Group()
  template.add(model)
  model.position.sub(center)
  return { template, points }
}

export function createOrnament(type, assets, ghost = false) {
  const asset = assets[type]
  if (!asset) throw new Error(`Unknown ornament: ${type}`)
  const object = asset.template.clone(true)
  const materials = new Map()
  object.traverse((node) => {
    if (!node.isMesh) return
    const surfaces = Array.isArray(node.material) ? node.material : [node.material]
    node.castShadow = !ghost && surfaces.some((surface) => !surface.transmission && !surface.transparent)
    if (!ghost) return
    const previewMaterials = surfaces.map((surface) => {
      if (!materials.has(surface)) {
        const material = surface.clone()
        material.transparent = true
        material.opacity = 0.48
        material.depthWrite = false
        if (material.transmission !== undefined) material.transmission = 0
        materials.set(surface, material)
      }
      return materials.get(surface)
    })
    node.material = Array.isArray(node.material) ? previewMaterials : previewMaterials[0]
  })
  return {
    type, object, points: asset.points, materials,
    size: ornaments[type].size,
    surfaceRotation: new Quaternion(),
    relativeRotation: new Quaternion(),
  }
}

export function applyAttachment(ornament, attachment) {
  const { point, normal, facing } = attachment
  const { object, points, size, surfaceRotation, relativeRotation, type } = ornament
  surfaceRotation.setFromAxisAngle(up, facing)
  object.quaternion.copy(surfaceRotation).multiply(relativeRotation)
  object.scale.setScalar(size)

  // Fit the back of the rotated ornament to the hit surface while keeping local Y upright.
  const localNormal = normal.clone().applyQuaternion(object.quaternion.clone().invert())
  let back = Infinity
  for (const vertex of points) back = Math.min(back, vertex.dot(localNormal))
  const depth = ornaments[type].contactDepth
  object.position.copy(point).addScaledVector(normal, (-back - depth) * size)
  object.updateMatrixWorld(true)
}

export function disposePreview(preview) {
  if (!preview) return
  preview.object.removeFromParent()
  for (const material of preview.materials.values()) material.dispose()
}
