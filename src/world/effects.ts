import { Impact } from './impact.ts'
import * as T from 'three'
import { BloomEffect, EffectComposer, EffectPass, RenderPass, BlendFunction } from 'postprocessing'
import { clamp, floorAt } from './land.ts'
import type { Body, Effect } from '../game.ts'

// All surfaces share the same UV grid. The vertex stage sweeps it along the
// blade path, pressure front, ground fracture or dragon breath.
const vertex = `
uniform float form,kind,age,span,stage;
varying vec2 v;
void main(){
 v=uv;
 float u=uv.x,w=uv.y-.5,a=6.283185*u;
 vec3 p;
 if(form<.5 || form>1.5){
   float radius=form<.5?(kind==4.?1.+age*5.:1.55):form<2.5?.55+age*3.7:1.2;
   if(form==3.)radius=.3+uv.y*(kind==3.?5.:2.);
   p=vec3(cos(a),0.,sin(a))*(radius+w*(form<.5?.64:.34));
 }else if(kind==0.||kind==7.){
   float hit=stage;
   if(kind==7.){
     if(age>.5)hit=3.;
     else if(u<.5){hit=1.;u=min(1.,u*96./47.);}
     else {hit=2.;u=u*2.-1.;if(age<.18)w=0.;}
   }
   v.x=u;
   float q=(u-.5)*2.95;
   float r=2.+w*(kind==7.?1.05:.63)*sin(u*3.14159);
   float side=hit==3.?0.:hit==2.?-1.:1.;
   float h=sin(q)*r;
   p=vec3(h*.77*side,h*(hit==3.?1.:.7),-cos(q)*r);
   if(hit==3.)p.x=w*.54;
   else if(kind==7.)p.x+=w*.53*side*sin(u*3.14159);
   if(kind==7.){
     p.y+=.68;
     if(age>.5){
       p.z-=17.*(age-.5)/.5;
       p.x*=2.6;
       p.y*=1.5;
     }
   }
 }else if(kind==1.){
   p=vec3(cos(a),0.,sin(a))*(3.5+w*1.4);
   p.y=.54*sin(2.*a+age*15.);
 }else if(kind==2.){
   p=vec3(cos(a)*(1.3+w),sin(a)*(1.3+w),-age*9.+w*2.);
 }else if(kind==3.){
   p=vec3(cos(a),0.,sin(a))*(.6+age*5.+w);
   p.y=-.9+abs(sin(15.*a))*1.05*(1.-age);
 }else if(kind==4.){
   p=vec3(cos(a),0.,sin(a))*(1.1+w*.14);
   p.y=-1.+(w+.5)*(1.6+sin(13.*a+age*9.));
 }else if(kind==8.){
   float ph=a*3.-age*18.;
   p=vec3(u*1.5*cos(ph)+w*(1.+4.*u),u*1.5*sin(ph)+w*.59,-span*u);
 }else p=vec3(cos(a),0.,sin(a))*(.7+w*.5+age);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const fragment = `
