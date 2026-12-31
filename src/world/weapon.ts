import * as T from 'three'
import type { Role } from '../classes.ts'
import { Batch } from './mesh.ts'

export const auraBand = (n: number) => (n < 3 ? 0 : n < 5 ? 1 : n < 7 ? 2 : n < 9 ? 3 : n === 9 ? 4 : 5)
export const tones = [0xffffff, 0x9beaff, 0x0bcfff, 0xb744ff, 0xff3210, 0xffc434]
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
// Shared by both hands and scabbards of one hero. All animation is uniform-driven.
export function weaponAura(weapons: T.Mesh[], role: Role) {
  const uniforms = { time: { value: 0 }, power: { value: 0 }, hue: { value: new T.Color() } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.BackSide,
    vertexShader: `uniform float time,power;varying vec3 p;void main(){
 p=position;float f=sin(2.*p.y-time*8.+p.x)*.5+.5;
 vec3 q=p+normal*(.08+power*.085+f*.021*power*power);
 q.xz*=1.+.018*power*power;gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}`,
    fragmentShader: `varying vec3 p;uniform float time,power;uniform vec3 hue;
 void main(){float f=.5+.5*sin(p.y*1.7-time*9.+sin(p.x*4.+time*3.));
 vec3 c=hue;if(power>2.5)c=mix(c,vec3(1.,.39,.04),pow(f,4.));
 if(power>4.5)c+=.36*(1.+cos(vec3(0.,2.,4.)+p.y-time*5.));
 gl_FragColor=vec4(c*(.6+f*1.4),(.047+power*.026)*(.7+.3*sin(time*5.)+.4*f));}`,
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 48 }, (_, i) => [i / 48, Math.sin(i * 65), Math.cos(i * 65)]).flat(),
      3,
    ),
  )
  const glitter = new T.ShaderMaterial({
    uniforms,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float power,time;varying float fade;void main(){
 float a=position.x*299.+time*(power*.75);
 float u=fract(position.x*13.+time*.48);
 float r=1.+power*.49;
 vec3 p=vec3(r*cos(a),${role === 'Archer' ? '-12.+26.' : role === 'Mage' ? '8.+15.' : role === 'Assassin' ? '1.+14.' : '2.+20.'}*u,r*sin(a));
 fade=sin(u*3.14159);
 if(power>4.5&&position.x>.65){a=position.x*18.85+time*2.;p=vec3(4.*cos(a),${role === 'Mage' ? '18.' : role === 'Archer' ? '0.' : '9.'}+sin(a)*2.,4.*sin(a));fade=.9;}
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=(1.3+power*.74)*fade;}`,
    fragmentShader: `uniform vec3 hue;varying float fade;void main(){vec2 d=abs(gl_PointCoord-.5);
 gl_FragColor=vec4(hue+vec3(.45),fade*(1.-smoothstep(.05,.48,d.x+d.y)));}`,
  })
  const orbit = new T.TorusGeometry(3.75, 0.094, 4, 36)
  const layers = weapons.map((w) => {
    const shell = new T.Mesh(w.geometry, material),
      motes = new T.Points(geo, glitter)
    const outer = new T.Mesh(w.geometry, material),
      corona = new T.Mesh(orbit, material)
    outer.scale.set(1.22, 1.05, 1.38)
    corona.position.y = role === 'Mage' ? 18 : role === 'Archer' ? 0 : role === 'Assassin' ? 7.5 : 10
    corona.scale.setScalar(0.75)
    shell.visible = motes.visible = outer.visible = corona.visible = false
    motes.frustumCulled = false
    w.add(shell, motes, outer, corona)
    return { shell, motes, outer, corona }
  })
  return {
    material,
    glitter,
    update(t: number, n: number) {
      const band = auraBand(n)
      uniforms.time.value = t
      uniforms.power.value = band
      uniforms.hue.value.setHex(tones[band])
      geo.setDrawRange(0, [0, 4, 12, 22, 30, 48][band])
      for (const l of layers) {
        l.shell.visible = n > 0
        l.motes.visible = band > 0
        l.outer.visible = band >= 4
        l.corona.visible = band === 5
        if (l.corona.visible) l.corona.rotation.set(1.08 + 0.26 * Math.sin(t * 2.5), t * 1.4, t * 0.66)
      }
    },
    replace(g: T.BufferGeometry) {
      const old = new Set(weapons.map((w) => w.geometry))
      for (const w of weapons) w.geometry = g
      for (const l of layers) l.shell.geometry = l.outer.geometry = g
      for (const previous of old) previous.dispose()
    },
  }
}
