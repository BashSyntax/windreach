import * as T from 'three'
import { random, smooth } from './land.ts'

export const weatherStates = ['Clear', 'Light Weather', 'Active Weather'] as const
const cycle = [0, 1, 2, 1, 0, 2] as const
const interval = 180
const biomes = [
  'Sanctuary Haven',
  'Verdant Meadow',
  'Ironwood Plains',
  'Frostveil Highlands',
  'Embercrag Wastes',
  'Astral Spire Plateau',
]
const strength = [0, 0.42, 1]
export const nightLight = (hour: number) => smooth((Math.abs(hour - 12) - 5) / 2)

export class Lanterns {
  anchors: number[] = []
  night = 0
}

// The static prefix contains lantern centers. Remaining vertices are seeds,
// wrapped in world space around the camera in the vertex shader. Draw ranges
// change on preset switches without reallocating or uploading attributes.
export const capacity = 1800
export function weather(scene: T.Scene, lamps: Lanterns) {
  const fixed = lamps.anchors.length / 3
  const positions = new Float32Array((capacity + fixed) * 3)
  positions.set(lamps.anchors)
  const rand = random(584)
  for (let i = fixed * 3; i < positions.length; i++) positions[i] = rand()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  const u = {
    anchors: { value: fixed },
    time: { value: 0 },
    kind: { value: 0 },
    amount: { value: 0 },
    night: { value: 0 },
    pixels: { value: 720 },
  }
  const material = new T.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
    uniform float anchors, time, kind, amount, night, pixels;
    varying float shape, alpha;
    varying vec3 tint;
    void main() {
      float id = float(gl_VertexID);
      vec4 eye;
      float diameter;
      if (id < anchors) {
        eye = viewMatrix * vec4(position,1.);
        eye.z += .62;
        shape = 5.;
        diameter = 4.1;
        tint = vec3(1.5,.49,.065);
        alpha = night * (1. - smoothstep(30.,62.,-eye.z));
      } else {
        float phase = position.x * 104.;
        float speed = .74 + .48 * position.z;
        float wave = sin(phase + time * 1.8);
        shape = kind == 1. && mod(id, 7.) < 1. ? 0. : kind;
        vec3 size = vec3(28.,15.,28.);
        vec3 drift = vec3(wave,0.,cos(phase+time));
        alpha = amount;
        if (shape == 0.) {
          drift.y = .55 * sin(phase+time*.63);
          tint = vec3(2.6,1.65,.18);
          diameter = .29;
          alpha = night * (.56 + .44 * wave);
        } else if (shape == 1.) {
          drift = vec3(1.25,-11.5,.37) * time * speed;
          diameter = .32;
          tint = vec3(.61,.77,.96);
          alpha *= .36;
        } else if (shape == 2.) {
          drift.y = -1.16*time*speed;
          drift.x += .54*time;
          diameter = .078 + .064*position.y;
          tint = vec3(.96,1.32,1.58);
        } else if (shape == 3.) {
          drift.y = time*.92*speed;
          tint = vec3(2.6,.28+.45*position.y,.034);
          diameter = .19;
          alpha *= .77 + .21*wave;
        } else {
          drift.y = .24*time + .35*wave;
          tint = position.y < .36 ? vec3(2.,1.42,.5) : vec3(.61,1.68,1.98);
          diameter = .24;
          alpha *= .64 + .36*wave;
        }
        vec3 delta = mod(position*size + drift - cameraPosition, size) - .5*size;
        alpha *= smoothstep(1.2,3.,length(delta)) * (1.-smoothstep(10.,14.,length(delta.xz)));
        alpha *= 1.-smoothstep(6.,7.5,abs(delta.y));
        eye = vec4(mat3(viewMatrix)*delta,1.);
      }
      gl_PointSize = clamp(pixels * diameter / max(1.,-eye.z), 2., shape==5. ? 420. : 42.);
      gl_Position = projectionMatrix * eye;
      if (alpha < .002) gl_Position = vec4(2.,2.,2.,1.);
    }`,
    fragmentShader: `
    varying float shape, alpha;
    varying vec3 tint;
    void main() {
      vec2 p = gl_PointCoord*2.-1.;
      float d = length(p);
      float mask;
      if (shape == 1.) {
        float w = max(.045, fwidth(p.x)*.65);
        mask = (1.-smoothstep(.0,w,abs(p.x+.1*p.y))) * (1.-p.y*p.y);
      } else if (shape == 2.) {
        float arm = abs(sin(3.*atan(p.y,p.x)));
        mask = (1.-smoothstep(.04,.34,arm*d)) * (1.-smoothstep(.5,1.,d));
      } else if (shape == 4.) {
        mask = max(1.-smoothstep(.0,.39,d), (1.-smoothstep(.0,.16,min(abs(p.x),abs(p.y))))*(1.-d));
      } else {
        float halo = pow(max(0.,1.-d),3.);
        mask = shape == 5. ? halo*.63 : halo*.58 + (1.-smoothstep(.08,.27,d));
      }
      gl_FragColor = vec4(tint, mask*alpha);
      #include <colorspace_fragment>
    }`,
  })
  const points = new T.Points(geometry, material)
  points.name = 'Biome weather and lanterns'
  points.frustumCulled = false
  scene.add(points)
  let budget = capacity,
    biome = -2,
    state = -1,
    start = 0,
    from = 0,
    target = 0
  function detail(density: number, pixels: number) {
    budget = Math.round(capacity * density)
    u.pixels.value = pixels
  }
  function update(camera: T.Camera, zone: string, t: number, now: number) {
    const next = biomes.indexOf(zone)
    const phase = Math.floor(now / 1000 / interval) + Math.max(0, next)
    const level = next < 0 ? 0 : cycle[phase % cycle.length]
    const kind = next < 0 ? 0 : Math.max(1, next - 1)
    if (level !== state || biome !== next) {
      from = kind === u.kind.value ? u.amount.value : 0
      target = strength[level]
      state = level
      biome = next
      u.kind.value = kind
      start = t
    }
    u.time.value = t
    u.amount.value = t - start >= 3 ? target : from + (target - from) * smooth((t - start) / 3)
    u.night.value = lamps.night
    const halos = budget === capacity && lamps.night > 0 && zone !== '' ? fixed : 0
    const active = u.amount.value > 0 || (kind === 1 && lamps.night > 0)
    const count = active ? budget : 0
    geometry.setDrawRange(fixed - halos, halos + count)
    points.visible = halos + count > 0
    points.position.copy(camera.position)
    return budget && kind === 1 ? u.amount.value : 0
  }
  return {
    points,
    update,
    detail,
    get state() {
      return weatherStates[state]
    },
  }
}