varying vec2 v;
uniform vec3 tint;
uniform float age,form,kind,power;
void main(){
 float edge=abs(v.y*2.-1.);
 float wave=sin(62.8*v.x-age*15.+5.*sin(v.y*7.+age*5.));
 float mask=1.-smoothstep(.12,.98,edge);
 if(form==3.)mask=step(.74,cos(v.x*50.26+sin(v.y*24.)))*(1.-v.y);else if(form==0.&&kind!=4.) mask=(.14+.86*step(.48,cos(v.x*100.53)))*mask+smoothstep(.82,.94,edge);
 else if(form==1.) mask*=smoothstep(.0,.2,v.x)*smoothstep(.0,.07,1.-v.x)*smoothstep(age-1.,age+.2,1.+wave*.65);
 float core=pow(max(mask,0.),3.);
 gl_FragColor=vec4((tint*(1.45*mask+5.*core)+vec3(.85*core))*power,1.);
}`
const glow = { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }
const talentColors: Partial<Record<NonNullable<Effect['talent']>, number>> = {
  scorch: 0xff6314,
  bleed: 0xff123e,
  blast: 0xff9d27,
  chill: 0x75ecff,
  echo: 0xba61ff,
  split: 0x50ffc9,
  rend: 0xff233a,
  quake: 0xffc745,
}
const colors = [
  0x8acaff, 0xffdb88, 0xbdd4ed, 0xffad34, 0xf52912, 0xff2860, 0xffbc44, 0xffb634, 0xff5308, 0xb48e53,
  0xff4032,
]
export const windups = [0.105, 0.045, 0.03, 0.55, 0.07, 0.08, 0.08, 0.04, 0.12, 0.001, 0.04]
const impact = [0.2, 0.46, 0.24, 0.65, 0.46, 0.19, 0.23, 0.52, 0.28, 0.001, 0.04]
export function pose(age: number, id: number) {
  const start = windups[id],
    t = age - start
  return age < start
    ? -0.54 * Math.sin((age / start) * 1.571)
    : t < 0.09
      ? -0.54 + (1.54 * t) / 0.09
      : Math.pow(1 - clamp((t - 0.09) / 0.31), 2)
}

export class ImpactPause {
  private remaining = 0
  private next = 0
  reset() {
    this.remaining = this.next = 0
  }
  trigger(time: number, amount: number) {
    if (time < this.next) return
    this.remaining = Math.min(0.045, amount)
    this.next = time + 0.25
  }
  consume(dt: number) {
    const held = Math.min(dt, this.remaining)
    this.remaining -= held
    return held
  }
}

export function pool<TValue>(size: number, create: () => TValue) {
  const items = Array.from({ length: size }, create)
  let cursor = 0
  return {
    items,
    take: () => items[cursor++ % size],
    clear: (release: (item: TValue) => void) => {
      items.forEach(release)
      items.length = 0
    },
  }
}

function trail(scene: T.Scene, camera: T.Camera) {
  const count = 40,
    history = new Float32Array(count * 3)
  const g = new T.PlaneGeometry(1, 1, count - 1, 4),
    attr = g.attributes.position as T.BufferAttribute
  attr.setUsage(T.DynamicDrawUsage)
  const mat = new T.ShaderMaterial({
    ...glow,
    uniforms: { plume: { value: new T.Color() }, gain: { value: 0 } },
    vertexShader:
      'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform vec3 plume;uniform float gain;void main(){
 float l=1.-smoothstep(.0,.28+.72*gain,v.x);
 float w=pow(1.-abs(v.y*2.-1.),2.);
 gl_FragColor=vec4(mix(plume,vec3(1.),w*w*gain*.7)*l*w*(1.+gain*4.),1.);}`,
  })
  const mesh = new T.Mesh(g, mat),
    p = new T.Vector3()
  mesh.frustumCulled = false
  scene.add(mesh)
  let head = 0,
    n = 0
  return (tip: T.Object3D, on: boolean, boost: number, id: number) => {
    mesh.visible = on
    if (!on) {
      n = 0
      return
    }
    tip.getWorldPosition(p)
    mat.uniforms.plume.value.setHex(
      id === 9 ? 0xffcf40 : id === 7 ? 0xff6322 : id === 8 ? 0xff2847 : 0x70deff,
    )
    mat.uniforms.gain.value = boost
    head = (head + count - 1) % count
    history[head * 3] = p.x
    history[head * 3 + 1] = p.y
    history[head * 3 + 2] = p.z
    const m = camera.matrixWorld.elements
    n = Math.min(count, n + 1)
    for (let i = 0; i < count; i++) {
      const j = ((head + Math.min(n - 1, i)) % count) * 3,
        w = (0.085 + 0.39 * boost) * (1 - i / count)
      for (let row = 0; row <= 4; row++) {
        const offset = (row * 0.5 - 1) * w
        attr.setXYZ(
          i + count * row,
          history[j] + offset * m[0],
          history[j + 1] + offset * m[1],
          history[j + 2] + offset * m[2],
        )
      }
    }
    attr.needsUpdate = true
  }
}
export function effects(scene: T.Scene, camera: T.Camera, renderer: T.WebGLRenderer, hero: T.Group) {
  // Only the HDR emissive cores exceed the bloom gate. Terrain stays in the base pass.
  const composer = new EffectComposer(renderer, { frameBufferType: T.HalfFloatType, multisampling: 2 })
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    intensity: 0.66,
    luminanceThreshold: 2.4,
    luminanceSmoothing: 0.25,
    mipmapBlur: true,
    levels: 4,
  })
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new EffectPass(camera, bloom))
  const speed = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { time: { value: 0 }, rush: { value: 0 } },
      vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform float time,rush;void main(){
 float r=length(v),a=floor(atan(v.y,v.x)*93.);
 float line=pow(max(0.,sin(a*49.3)),32.)*smoothstep(.55,1.,sin(r*8.-time*18.+a));
 gl_FragColor=vec4(mix(vec3(.015,.045,.105),vec3(.53,.92,1.),line),rush*smoothstep(.39,1.21,r)*(.36+.54*line));}`,
    }),
  )
  speed.frustumCulled = false
  speed.renderOrder = 999
  scene.add(speed)
  const trails = [trail(scene, camera), trail(scene, camera)]
  const geo = new T.PlaneGeometry(1, 1, 96, 4)
  const sparkGeo = new T.OctahedronGeometry(0.09),
    dummy = new T.Object3D(),
    forward = new T.Vector3()
  const lamps = [new T.PointLight(0xffffff, 0, 7), new T.PointLight(0xffffff, 0, 7)]
  scene.add(...lamps)
  const bones: T.Object3D[] = []
  hero.traverse((node) => bones.push(node))
  const ghosts = pool(3, () => {
    const group = hero.clone(),
      mat = new T.MeshBasicMaterial({ ...glow, color: 0xcab79a })
    const parts: T.Object3D[] = []
    group.traverse((o) => {
      parts.push(o)
      if (o instanceof T.Mesh) {
        o.material = mat
        o.castShadow = false
      }
    })
    scene.add(group)
    group.visible = false
    return { group, parts, mat, life: 0 }
  })
  const slots = pool(16, () => {
    const group = new T.Group(),
      tint = new T.Color()
    const layers = [0, 1, 2, 3].map((form) => {
      const mat = new T.ShaderMaterial({
        ...glow,
        forceSinglePass: true,
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          form: { value: form },
          kind: { value: 0 },
          stage: { value: 1 },
          age: { value: 0 },
          span: { value: 0 },
          tint: { value: tint },
          power: { value: 0 },
        },
      })
      const mesh = new T.Mesh(geo, mat)
      mesh.frustumCulled = false
      group.add(mesh)
      return mesh
    })
    const sparks = new T.InstancedMesh(sparkGeo, new T.MeshBasicMaterial({ ...glow }), 30)
    sparks.frustumCulled = false
    group.add(sparks)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 96
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    const number = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false }))
    number.layers.set(1)
    number.renderOrder = 1000
    group.add(number)
    scene.add(group)
    group.visible = false
    return {
      group,
      tint,
      layers,
      sparks,
      canvas,
      tex,
      number,
      age: 0,
      id: 0,
      origin: new T.Vector3(),
      end: new T.Vector3(),
      jaw: undefined as T.Object3D | undefined,
      dissolve: false,
      landing: false,
      event: null as Effect | null,
      hit: false,
    }
  })
  const feel = new Impact()
  let time = 0,
    ghostTime = 0
  const flashes = new Map<string, number>()
  const options = {
    particles: 1,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches || localStorage.calm === '1',
    sound: (_id: number, _climb = 0) => {},
    impact: feel,
    hum:
      (_duration: number): (() => void) =>
      () => {},
    wind: (_gain: number) => {},
  }
  function cast(e: Effect, p: Body, target?: Body, jaw?: T.Object3D, step = 0) {
    const id =
      e.skill === 7 && !('flying' in p) ? 10 : e.skill === 0 && 'flying' in p && p.flying ? 8 : e.skill
    const s = slots.take()
    s.jaw = id === 8 ? jaw : undefined
    s.dissolve = step === 3
    s.landing = step === 2
    s.event = e
    s.age = e.landing ? 0.65 : 0
    s.hit = false
    s.id = id
    s.group.visible = true
    s.origin.set(p.x, (p.y < 0 && !step ? 0 : p.y) + 1, p.z)
    forward.set(Math.sin(p.yaw), 0, -Math.cos(p.yaw))
    if (id === 8) s.origin.addScaledVector(forward, 4)
    s.end.copy(s.origin)
    if (target) s.end.set(target.x, target.y + 1, target.z)
    else if ([0, 2, 3, 7, 8].includes(id))
      s.end.addScaledVector(forward, [1.7, 0, 9, 6, 0, 0, 0, 17, 18][id])
    if (e.landing) s.end.copy(s.origin)
    s.tint.setHex(
      'role' in p && p.role === 'Mage' && e.damageOnly
        ? [0x66faff, 0xff8730, 0x98ecff, 0xb16dff, 0x73deff, 0, 0, 0xffbc52][id]
        : step === 4
          ? 0x86eaff
          : id === 0 && e.stage === 2
            ? 0xecffff
            : id === 0 && e.stage === 3
              ? 0xffce77
              : colors[id],
    )
    const tint = e.talent && talentColors[e.talent]
    if (tint) s.tint.setHex(tint)
    if (e.siphon || e.miss) s.tint.setHex(e.miss ? 0xffedaa : 0x39ff89)
    if (!options.reduced && id !== 9) {
      lamps[0].position.copy(s.origin)
      lamps[0].color.copy(s.tint)
      lamps[0].intensity = 4
    }
    s.sparks.material.color.copy(s.tint).multiplyScalar(id === 9 ? 0.56 : 1.6)
    s.layers.forEach((mesh, i) => {
      const scale =
        e.talent === 'quake' && i === 1 ? 1.43 : e.talent === 'scorch' || e.talent === 'bleed' ? 0.32 : 1
      mesh.scale.set(scale, 1, scale)
      mesh.rotation.set(0, -p.yaw, 0)
      const u = mesh.material.uniforms
      u.kind.value = id
      u.stage.value = e.stage ?? 1
      u.span.value = s.end.distanceTo(s.origin)
      mesh.position.copy(i >= 2 || (i === 1 && id === 3) ? s.end : s.origin)
      if (i !== 1)
        mesh.position.y = i === 3 ? Math.max(0, floorAt(s.end.x, s.end.z)) + 0.07 : mesh.position.y - 0.88
      if (i === 1 && id === 8) {
        mesh.lookAt(s.end)
        mesh.rotateY(Math.PI)
      }
    })
    s.number.visible = false
    if (e.amount || e.miss) {
      const c = s.canvas.getContext('2d')!
      c.clearRect(0, 0, 256, 96)
      c.textAlign = 'center'
      c.font = 'bold ' + (e.crit ? 68 : 54) + 'px sans-serif'
      c.lineWidth = 9
      c.strokeStyle = '#181328'
      c.fillStyle = e.miss
        ? '#ffefbc'
        : e.heal
          ? '#71ff94'
          : e.crit
            ? '#ffb434'
            : id === 7
              ? '#ff695f'
              : id === 0
                ? '#fff4cc'
                : '#91edff'
      if (tint && !e.crit) c.fillStyle = '#' + tint.toString(16).padStart(6, '0')
      const text = e.miss ? 'MISS' : (e.heal ? '+' : '') + e.amount + (e.siphon ? ' HP' : e.crit ? '!' : '')
      c.strokeText(text, 128, 69)
      c.fillText(text, 128, 69)
      s.tex.needsUpdate = true
    }
  }
  function update(
    dt: number,
    local: string,
    boost: number,
    dash: boolean,
    shadow = false,
    origin?: Effect['origin'],
  ) {
    time += dt
    if (options.reduced) feel.clear()
    speed.visible = boost > 0.02 && !options.reduced
    speed.material.uniforms.time.value = time
    speed.material.uniforms.rush.value = boost
    ghostTime -= dt
    if (dash && !options.reduced && (origin || ghostTime <= 0)) {
      const g = ghosts.take()
      hero.getWorldPosition(g.group.position)
      if (origin) {
        g.group.position.x = origin.x
        g.group.position.z = origin.z
      }
      g.mat.color.setHex(shadow ? 0x9130fa : 0xcab79a)
      hero.getWorldQuaternion(g.group.quaternion)
      for (let i = 1; i < bones.length; i++) {
        g.parts[i].position.copy(bones[i].position)
        g.parts[i].quaternion.copy(bones[i].quaternion)
        g.parts[i].scale.copy(bones[i].scale)
      }
      g.life = shadow ? 0.32 : 0.24
      ghostTime = 0.06
    }
    for (const g of ghosts.items) {
      g.life -= dt
      g.group.visible = g.life > 0
      g.mat.opacity = Math.max(0, g.life) * 0.72
    }
    for (const l of lamps) l.intensity *= Math.exp(-dt * 14)
    for (const [key, end] of flashes) if (time > end) flashes.delete(key)
    for (const s of slots.items) {
      if (!s.event) continue
      const id = s.id,
        e = s.event,
        a = (s.age += dt),
        b = a - (e.damageOnly ? 0 : impact[id]),
        dust = id === 9
      if (b > (dust ? (s.dissolve ? 0.91 : 0.5) : 1.44)) {
        s.group.visible = false
        s.event = null
        s.jaw = undefined
        continue
      }
      if (s.jaw) {
        const flame = s.layers[1]
        s.jaw.getWorldPosition(flame.position)
        if (!e.target) {
          forward.set(0, 0, -1).applyQuaternion(flame.quaternion)
          s.end.copy(flame.position).addScaledVector(forward, 18)
        } else {
          flame.lookAt(s.end)
          flame.rotateY(Math.PI)
          flame.material.uniforms.span.value = flame.position.distanceTo(s.end)
        }
      }
      if (!s.hit && b >= 0) {
        s.hit = true
        if (!dust) {
          const lamp = lamps[0].intensity < lamps[1].intensity ? lamps[0] : lamps[1]
          lamp.position.copy(s.end)
          lamp.color.copy(s.tint)
          lamp.intensity = options.reduced ? 1 : 9
          if (e.target && !e.heal && !e.miss) flashes.set(e.target, time + 0.105)
          if (!options.reduced && e.actor === local) feel.hit(e)
        }
      }
      s.layers.forEach((mesh, i) => {
        const f =
          i === 0
            ? a / 0.42
            : i === 1
              ? (a - windups[id]) / (impact[id] - windups[id] + (id === 8 ? 0.52 : id === 7 ? 0.38 : 0.21))
              : i === 2
                ? b / 0.38
                : b / 1.44
        mesh.visible = (!e.damageOnly || i >= 2) && f >= 0 && f < 1 && (!dust || (i === 2 && s.landing))
        if (i === 0 && id !== 4 && id !== 6) mesh.visible = false
        if (i === 3 && id !== 3 && id !== 7 && !e.crit) mesh.visible = false
        if (e.miss || (e.siphon && i !== 2)) mesh.visible = false
        if (!mesh.visible) return
        const u = mesh.material.uniforms
        u.age.value = e.siphon ? 0.17 * (1 - f) : f
        if (e.siphon) mesh.position.y = s.end.y - 0.9 + f * 0.84
        u.power.value =
          (options.reduced ? 0.24 : 1) *
          (i === 3 ? 0.29 : dust ? 0.04 : i === 2 ? 0.13 : i === 0 ? 0.12 : id === 2 ? 0.22 : 0.48) *
          Math.sin(Math.PI * Math.sqrt(f))
        if (i === 1 && id === 7 && f > 0.5) {
          u.power.value = (options.reduced ? 0.2 : 0.88) * Math.min(1, (1 - f) * 8)
          forward
            .set(0, 0, -1)
            .applyQuaternion(mesh.quaternion)
            .multiplyScalar((17 * (f - 0.5)) / 0.5)
            .add(s.origin)
          mesh.position.y = Math.max(0, floorAt(forward.x, forward.z)) + 1
        }
        if (i !== 1 && i !== 3) mesh.rotation.y = f * (i === 3 ? 0.48 : 2.3)
      })
      const debris = !e.damageOnly && [1, 2, 3, 7].includes(id)
      const life = debris && id !== 3 ? a : b
      s.sparks.visible = life >= 0 && life < (debris || s.dissolve ? 0.9 : 0.49)
      if (s.sparks.visible) {
        const d = (1 - Math.exp(-life * 3)) * (dust ? (s.landing ? 1.7 : 0.41) : 2.7)
        s.sparks.count =
          e.siphon || e.miss || e.talent === 'scorch' || e.talent === 'bleed'
            ? 12
            : Math.round((dust && !s.landing && !s.dissolve ? 6 : 30) * options.particles)
        s.sparks.position.copy(s.end)
        if (debris) {
          if (id === 2 || id === 7) {
            const travel = id === 2 ? clamp(a / 0.325) : clamp((a - 0.47) / 0.43)
            s.sparks.position.lerpVectors(s.origin, s.end, travel)
          }
          s.sparks.position.y = Math.max(0, floorAt(s.sparks.position.x, s.sparks.position.z)) + 0.15
          s.sparks.material.color.setHex(e.talent === 'rend' ? 0xffbe40 : id === 7 ? 0xffbf45 : 0x946139)
        }
        for (let j = 0; j < s.sparks.count; j++) {
          const angle = j * 2.4 + (debris && id === 1 ? life * 9 : 0)
          dummy.position.set(
            Math.cos(angle) * d,
            (dust ? -0.96 : 0) + d * (j % 7) * 0.29 - b * b * 6,
            Math.sin(angle) * d,
          )
          if (e.miss || e.siphon) {
            const radius = e.siphon ? 0.82 - life : 0.4 + life * 1.2
            dummy.position.set(
              Math.cos(angle) * radius,
              life * 3 + (j % 4) * 0.23 - 0.72,
              Math.sin(angle) * radius,
            )
          }
          if (debris) {
            const radius = id === 1 ? 2.3 + (j % 4) * 0.46 : id === 3 ? d * 1.9 : 0.5 + (j % 4) * 0.22
            dummy.position.set(
              Math.cos(angle) * radius,
              Math.sin(life * 3.49) * (j % 6) * (0.08 + (id === 3 ? 0.31 : 0)),
              Math.sin(angle) * radius,
            )
          }
          dummy.scale
            .set(1, dust || debris ? 1 : 2.9, 1)
            .multiplyScalar(debris ? (id === 3 ? 2.7 : 1.3) * (1 - life) : 1 - b * 2)
          if (s.dissolve) {
            dummy.position.y = -0.76 + life * (1.5 + (j % 6) * 0.58)
            dummy.scale.setScalar((1 - life) * 1.45)
          }
          dummy.rotation.set(0, -angle, angle + b * 4)
          dummy.updateMatrix()
          s.sparks.setMatrixAt(j, dummy.matrix)
        }
        s.sparks.instanceMatrix.needsUpdate = true
      }
      if ((e.amount || e.miss) && b >= 0) {
        s.number.visible = b < 0.86
        s.number.position.copy(s.end)
        if (e.talent === 'echo' || e.talent === 'split' || (e.talent === 'blast' && !e.crit))
          s.number.position.y += 1
        s.number.position.y += (e.miss ? 2.1 : 1.3) + b * 1.9
        const size =
          clamp(camera.position.distanceTo(s.end) * 0.165, 0.42, 8) *
          (1 - Math.exp(-b * 14) * Math.cos(30 * b))
        s.number.scale.set(size, size * 0.375, 1)
        s.number.material.opacity = clamp((0.86 - b) * 4)
      }
    }
  }
  function shake(out: T.Vector3) {
    const t = feel.phase
    return out.set(Math.sin(t * 1.3), Math.sin(t), Math.cos(t * 1.1)).multiplyScalar(feel.amplitude)
  }
  return {
    cast,
    update,
    options,
    shake,
    trails,
    flashes,
    reset() {
      feel.clear()
    },
    composer,
    dispose() {
      slots.clear((s) => s.sparks.dispose())
      composer.dispose()
    },
  }
}
