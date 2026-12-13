import type { Track, TrackSample } from './trajectory'

export type Metric = 'alt' | 'groundSpeed' | 'downrange'

export function reading(s: Pick<TrackSample, Metric>, key: Metric) {
  return key === 'alt' ? s.alt / 1000 : s[key]
}

// Tick positions in data units, independent of the sampled extrema.
export function axisTicks(lo: number, hi: number, count: number) {
  const target = (hi - lo) / count
  if (!(target > 0 && Number.isFinite(target))) return [lo]
  const base = 10 ** Math.floor(Math.log10(target))
  const step = [1, 2, 2.5, 5, 10].map((k) => base * k).reduce((a, b) => (Math.abs(a - target) < Math.abs(b - target) ? a : b))
  const first = Math.ceil(lo / step)
  const ticks: number[] = []
  for (let i = 0; i <= count * 2; i++) {
    const v = (first + i) * step
    if (v > hi + step * 1e-8) break
    ticks.push(Number(v.toPrecision(12)))
  }
  return ticks
}

/** Preserve short-lived peaks on long flights by keeping both bucket extremes. */
export function flightPlot(track: Pick<Track, 'samples' | 't0' | 't1' | 'summary'>, key: Metric) {
  const { samples, t0, t1 } = track
  let peak = samples[0],
    low = 0
  const points: TrackSample[] = []
  const stride = Math.max(1, Math.ceil(samples.length / 640))
  for (let i = 0; i < samples.length; i += stride) {
    let min = i,
      max = i
    for (let j = i + 1; j < Math.min(i + stride, samples.length); j++) {
      if (samples[j][key] < samples[min][key]) min = j
      if (samples[j][key] > samples[max][key]) max = j
    }
    if (samples[max][key] > peak[key]) peak = samples[max]
    low = Math.min(low, reading(samples[min], key))
    points.push(samples[Math.min(min, max)])
    if (min !== max) points.push(samples[Math.max(min, max)])
  }
  if (points[0] !== samples[0]) points.unshift(samples[0])
  if (points[points.length - 1] !== samples[samples.length - 1]) points.push(samples[samples.length - 1])
  // The solver locates apogee between output samples. Include that point
  // without changing the raw samples or their CSV representation.
  if (key === 'alt' && track.summary.apogee > peak.alt) {
    peak = { ...peak, alt: track.summary.apogee, t: track.summary.apogeeTime }
    const index = points.findIndex((s) => s.t >= peak.t)
    if (index >= 0) points.splice(index, points[index].t === peak.t ? 1 : 0, peak)
  }
  const high = reading(peak, key)
  const range = Math.max(high - low, 0.001) * 1.08
  const x = (t: number) => (t - t0) / Math.max(t1 - t0, 1e-9)
  const y = (v: number) => 1 - (v - low) / range
  const path = points.map((s, i) => `${i ? 'L' : 'M'}${(1000 * x(s.t)).toFixed(2)},${(300 * y(reading(s, key))).toFixed(2)}`).join('')
  return { path, high, low, peak, x, y, yticks: axisTicks(low, low + range, 5), xticks: axisTicks(t0, t1, 5) }
}
