import * as T from 'three'
import type { Hazard } from '../encounters.ts'
import { floorAt } from './land.ts'

function decal() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: {
      angle: { value: 0 },
      ring: { value: 0 },
      lane: { value: false },
      progress: { value: 0 },
      burst: { value: 0 },
    },
    vertexShader: `varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform float angle,ring,progress,burst;uniform bool lane;
 void main(){
 float d=length(v),a=abs(atan(v.x,v.y));
 float edge=1.-d;
 if(ring>0.) edge=min(edge,d-ring);
 if(angle>0.) edge=min(edge,(angle-a)*d);
 float f=(d-ring)/(1.-ring);
 if(lane){edge=1.-max(abs(v.x),abs(v.y)); f=.5+.5*v.y;}
 if(edge<0.) discard;
 float rim=1.-smoothstep(.015,.034,edge);
 float sweep=1.-smoothstep(.004,.018,abs(f-progress));
 float hot=max(rim,sweep*.68);
 vec3 color=mix(vec3(1.,.009,.019),vec3(2.,.68,.075),hot);
 gl_FragColor=vec4(color+burst*vec3(2.,.86,.16),min(1.,.19+.29*step(f,progress)+.75*hot+burst));
 }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 32, 32).rotateX(-Math.PI / 2), material)
  mesh.layers.enable(1)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  return mesh
}
export class TelegraphManager {
  pool: ReturnType<typeof decal>[] = []
  active = new Map<
    string,
    { mesh: ReturnType<typeof decal>; seen: boolean; stop?: () => void; life: number }
  >()
  scene: T.Scene
  constructor(scene: T.Scene) {
    this.scene = scene
  }
  show(z: Hazard, room: boolean, hum?: (duration: number) => () => void, burst = false) {
    const key = [z.owner, z.kind, z.x, z.z, z.yaw].join('/')
    let entry = this.active.get(key)
    if (!entry) {
      const mesh = this.pool.pop() ?? decal(),
        w = z.halfWidth ?? z.r,
        l = z.halfWidth ? z.r / 2 : z.r
      const x = z.x + (z.halfWidth ? l * Math.sin(z.yaw) : 0),
        y = z.z - (z.halfWidth ? l * Math.cos(z.yaw) : 0)
      mesh.rotation.y = -z.yaw
      mesh.position.set(x, 0, y)
      mesh.scale.set(w * 2, 1, l * 2)
      const pos = mesh.geometry.attributes.position,
        point = new T.Vector3()
      mesh.updateMatrix()
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix)
        pos.setY(i, (room ? 24 : floorAt(point.x, point.z)) + 0.105)
      }
      pos.needsUpdate = true
      const u = mesh.material.uniforms
      u.angle.value = z.angle / 2
      u.ring.value = z.ring ? 1 - 3 / z.r : 0
      u.lane.value = !!z.halfWidth
      u.burst.value = burst ? 1 : 0
      this.scene.add(mesh)
      entry = { mesh, seen: true, life: burst ? 0.2 : 0, stop: hum?.(z.left) }
      this.active.set(key, entry)
    }
    if (burst) {
      entry.stop?.()
      entry.stop = undefined
      entry.life = 0.2
    }
    entry.seen = true
    entry.mesh.material.uniforms.progress.value = burst ? 1 : Math.min(1, 1 - z.left / z.duration)
  }
  end(dt: number) {
    for (const [key, e] of this.active) {
      if (e.life > 0) {
        e.life = Math.max(0, e.life - dt)
        e.mesh.material.uniforms.burst.value = e.life * 5
        e.seen = e.life > 0
      }
      if (!e.seen) {
        e.stop?.()
        e.mesh.removeFromParent()
        this.pool.push(e.mesh)
        this.active.delete(key)
      }
      e.seen = false
    }
  }
  dispose() {
    for (const e of this.active.values()) {
      e.stop?.()
      this.pool.push(e.mesh)
    }
    this.active.clear()
    for (const m of this.pool) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this.pool = []
  }
}
