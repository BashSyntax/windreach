import * as T from 'three'
import type { Role } from '../classes.ts'
import { Batch } from './mesh.ts'

export const auraBand = (n: number) => (n < 3 ? 0 : n < 5 ? 1 : n < 7 ? 2 : n < 9 ? 3 : n === 9 ? 4 : 5)
// The six power bands still control coarse extrusion. All lighting and
// ornamentation use the exact enhancement level, independently of item rarity.
export const auras = [
  // primary, outer, opacity, motes, rings
  [0, 0, 0, 0, 0],
  [0xffda9b, 0xbb7840, 0.09, 0, 0],
  [0x85d7ff, 0xfff6e0, 0.53, 0, 0],
  [0x4bbaff, 0xa2efff, 0.55, 0, 0],
  [0x0aff99, 0x0adcff, 0.62, 0, 0],
  [0x396cff, 0xba5aff, 0.66, 0, 0],
  [0x8636ff, 0xde5aff, 0.71, 12, 0],
  [0xffbb15, 0xff7306, 0.76, 16, 0],
  [0xff1433, 0xffb321, 0.82, 26, 1],
  [0xae43ff, 0xffefb3, 0.88, 34, 1],
  [0xfff7cd, 0x933eff, 0.96, 48, 2],
].map(([color, outer, opacity, motes, rings]) => ({ color, outer, opacity, motes, rings }))
// Keep every preset inside its milestone's particle range.
const lowMotes = [0, 0, 0, 0, 0, 0, 10, 14, 22, 30, 40]
export const auraTier = (n: number) => auras[n] ?? auras[0]
export function trailColor(n: number, index: number) {
  const aura = auraTier(n)
  return n === 10 && index % 4 === 0 ? 0xffbb29 : n >= 8 && index % 3 === 0 ? aura.outer : aura.color
}
export const lengths = [18.55, 20, 21, 22, 24]
export function forgeShape(b: Batch, role: Role, t: number) {
  const box = b.box.bind(b),
    gold = 0xffbf40,
    ash = 0x30263d,
    wood = 0x86472b,
    alloy = [0x9faab7, 0xc8dedf, 0x285baf, 0x392057, 0xc57419][t],
    jewel = [0xe3f1ff, 0x68efab, 0x35d9ff, 0xdd75ff, role === 'Assassin' ? 0xff3250 : 0xfff27d][t],
    trim = [0x676779, 0xd08d45, 0xbddeff, 0x8c52ef, gold][t]
  const sides = [-1, 1]
  if (role === 'Archer') {
    const span = 11 + t * 1.65
    box(0, 0, 0, 1.4, 7, 1.45, wood)
    for (const s of sides) {
      for (let j = 0; j <= 6 + t; j++) {
        const u = j / (6 + t),
          curve = (t ? 5 : 3.25) * u * u - (t ? (2.3 * Math.max(0, u - 0.72)) / 0.28 : 0)
        box(
          0,
          s * (3 + u * (span - 3)),
          curve,
          1 + t * 0.12,
          2,
          1.8,
          j === 6 + t ? trim : t < 2 ? wood : alloy,
        )
        if (t > 1 && j % 2 === 0) box(0, s * (3 + u * (span - 3)), curve - 1, 1.3, 1.42, 0.69, jewel)
      }
      for (let j = 0; j < t; j++) {
        box(0, s * (2.5 + j * 0.76), 0, 1.67, 0.46, 1.76, trim)
        box(0, s * (span - 4 + j * 1.51), -j * 0.89, 1.1, 2.3, 0.95, trim)
        if (t >= 3) box(0, s * (span - 5 + j * 1.75), -j * 0.87 - 1, 1.24, 1.3, 0.66, jewel)
      }
    }
    box(0.74, 1, 0, 1.58, 0.45, 1.97, trim)
    if (t === 4)
      for (const s of sides)
        for (let j = 0; j < 4; j++) {
          box(0, s * (6 + j * 1.6), -1 - j * 1.24, 1.67, 2.25, 2.1, gold)
          box(0, s * (5 + j * 1.57), -2 - j * 1.24, 1, 1.1, 1.4, jewel)
        }
    return
  }
  if (role === 'Mage') {
    for (let j = 0; j < 13; j++) {
      box(
        t ? 0 : Math.round(Math.sin(j * 1.3)) * 0.52,
        j * 2 - 11,
        0,
        1.43,
        2.42,
        1.53,
        t < 2 ? wood : alloy,
      )
      if (t && j % 3 === 0) box(0, j * 2 - 11, 0, 2, 0.63, 2, t === 1 ? 0x96a1b0 : trim)
      if (t >= 2) box(Math.sin(j) * 0.95, j * 2 - 11, Math.cos(j) * 0.95, 0.82, 1.95, 0.86, jewel)
    }
    if (t >= 3)
      for (let j = 0; j < 20; j++) {
        const a = (j * Math.PI) / 10
        box(4.5 * Math.sin(a), 18 + 4.5 * Math.cos(a), 0, 1.14, 1.24, 0.84, trim)
        box(3 * Math.cos(a), 18, 3 * Math.sin(a), 0.85, 0.86, 1.1, jewel)
      }
    if (t === 4)
      for (const s of sides)
        for (let j = 0; j < 5; j++)
          box(s * (3 + j * 0.86), 17 + j * 1.45, 0, 1.31, 2.54, 1.65, j === 4 ? jewel : gold)
    if (!t) {
      box(0.74, 14, 0, 2, 3, 2, wood)
      box(1.72, 16, 0, 1.68, 2, 2, wood)
      return
    }
    for (const s of sides)
      for (let j = 0; j < t * 2; j++) {
        const x = t === 1 ? 1 : 1 + Math.sin(j * 0.5) * t
        box(s * x, 13 + j, 0, 1.3, 1.8, 1.42, j === t * 2 - 1 ? jewel : trim)
        if (t > 2) box(s * (x + 1), 12 + j, 0.1, 0.65, 1.2, 1, alloy)
      }
    return
  }
  const short = role === 'Assassin',
    guard = short ? 2.4 : 3.1,
    length = short ? 12 + t : lengths[t]
  box(0, 0, 0, 1.15, guard * 2, 1.18, wood)
  box(0, guard, 0, (short ? 4 : 6) + t, 1.1, 1.78, trim)
  box(0, -guard, 0, 1.66, 1.4, 1.63, t >= 2 ? jewel : trim)
  for (const s of sides) {
    for (let j = 0; j < t; j++) {
      const x = s * ((short ? 1.85 : 2.65) + j * 0.83)
      box(x, guard + 0.65 + j * (t === 3 ? 1.47 : 0.83), 0, 1.14, 1.65, 1.42, trim)
      if (t >= 2) box(x, guard + 0.58 + j * 0.82, 0.77, 0.74, 0.78, 0.6, jewel)
      if (t === 4) {
        box(x, guard + j * 1.27, 0, 0.77, 2.75, 1, j === 3 ? jewel : gold)
        box(s * 0.91, -guard - 0.24, 0, 0.46, 2, 1, gold)
      }
    }
  }
  const count = 8 + t * 2,
    step = (length - guard) / count
  for (let j = 0; j < count; j++) {
    const u = j / count,
      y = guard + (j + 0.5) * step,
      z = short ? [0, 0.3 * u, 2 * u * u, 2.8 * Math.sin(u * 3), 2.22 * u * u][t] : 0,
      w = (short ? 2 : 2.75) + t * 0.55 - (short ? 1.4 * u : 0)
    const width = w * Math.min(1, 4 * (1 - u))
    if (t < 3 || (t === 3 && u < 0.5)) box(0, y, z, width, step + 0.1, 1.04, alloy)
    else for (const s of sides) box(s * width * 0.31, y, z, width * 0.34, step + 0.1, 1.26, alloy)
    if (t && (t !== 3 || u < 0.5))
      box(0, y, z, (t === 4 ? 0.26 : 0.16) * width, step + 0.11, 1.23, t === 1 ? ash : jewel)
    for (const s of sides) box(s * width * 0.49, y, z, 0.39, step + 0.12, 1.1, t >= 3 ? jewel : 0xeaf6ff)
    if (t && j % 3 === 1)
      box(short ? 0.45 * width : 0, y, z, short ? 1.35 : width * 0.61, 0.41, 1.45, t === 1 ? trim : jewel)
  }
}
// One immutable ornament buffer per rider. XY is the plane of a seal, with
// twelve diamond marks around its rim. The storm tier exposes only the marks.
function sealGeometry() {
  const vertices: number[] = []
  const point = (a: number, r: number) => vertices.push(Math.sin(a) * r, Math.cos(a) * r, 0)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    point(a, 1.3)
    point(a - 0.09, 1.08)
    point(a, 0.96)
    point(a, 1.3)
    point(a, 0.96)
    point(a + 0.09, 1.08)
  }
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI) / 32,
      b = ((i + 1) * Math.PI) / 32
    point(a, 0.94)
    point(a, 1)
    point(b, 0.94)
    point(b, 0.94)
    point(a, 1)
    point(b, 1)
  }
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
}

