import * as T from 'three'

// A single local ceremony. All rays share one cylinder and one clock.
export function ascensionLight(scene: T.Scene) {
  const age = { value: 4 }
  const light = new T.Mesh(
    new T.CylinderGeometry(1.65, 1.3, 14, 48, 1, true),
    new T.ShaderMaterial({
      uniforms: { age },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float age;
    void main(){
      float u=v.x*6.283185;
      float rays=pow(.5+.5*cos(u*17.+age*3.),10.);
      float glow=pow(.5+.5*cos(u*5.-age*2.),2.);
      float pulse=pow(max(0.,cos(17.*v.y-age*7.)),24.);
      vec3 c=mix(vec3(1.,.48,.05),vec3(1.,.94,.68),rays+pulse*.35);
      float f=smoothstep(0.,.28,age)*(1.-smoothstep(1.5,3.1,age));
      gl_FragColor=vec4(c,f*(.16+.21*glow+.72*rays+.34*pulse)*(1.-v.y));
    }`,
    }),
  )
  light.visible = false
  scene.add(light)
  return {
    start() {
      age.value = 0
    },
    update(dt: number, p: T.Vector3Like, reduced: boolean) {
      age.value += dt
      light.visible = age.value < 3.1
      if (!light.visible) return
      light.position.set(p.x, p.y + 7, p.z)
      light.scale.setScalar(1)
      light.scale.x = light.scale.z = reduced ? 1 : Math.min(1, age.value * 3.4) + 0.15 * age.value
      if (reduced) age.value += dt
    },
  }
}
