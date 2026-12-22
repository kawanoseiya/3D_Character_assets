// One landmark, equally spaced frontal XY samples in mm, head motion removed.
// The caller selects the relaxed frame shared by both sides of the face.
function measure(points, hz, {reference = 0, loop = false, toleranceMM = 0.001} = {}) {
  const n = points.length - 1
  if (n < 2 || !Number.isFinite(hz) || hz <= 0 ||
      !Number.isInteger(reference) || reference < 0 || reference >= n ||
      !Number.isFinite(toleranceMM) || toleranceMM < 0)
    throw Error('標本数・周波数・基準位置・許容差を確認してください')

  const [x, y] = points[reference]
  const distance = []
  for (const [px, py] of points) {
    if (!Number.isFinite(px) || !Number.isFinite(py)) throw Error('不正な追跡点')
    distance.push(Math.hypot(px - x, py - y))
  }
  if (loop) {
    const gap = Math.hypot(points[n][0] - points[0][0], points[n][1] - points[0][1])
    if (gap > toleranceMM) throw Error('追跡点の始端と終端が一致しません')
  }

  // Keep the last sample for a single pass. A loop already repeats sample zero at n.
  const at = i => distance[loop ? (reference + i) % n : i]
  function longest(from, sign) {
    let first = from, best = null
    for (let end = from + 1; end <= n; end++) {
      if (sign * (at(end) - at(end - 1)) <= 0) {
        first = end
      } else if (!best || end - first > best.end - best.start) {
        best = {start: first, end}
      }
    }
    if (!best) return null
    const {start, end} = best
    return {start, end, seconds: (end - start) / hz, mm: Math.abs(at(end) - at(start))}
  }
  const onset = longest(0, 1)
  return {onset, offset: onset && longest(onset.end, -1)}
}

module.exports = {measure}