export function weaponAura(weapons: T.Mesh[], role: Role) {
  const low = role === 'Archer' ? -15 : role === 'Mage' ? -11 : 2
  const high = role === 'Archer' ? 15 : role === 'Mage' ? 21 : role === 'Assassin' ? 15 : 22
  const focal = role === 'Mage' ? 18 : (low + high) / 2
  const uniforms = {
    time: { value: 0 },
    power: { value: 0 },
    tier: { value: 0 },
    opacity: { value: 0 },
    hue: { value: new T.Color() },
    accent: { value: new T.Color() },
    span: { value: new T.Vector2(low, high - low) },
  }
  const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float tier,time,power;
    varying vec3 p; varying float rim;
    void main(){
      p=position;
      rim=1.-abs(normalize(normalMatrix*normal).z);
      float swell=tier==1.?.008:.12+.062*tier+(.06+.016*power)*sin(time*3.-p.y);
      vec3 q=p+normal*swell;
      q.xz*=1.+(tier<2.?0.:.044*tier);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
    }`,
    fragmentShader: `uniform vec3 hue,accent; uniform float tier,time,opacity;
    varying vec3 p; varying float rim;
    void main(){
      float wave=.5+.5*sin(p.y*1.3-time*(tier<4.?1.7:5.)+p.x);
      float pulse=.5+.5*cos(4.*time);
      float light=.92+.42*rim;
      if(tier==1.){
        float band=pow(max(0.,cos(.21*p.y-time*2.2)),32.);
        gl_FragColor=vec4(hue,band*opacity*(.6+rim));return;
      }
      if(tier==2.)light+=.28*pulse;
      if(tier==2.) light+=3.*pow(max(0.,cos(.14*p.y-2.7*time)),95.)*pow(max(0.,sin(2.7*time)),6.);
      if(tier==3.) light+=.24*wave;
      if(tier>=4.) light+=.2+wave*.46;
      if(tier>=6.) light+=pulse*.44;
      vec3 c=mix(hue,accent,tier>=4.?pow(wave,3.)*.36:rim*.32);
      if(tier==6.)c=mix(hue,accent,.28*rim);
      if(tier==9.) c=mix(c,vec3(1.),pow(wave,6.));
      if(tier==10.) {
        c=mix(hue,vec3(1.,.47,.035),.52*wave);
        light=.82+.22*pulse+.22*rim;
      }
      gl_FragColor=vec4(c*light,opacity*(.76+.24*rim));
      #include <colorspace_fragment>
    }`,
  })
  const mantle = new T.ShaderMaterial({
    ...additive,
    uniforms,
    side: T.BackSide,
    vertexShader: `uniform float tier,time;varying float fire;
    void main(){
      fire=.5+.5*sin(position.y*1.4-time*6.+position.x);
      vec3 q=position+normal*(.24+.135*tier+fire*(.64+.07*tier)+(tier==10.?.66:0.));
      q.xz*=1.+tier*.082;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
    }`,
    fragmentShader: `uniform vec3 hue,accent; uniform float tier,time; varying float fire;
    void main(){
      vec3 c=mix(hue,accent,fire);
      if(tier==6.)c=mix(hue,accent,pow(fire,5.));
      if(tier==10.)c=mix(accent,vec3(1.,.49,.03),pow(fire,2.));
      gl_FragColor=vec4(c*(1.1+fire),.18+.027*tier);
    }`,
  })
  const sparks = new T.BufferGeometry().setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 48 }, (_, i) => [i, (i * 0.618) % 1, i % 2]).flat(),
      3,
    ),
  )
  const glitter = new T.ShaderMaterial({
    ...additive,
    uniforms,
    vertexShader: `uniform vec2 span;uniform float tier,time;varying float fade,side;
    void main(){
      side=position.z;
      float u=fract(position.y+time*(tier==10.?-.52:tier==5.?.8:.45));
      float a=position.x*1.77+time*1.8;
      if(tier>=8.)a+=u*5.+time*1.65;
      float r=4.9+.46*tier+sin(a*4.)*1.9;
      vec3 p=vec3(r*cos(a),span.x+span.y*u,r*sin(a));
      fade=smoothstep(0.,.2,min(u,1.-u));
      vec4 v=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;
      float size=projectionMatrix[3][3]>0.?1.85:clamp(4.5/max(.1,-v.z),.2,.8);
      gl_PointSize=(6.+tier)*(.8+.2*sin(time*6.+a))*size;
    }`,
    fragmentShader: `uniform vec3 hue,accent;uniform float tier;varying float fade,side;
    void main(){
      vec2 d=abs(gl_PointCoord-.5);
      float f=1.-smoothstep(.05,.49,d.x+d.y+min(d.x,d.y)*1.6);
      f+=.28*(1.-smoothstep(.0,.48,length(d)));
      vec3 c=mix(hue,accent,side);
      if(tier==10. && side<.5)c=vec3(1.,.68,.18);
      gl_FragColor=vec4(c*2.+.38,min(1.,f*fade));
    }`,
  })
  const seal = sealGeometry()
  const ring = new T.MeshBasicMaterial({ ...additive, side: T.DoubleSide, forceSinglePass: true })
  // Three ribbon strips share the same pool. The vertex shader re-jags them
  // every 77 ms without reallocating or uploading buffers.
  const bolts = new T.PlaneGeometry(1, 1, 1, 65)
  for (let row = 0; row < 66; row++) {
    const strand = Math.floor(row / 22)
    for (let edge = 0; edge < 2; edge++) bolts.attributes.uv.setXY(2 * row + edge, strand, (row % 22) / 21)
  }
  const indices = []
  for (let row = 0; row < 65; row++) {
    if (row % 22 === 21) continue
    const i = row * 2
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  }
  bolts.setIndex(indices)
  const storm = new T.ShaderMaterial({
    ...additive,
    uniforms,
    blending: T.NormalBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `uniform float time,tier;uniform vec2 span;varying float u,arc,edge;
    void main(){
      u=uv.y;
      arc=uv.x;
      edge=position.x*2.;
      float seed=floor(time*13.);
      float phi=seed*.65+arc*2.094+3.8*u;
      vec2 noise=fract(sin(vec2(357.,617.)*u+seed+arc*44.)*43758.)-.5;
      float envelope=sin(3.14159*u);
      vec2 path=envelope*((6.9+arc)*vec2(cos(phi),sin(phi))+noise*6.8);
      vec3 q=vec3(path.x,span.x+u*span.y,path.y);
      ${role === 'Archer' ? 'q.z+=3.7*abs(2.*u-1.);' : role === 'Assassin' ? 'q.z+=2.*u*u;' : ''}
      vec4 v=modelViewMatrix*vec4(q,1.);
      v.xy+=normalize(vec2(modelViewMatrix[1].y,-modelViewMatrix[1].x)+.00001)*length(modelViewMatrix[0].xyz)*edge*(tier==10.?.9:.34);
      gl_Position=projectionMatrix*v;
    }`,
    fragmentShader: `varying float u,arc,edge;uniform float tier,time;
    void main(){
      if(tier<10. && arc>0.)discard;
      vec3 c=arc<1.?vec3(.03,.85,1.):arc<2.?vec3(.63,.2,1.):vec3(1.,.66,.13);
      float core=1.-smoothstep(.08,.48,abs(edge));
      float flicker=.86+.14*sin(time*56.+arc*5.+u*14.);
      gl_FragColor=vec4(c*1.45+vec3(core),flicker*(1.-smoothstep(.3,1.,abs(edge))));
    }`,
  })
  material.addEventListener('dispose', () => {
    ring.dispose()
    storm.dispose()
    mantle.dispose()
  })
  const layers = weapons.map((w) => {
    const glint = new T.Mesh(w.geometry, material),
      shell = new T.Mesh(w.geometry, material),
      outer = new T.Mesh(w.geometry, mantle)
    const motes = new T.Points(sparks, glitter),
      arcs = new T.Mesh(bolts, storm)
    const halos = [new T.Mesh(seal, ring), new T.Mesh(seal, ring)]
    for (const [i, halo] of halos.entries()) {
      halo.scale.setScalar((role === 'Assassin' ? 4.3 : 6.2) + i * 0.7)
      halo.name = 'Runic halo'
    }
    glint.name = 'Polished edge'
    arcs.name = 'Storm lightning'
    arcs.renderOrder = 4
    shell.name = 'Tempering shell'
    for (const obj of [glint, shell, outer, motes, arcs, ...halos]) {
      obj.visible = false
      obj.frustumCulled = false
      obj.raycast = () => {}
      w.add(obj)
    }
    return { glint, shell, outer, motes, arcs, halos }
  })
  let last = -1,
    lastBudget = -1
  return {
    material,
    glitter,
    layers,
    update(t: number, n: number, budget = 1) {
      uniforms.time.value = t
      if (last !== n || lastBudget !== budget) {
        last = n
        lastBudget = budget
        const spec = auraTier(n)
        ring.blending = n === 10 ? T.NormalBlending : T.AdditiveBlending
        ring.opacity = n === 10 ? 0.93 : 0.8
        uniforms.power.value = auraBand(n)
        uniforms.tier.value = n
        uniforms.hue.value.setHex(spec.color)
        uniforms.accent.value.setHex(spec.outer)
        uniforms.opacity.value = spec.opacity
        const blend = T.MathUtils.clamp((budget - 0.35) / 0.65, 0, 1)
        sparks.setDrawRange(0, Math.round(T.MathUtils.lerp(lowMotes[n] ?? 0, spec.motes, blend)))
        seal.setDrawRange(0, n === 9 ? 72 : Infinity)
        ring.color.setHex(n === 9 ? 0xff64fc : 0xffb032).multiplyScalar(1.35)
        for (const layer of layers) {
          layer.glint.visible = n === 1
          layer.shell.visible = n >= 2
          layer.outer.visible = n >= 4
          layer.motes.visible = n >= 6
          layer.halos[0].visible = spec.rings > 0
          layer.halos[1].visible = spec.rings > 1
          const offset = role === 'Assassin' ? 2.6 : 4
          layer.halos[0].position.y = n === 10 ? focal - offset : focal
          layer.halos[1].position.y = role === 'Mage' ? focal : focal + offset
          layer.arcs.visible = false
        }
      }
      if (n >= 8)
        for (const { arcs, halos } of layers) {
          halos[0].rotation.set(1.05 + 0.13 * Math.sin(t * 2), 0.36 + 0.16 * Math.cos(t), t * 1.45)
          if (n === 10)
            halos[1].rotation.set(-0.93 + 0.15 * Math.cos(t), 0.28 + 0.18 * Math.sin(t), -t * 1.84)
          arcs.visible = n === 10 || (n === 9 && Math.sin(t * 11) > 0.52)
        }
    },
    replace(g: T.BufferGeometry) {
      const old = new Set(weapons.map((w) => w.geometry))
      for (const w of weapons) w.geometry = g
      for (const l of layers) l.glint.geometry = l.shell.geometry = l.outer.geometry = g
      for (const previous of old) previous.dispose()
    },
  }
}
