import * as T from 'three'

export type V = [number, number, number]
const rgb = new T.Color()
const a = new T.Vector3(),
  b = new T.Vector3()
export const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 })
export const stone = new T.MeshLambertMaterial({ vertexColors: true })
export const leaves = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
export function shade(c: number, k: number) {
  return rgb.setHex(c).multiplyScalar(k).getHex()
}

// One indexed buffer per chunk or animated bone, without hidden terrain faces.
export class Batch {
  pos: number[] = []
  normals: number[] = []
  colors: number[] = []
  index: number[] = []
  quad(v: V, w: V, x: V, y: V, color: number, low = 1, hi = 1) {
    const i = this.pos.length / 3
    a.set(w[0] - v[0], w[1] - v[1], w[2] - v[2])
    b.set(y[0] - v[0], y[1] - v[1], y[2] - v[2])
    a.cross(b).normalize()
    rgb.setHex(color)
    this.pos.push(...v, ...w, ...x, ...y)
    for (let k = 0; k < 4; k++) {
      this.normals.push(a.x, a.y, a.z)
      const s = k < 2 ? low : hi
      this.colors.push(rgb.r * s, rgb.g * s, rgb.b * s)
    }
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  top(x: number, y: number, z: number, w: number, d: number, c: number, ao = 1) {
    this.quad([x, y, z + d], [x + w, y, z + d], [x + w, y, z], [x, y, z], c, ao)
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, ao = 1) {
    const l = x - w / 2,
      r = x + w / 2,
      u = y + h / 2,
      f = z - d / 2,
      g = z + d / 2,
      t = y - h / 2
    this.top(l, u, f, w, d, color)
    this.quad([l, t, f], [r, t, f], [r, t, g], [l, t, g], color)
    this.quad([l, t, g], [r, t, g], [r, u, g], [l, u, g], color, ao)
    this.quad([r, t, f], [l, t, f], [l, u, f], [r, u, f], color, ao)
    this.quad([r, t, g], [r, t, f], [r, u, f], [r, u, g], color, ao)
    this.quad([l, t, f], [l, t, g], [l, u, g], [l, u, f], color, ao)
  }
  mesh(material: T.Material = painted, shadow = true) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setIndex(this.index)
    const mesh = new T.Mesh(geo, material)
    mesh.castShadow = shadow
    mesh.receiveShadow = shadow
    return mesh
  }
}
export function part(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function bone(parent: T.Object3D, build: (b: Batch) => void, x = 0, y = 0, z = 0) {
  const batch = new Batch()
  build(batch)
  const mesh = batch.mesh()
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

export function disposeTree(scene: T.Object3D, materials = false) {
  const seen = new Set<T.Material | T.BufferGeometry | T.Texture>()
  scene.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) obj.dispose()
    if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Sprite) {
      if (!(obj instanceof T.Sprite)) seen.add(obj.geometry)
      if (materials)
        for (const m of [obj.material].flat()) {
          seen.add(m)
          if (m.map) seen.add(m.map)
        }
      if (obj instanceof T.Sprite) {
        obj.material.map?.dispose()
        obj.material.dispose()
      }
    }
    if (obj instanceof T.DirectionalLight) obj.shadow.dispose()
  })
  for (const v of seen) v.dispose()
}
