import * as T from 'three'
import { Batch } from './mesh.ts'
import { random } from './land.ts'

export function sky(scene: T.Scene) {
  const sun = new T.DirectionalLight(0xffebbe, 2.95)
  const light = new T.HemisphereLight(0xd0e8ff, 0xa5add5, 1.84)
  scene.add(sun, sun.target, light)
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { near: 2, far: 160, left: -28, right: 28, top: 28, bottom: -28 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.033
  sun.shadow.bias = -0.00025
  sun.castShadow = true
  scene.fog = new T.FogExp2(0x9bcefa, 0.0057)
  const night = new T.Uniform(0)
  const skybox = new T.Mesh(
    new T.SphereGeometry(510, 32, 16),
    new T.ShaderMaterial({
      depthWrite: false,
      side: T.BackSide,
      uniforms: { night },
      vertexShader: `varying vec3 v;
    void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;uniform float night;
    void main(){
      vec3 d=normalize(v);
      vec3 col=mix(vec3(.73,.89,1.),vec3(.026,.34,.93),smoothstep(-.018,.207,d.y));
      col=mix(col,vec3(.024,.23,.71),smoothstep(.18,.43,d.y));
      vec3 sun=normalize(vec3(-.52,.247,-1.));
      float l=distance(d,sun);
      float angle=atan(d.y-sun.y,d.x-sun.x);
      float rays=.5+.22*sin(angle*22.)+.19*cos(angle*36.)+.12*sin(angle*56.);
      col+=vec3(1.,.7,.23)*pow(rays,4.)*max(.0,.52-l);
      col+=vec3(1.,.69,.28)*(.065/(l+.041)+.49*exp(-l*9.));
      col+=vec3(1.,.97,.78)*smoothstep(.042,.039,l);
      vec3 dusk=mix(vec3(.105,.142,.287),vec3(.009,.018,.073),smoothstep(-.08,.39,d.y));
      dusk+=vec3(.68,.82,1.)*(.009/(l+.03)+1.-smoothstep(.037,.040,l));
      gl_FragColor=vec4(mix(col,dusk,night),1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  skybox.renderOrder = -2
  scene.add(skybox)
  const r = random(7777)
  const clouds = new Batch()
  for (let i = 0; i < 48; i++) {
    const angle = i * 2.399,
      dist = 170 + r() * 190
    const x = Math.sin(angle) * dist,
      z = Math.cos(angle) * dist,
      y = 45 + r() * 59
    const w = 12 + r() * 37
    for (let j = 0; j < 9; j++) {
      const dx = (r() - 0.5) * w * 1.6,
        dz = (r() - 0.5) * w * 0.7
      const h = (1 - Math.abs(dx / w)) * (3 + r() * w * 0.36)
      clouds.box(x + dx, y + h * 0.47, z + dz, w * (0.32 + r() * 0.52), h, w * 0.38, 0xf1f9ff, 0.76)
    }
  }
  const cloudMaterial = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  const cloudMesh = clouds.mesh(cloudMaterial, false)
  scene.add(cloudMesh)
  const water = new T.Mesh(
    new T.PlaneGeometry(1400, 1400),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, night },
      vertexShader: `varying vec3 v;
    void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}`,
      fragmentShader: `uniform float time,night;varying vec3 v;
    float hash(vec2 v){return fract(sin(dot(v,vec2(86.1,73.05)))*548.04);}
    void main(){
      vec3 look=normalize(cameraPosition-v);
      float far=length(cameraPosition-v);
      vec2 uv=floor(v.xz*vec2(1.7,6.)+vec2(time,time*.48));
      float gleam=hash(uv);
      float ripple=sin(v.x*.45+v.z*.7+time)+sin(v.z*1.6-time*.7);
      vec3 rgb=mix(vec3(.009,.38,.52),vec3(.08,.78,.79),clamp(look.y+ripple*.12+gleam*.12,0.,1.));
      rgb+=vec3(.55,.8,.92)*smoothstep(.965,1.,gleam)*smoothstep(-.45,1.2,ripple);
      rgb=mix(rgb,vec3(.51,.77,.97),smoothstep(65.,285.,far));
      gl_FragColor=vec4(rgb*mix(vec3(1.),vec3(.13,.21,.42),night),1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.y = 0.04
  scene.add(water)

  // A flock of tiny swifts above the valley.
  const birds = new T.Group()
  for (let i = 0; i < 14; i++) {
    const b = new Batch()
    for (const s of [-1, 1])
      b.quad([0, 0, 0], [s * 0.7, 0.3, 0], [s * 0.24, 0.26, 0.28], [0, 0.03, 0.21], 0x344264)
    const m = b.mesh(new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), false)
    m.position.set(r() * 26, r() * 6, r() * 13)
    birds.add(m)
  }
  scene.add(birds)
  const daylight = new T.Color(0xffebbe),
    moonlight = new T.Color(0xb4cfff)
  const clearFog = new T.Color(0x9bcefa),
    duskFog = new T.Color(0x4a5587)
  const fog = scene.fog
  function update(camera: T.Camera, pos: T.Vector3, t: number, dusk = 0) {
    night.value = dusk
    sun.intensity = 2.95 - 1.92 * dusk
    sun.color.lerpColors(daylight, moonlight, dusk)
    light.intensity = 1.84 - 0.78 * dusk
    fog.color.lerpColors(clearFog, duskFog, dusk)
    cloudMaterial.color.setRGB(1 - 0.9 * dusk, 1 - 0.86 * dusk, 1 - 0.73 * dusk)
    const x = Math.floor(pos.x),
      z = Math.floor(pos.z),
      y = Math.floor(pos.y)
    sun.position.set(x - 76, y + 62, z + 18)
    sun.target.position.set(x, y, z)
    skybox.position.copy(camera.position)
    cloudMesh.position.set(
      camera.position.x + Math.sin(t * 0.012) * 33,
      camera.position.y * 0.22,
      camera.position.z,
    )
    water.material.uniforms.time.value = t
    birds.position.set(
      -28 + Math.sin(t * 0.075) * 38,
      29 + Math.sin(t * 0.2) * 3,
      -99 + Math.sin(t * 0.1) * 24,
    )
    birds.children.forEach((m, i) => {
      m.rotation.z = 0.28 * Math.sin(i + t * 2)
      m.scale.y = Math.cos(t * 5 + i) * 0.7 + 0.43
    })
  }
  function detail(range: number) {
    skybox.scale.setScalar(range)
    cloudMesh.scale.setScalar(range)
  }
  return { update, sun, detail }
}
