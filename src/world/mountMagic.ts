import * as T from 'three'
import { signatures } from '../mounts.ts'

// All coordinates relative to the mount. Reuse the same pool for breath, shockwaves and trails.
export function mountMagic(parent: T.Object3D) {
  const root = new T.Group()
  parent.add(root)
  const mat = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 }, tone: { value: new T.Color() }, strength: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform float clock,strength;uniform vec3 tone;
 void main(){float k=v.y*24.-clock*16.;float n=.5+.5*sin(31.416*v.x+k+sin(k*1.6+v.x*62.832)*2.);
 gl_FragColor=vec4(tone*(.8+n)+vec3(.9,.42,.06)*pow(n,5.),strength*(.18+.56*n)*(1.-smoothstep(.74,1.,v.y)));}`,
  })
  const plume = new T.Mesh(new T.CylinderGeometry(1, 0.1, 1, 24, 1, true), mat)
  const ring = new T.Mesh(new T.TorusGeometry(1, 0.044, 6, 56), mat)
  const dome = new T.Mesh(new T.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat)
  const sparks = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    124,
  )
  const point = new T.Object3D(),
    color = new T.Color(),
    start = new T.Vector3(),
    end = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0),
    dir = new T.Vector3()
  let n = 0
  function mote(x: number, y: number, z: number, size: number, c: number, stretch = 1) {
    point.position.set(x, y, z)
    point.scale.set(size, size, size * stretch)
    point.updateMatrix()
    sparks.setMatrixAt(n, point.matrix)
    sparks.setColorAt(n++, color.setHex(c))
  }
  sparks.frustumCulled = false
  root.add(plume, ring, dome, sparks)
  function update(
    id: number,
    elapsed: number,
    t: number,
    jaw?: T.Object3D,
    tips?: T.Group[],
    mini = false,
    radiant = false,
  ) {
    const skill = signatures[id]
    root.visible = !!skill || !!tips || radiant
    if (!root.visible) return
    n = 0
    plume.visible = ring.visible = dome.visible = false
    const u = mat.uniforms
    u.clock.value = t
    if (skill) {
      const beam = id === 7,
        stream = id === 5 || beam || id === 3
      u.tone.value.setHex(skill.color)
      u.strength.value = Math.min(1, elapsed * 6, (2 - elapsed) * 3)
      if (stream && jaw) {
        parent.worldToLocal(jaw.getWorldPosition(start))
        const length = (mini ? 8 : beam ? 20 : 13) * Math.min(1, 0.1 + elapsed * 3)
        end.copy(start)
        end.z -= length
        end.y -= mini ? 1.3 : 3
        dir.subVectors(end, start)
        const width = beam ? 0.75 : id === 3 ? 3.7 : mini ? 1.8 : 4.2
        plume.position.lerpVectors(start, end, 0.5)
        plume.scale.set(width, dir.length(), width)
        plume.quaternion.setFromUnitVectors(axis, dir.normalize())
        plume.visible = true
        for (let j = 0; j < 94; j++) {
          const f = (t * 1.42 + j * 0.618) % 1,
            a = j * 2.4 + t * 5,
            r = (beam ? 0.43 : f) * width * (0.24 + (0.74 * (j % 7)) / 7)
          mote(
            start.x + r * Math.cos(a),
            start.y + (end.y - start.y) * f + r * Math.sin(a),
            start.z - length * f,
            (0.085 + (beam ? 0.1 : f * 0.36)) * u.strength.value,
            j % 4 ? skill.color : 0xffd25a,
            beam ? 5 : 1.6,
          )
        }
      } else {
        const phase = Math.max(0, (elapsed - (id === 6 ? 0.72 : 0)) / (id === 6 ? 1.28 : 2))
        const radius = (mini ? 4.2 : id === 2 ? 8 : id >= 6 ? 11 : 5.5) * Math.sqrt(phase)
        ring.visible = phase > 0
        ring.rotation.x = Math.PI / 2
        ring.scale.setScalar(radius)
        ring.position.y = mini ? 0.15 : (id >= 3 && id <= 8) || id >= 12 ? -1.65 : 0.2
        dome.visible = id === 8
        dome.position.copy(ring.position)
        dome.scale.setScalar(radius)
        for (let j = 0; j < 80; j++) {
          const a = j * 2.4,
            f = (t * 1.5 + j * 0.715) % 1,
            r = radius * (1 - 0.3 * f)
          mote(
            r * Math.cos(a),
            ring.position.y + Math.sin(f * 3.14) * (id === 8 ? radius : 0.95),
            r * Math.sin(a) + (id < 3 || id === 4 ? f * 5 : 0),
            (id === 2 ? 0.29 : 0.105) * (1 - f) * u.strength.value,
            j % 3 ? skill.color : id === 2 ? 0x735444 : 0xffdf98,
            2,
          )
        }
      }
    }
    if (radiant && !skill)
      for (let j = 0; j < 24; j++) {
        const a = t * 2 + j * 0.262
        mote(Math.cos(a) * 1.42, 0.25 * Math.sin(3 * a), Math.sin(a) * 1.42, 0.055, 0xffcb45, 1.3)
      }
    if (tips)
      for (const tip of tips) {
        parent.worldToLocal(tip.getWorldPosition(start))
        for (let i = 0; i < 14; i++)
          mote(start.x, start.y - 0.012 * i, start.z + 0.22 * i, 0.065 - i * 0.004, 0x70eafa, 3.5)
      }
    sparks.count = n
    sparks.instanceMatrix.needsUpdate = true
    if (n) sparks.instanceColor!.needsUpdate = true
  }
  return {
    update,
    dispose() {
      mat.dispose()
      sparks.material.dispose()
    },
  }
}
