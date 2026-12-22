// Reproduce the Idle comparison without loading the viewer or writing the asset.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {createHash} = require('node:crypto')
const {measure} = require('../tools/expression-check.cjs')
const fromTools = require('node:module').createRequire(require.resolve('../tools/expression-check.cjs'))
const T = fromTools('three')
const {GLTFLoader} = fromTools('three/examples/jsm/loaders/GLTFLoader.js')
const hz = 60, reference = 270, n = 360

async function main() {
  const bytes = fs.readFileSync('assets/slot_raid_heroine/v008/delivery/heroine.glb')
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'd28c9fa5548a114b30331fda459427050d6d80e9a62c4df76dfb8857e52f849c')
  global.self = global
  global.createImageBitmap = async () => ({width: 1, height: 1, close() {}})
  const {scene, animations} = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  const idle = animations.find(a => a.name === 'Idle')
  assert.equal(idle.duration, n / hz)
  const face = scene.getObjectByName('Face'), mouth = scene.getObjectByName('Mouth')
  const brows = scene.getObjectByName('Lashes_Brows')
  for (const mesh of [face, mouth, brows]) {
    const track = idle.tracks.find(t => t.name === mesh.name + '.morphTargetInfluences')
    assert.equal(track.times.length, n + 1)
    assert.ok(track.times.every((t, i) => Math.abs(t - i / hz) <= 1e-6))
    assert.equal(track.getInterpolation(), T.InterpolateLinear)
  }
  // Both surfaces are rigidly bound to Head. Sample post-morph, before that shared transform.
  function rest(mesh) {
    const {position, skinIndex, skinWeight} = mesh.geometry.attributes
    return Array.from({length: position.count}, (_, i) => {
      assert.equal(mesh.skeleton.bones[skinIndex.getX(i)].name, 'Head')
      assert.equal(skinWeight.getX(i), 1)
      return new T.Vector3().fromBufferAttribute(position, i)
    })
  }
  const skin = rest(face), inner = rest(mouth)
  const sides = [1, -1].map(sign => {
    const tip = inner.reduce((a, b) => sign*b.x > sign*a.x ? b : a)
    const near = skin.reduce((a, b) => b.distanceTo(tip) < a.distanceTo(tip) ? b : a)
    return {face: skin.indexOf(near), mouth: inner.indexOf(tip), gapMM: 1000*near.distanceTo(tip)}
  })
  function point(mesh, i) {
    const v = T.Mesh.prototype.getVertexPosition.call(mesh, i, new T.Vector3())
    return [v.x * 1000, v.y * 1000]
  }
  const mixer = new T.AnimationMixer(scene)
  const action = mixer.clipAction(idle)
  function play(repeat) {
    action.reset().setLoop(repeat ? T.LoopRepeat : T.LoopOnce, Infinity).play()
    action.clampWhenFinished = true
    return Array.from({length: (repeat ? 2 : 1)*n + 1}, (_, i) => {
      mixer.setTime(i / hz)
      return {
        face: sides.map(s => point(face, s.face)), mouth: sides.map(s => point(mouth, s.mouth)),
        cheeks: [4676, 2965].map(j => point(face, j)[1])
      }
    })
  }
  const single = play(false), continuous = play(true).slice(reference, reference + n + 1)
  const [l, r] = single[reference].face
  const width = Math.hypot(l[0]-r[0], l[1]-r[1])
  const tracks = sides.map((_, i) => single.map(row => row.face[i]))
  const run = loop => tracks.map(points => measure(points, hz, {reference, loop}))
  const a = run(false), b = run(true)
  console.log(process.version, process.arch, T.REVISION, {sides, width})
  // Use authored keys for extrema. Interpolation roundoff on flat spans creates false peaks.
  function weights(clip, mesh, key) {
    const track = clip.tracks.find(t => t.name === mesh.name + '.morphTargetInfluences')
    const index = mesh.morphTargetDictionary[key]
    return Array.from(track.times, (_, i) => track.values[i*track.getValueSize() + index])
  }
  for (const key of ['Smile', 'BrowUp', 'Blink.L', 'Blink.R', 'JawOpen', 'Joy.L', 'Joy.R']) {
    const v = weights(idle, key === 'BrowUp' ? brows : face, key)
    console.log(key, Math.min(...v), Math.max(...v), 'peak seconds',
      v.flatMap((x, i) => x > v[i-1] && x >= v[i+1] ? [i/hz] : []))
  }
  console.log('cheek rise mm', single[90].cheeks.map((y, i) => y - single[reference].cheeks[i]))
  const peace = animations.find(a => a.name === 'Peace')
  const keys = ['Blink.R', 'Blink.L', 'Joy.R', 'Joy.L', 'Smile']
  const times = peace.tracks.find(t => t.name === 'Face.morphTargetInfluences').times
  for (const frame of [18, 36, 102])
    console.log('Peace', times[frame], Object.fromEntries(keys.map(k => [k, weights(peace, face, k)[frame]])))
  const lid = scene.getObjectByName('LidR')
  const joy = weights(peace, lid, 'Joy.R')[36]
  assert.ok(lid.geometry.morphTargetsRelative)
  const delta = lid.geometry.morphAttributes.position[lid.morphTargetDictionary['Joy.R']]
  const shift = Array.from({length: delta.count}, (_, i) =>
    new T.Vector3().fromBufferAttribute(delta, i).length() * joy * 1000)
  console.log('Lid.R Joy.R at 1.2 s, max mm', Math.max(...shift), 'vertex', shift.indexOf(Math.max(...shift)))
  for (const i of [0, 1]) {
    const points = continuous.map(row => row.face[i])
    const expected = measure(points, hz)
    const innerMotion = measure(continuous.map(row => row.mouth[i]), hz)
    const [x, y] = points[0]
    const {start, end, mm} = expected.onset
    const d = points.slice(start, end + 1).map(([px, py]) => Math.hypot(px-x, py-y) / width)
    const peakPerFrame = Math.max(...d.slice(1).map((value, j) => value - d[j]))
    console.log(JSON.stringify({side: i ? 'R' : 'L', A: a[i], B: b[i], expected, innerMotion,
      amplitude: mm / width, peakPerFrame}))
    assert.equal(expected.onset.seconds, 3)
    assert.equal(expected.offset.seconds, 3)
    assert.deepEqual(innerMotion, {onset: null, offset: null})
    let improved = false
    for (const phase of ['onset', 'offset']) {
      const error = result => Math.abs(result[i][phase].seconds - expected[phase].seconds)
      assert.ok(error(b) <= 1/hz)
      assert.ok(Math.abs(b[i][phase].mm - expected[phase].mm) / width <= 1e-6)
      if (error(b) < error(a)) improved = true
    }
    assert.ok(improved)
  }
  function batch(loop) {
    const start = performance.now()
    for (let i = 0; i < 100; i++) run(loop)
    return (performance.now() - start) / 100
  }
  batch(false)
  batch(true)
  for (let i = 0; i < 5; i++) console.log('A/B ms', batch(false), batch(true))
}
main().catch(err => { console.error(err); process.exitCode = 1 })
