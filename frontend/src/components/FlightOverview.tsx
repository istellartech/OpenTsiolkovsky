import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Pause, Play, RotateCcw, Share2, SkipBack, SlidersHorizontal } from 'lucide-react'
import { PRESET_OPTIONS } from '../config/presets'
import type { RunStatus } from '../hooks/useSimulation'
import { cn } from '../lib/cn'
import { eventLabel, overviewEvents } from '../lib/events'
import { flightPlot, reading, type Metric } from '../lib/flightPlot'
import { fmt, fmtMax } from '../lib/format'
import { tr } from '../lib/i18n'
import { playback, SPEEDS, usePlayback } from '../lib/playback'
import { sampleAt, type Track } from '../lib/trajectory'
import { Segmented } from './primitives'
import { DesktopFlight, type Layout } from './DesktopFlight'
import { VehiclePicker } from './VehiclePicker'

type Props = {
  desktop: boolean
  name: string
  presetId: string
  onPreset: (id: string) => void
  onBlank: () => void
  onEdit: () => void
  onShare: () => void
  onEvents: () => void
  track: Track | null
  status: RunStatus
  error: string | null
  stale: boolean
  globe: ReactNode
}

function seek(t: number) {
  playback.pause()
  playback.seek(t)
}

export function FlightOverview(props: Props) {
  const preset = PRESET_OPTIONS.find((p) => p.id === props.presetId)
  const { track, status } = props
  const [layout, setLayout] = useState<Layout>('split')
  const [map, setMap] = useState(false)
  const [metric, setMetric] = useState<Metric>('alt')
  const stage = useRef<HTMLDivElement>(null)
  const problem = status === 'error' || status === 'invalid'
  return (
    <main className="flex-1 min-h-0 overflow-y-auto scroll-quiet">
      <div className="flight-page mx-auto flex flex-col">
        <h1 className="sr-only">
          {props.name} · {tr('飛行シミュレーション', 'Flight simulation')}
        </h1>
        <div className="relative flex items-center justify-between gap-3 max-sm:pb-6">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <div className="min-w-0">
                <VehiclePicker prominent name={props.name} presetId={props.presetId} onPreset={props.onPreset} onBlank={props.onBlank} />
              </div>
              {preset && (
                <span className="hidden lg:block max-w-[34vw] truncate rounded-md bg-line/60 px-2.5 py-1 text-[12px] font-medium text-ink-2">
                  {preset.kind}
                </span>
              )}
            </div>
            <div className="max-sm:absolute max-sm:inset-x-0 max-sm:bottom-0 flex items-center gap-1.5 text-ink-2 mt-1 text-[12px] sm:text-[13px]">
              {preset && (
                <>
                  <span className="truncate">{preset.site}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}

              <span className="whitespace-nowrap">
                {track ? tr(`解析区間 ${fmt(track.t0)}–${fmt(track.t1)} s`, `Interval ${fmt(track.t0)}–${fmt(track.t1)} s`) : '—'}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {props.desktop && (
              <Segmented
                value={layout}
                onChange={setLayout}
                className="mr-3 [&_button]:h-9 [&_button]:px-4"
                options={[
                  { value: 'split', label: tr('並列表示', 'Split view') },
                  { value: 'map', label: tr('3D地図', '3D map') },
                  { value: 'plot', label: tr('時系列', 'Plot') },
                ]}
              />
            )}
            <button className="flight-action" onClick={props.onShare} aria-label={tr('共有リンクをコピー', 'Copy share link')}>
              <Share2 size={16} />
              <span className="max-sm:hidden">{tr('共有', 'Share')}</span>
            </button>
            <button className="flight-action flight-edit" onClick={props.onEdit}>
              <SlidersHorizontal size={16} />
              {tr('機体設定', 'Edit vehicle')}
            </button>
          </div>
        </div>
        {(problem || props.stale || track?.truncatedAt !== undefined) && (
          <p role="status" className="rounded-lg bg-surface text-danger px-4 py-2">
            {problem
              ? props.error || tr('機体設定で入力エラーを確認してください。', 'Check the errors in vehicle settings.')
              : track?.truncatedAt !== undefined
                ? tr('計算が発散したため途中まで表示しています。', 'The simulation diverged. Only valid samples are shown.')
                : tr('再計算中…', 'Updating…')}
            {props.stale && tr(' 前の結果を表示中です。', ' Showing previous results.')}
          </p>
        )}
        {track && props.desktop ? (
          <DesktopFlight
            track={track}
            layout={layout}
            globe={props.globe}
            onEvents={props.onEvents}
            player={<Player track={track} markers />}
            plot={<Profile track={track} metric={metric} />}
            selector={
              <Segmented
                value={metric}
                onChange={setMetric}
                options={(['alt', 'groundSpeed', 'downrange'] as const).map((value) => ({ value, label: labels(value).name }))}
              />
            }
          />
        ) : track ? (
          <div className="flight-grid">
            <section className="flex min-w-0 flex-col gap-4">
              <div ref={stage} className="flight-stage flex flex-col rounded-lg overflow-hidden bg-surface border border-line">
                <div className="relative min-h-0 flex-1">
                  {map ? props.globe : <Profile track={track} metric={metric} />}
                  <div
                    className={cn(
                      'absolute flex p-0.5 rounded-md bg-surface-2 border border-line text-ink-2 text-xs font-medium',
                      map ? 'bottom-8 left-3' : 'right-3 top-3 sm:right-5 sm:top-5',
                    )}
                  >
                    {([false, true] as const).map((v) => (
                      <button
                        key={String(v)}
                        aria-pressed={v === map}
                        onClick={() => setMap(v)}
                        className={cn(
                          'flex items-center gap-1.5 px-3 h-8 rounded',
                          v === map ? 'bg-surface shadow-sm text-ink' : 'hover:text-ink',
                        )}
                      >
                        {v ? tr('3D地図', '3D map') : tr('時系列', 'Plot')}
                      </button>
                    ))}
                  </div>
                </div>
                <Player track={track} />
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                {(['alt', 'groundSpeed', 'downrange'] as const).map((key) => (
                  <MetricCard
                    key={key}
                    metric={key}
                    track={track}
                    active={!map && key === metric}
                    onClick={() => {
                      setMetric(key)
                      setMap(false)
                    }}
                  />
                ))}
              </div>
            </section>
            <Timeline
              key={props.presetId}
              track={track}
              onEvents={props.onEvents}
              onSeek={(t) => {
                seek(t)
                const el = stage.current
                if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'nearest' })
              }}
            />
          </div>
        ) : (
          !problem && (
            <div className="m-auto py-20 text-ink-2" role="status">
              {tr('飛行を計算中…', 'Calculating flight…')}
            </div>
          )
        )}
      </div>
    </main>
  )
}

function labels(metric: Metric) {
  switch (metric) {
    case 'alt':
      return { name: tr('高度', 'Altitude'), summary: tr('最高高度', 'Peak altitude'), unit: 'km' }
    case 'groundSpeed':
      return { name: tr('対地速度', 'Ground speed'), summary: tr('最高対地速度', 'Max ground speed'), unit: 'm/s' }
    case 'downrange':
      return { name: tr('ダウンレンジ', 'Downrange'), summary: tr('最終到達距離', 'Final range'), unit: 'km' }
  }
}

function MetricCard({ track, metric, active, onClick }: { track: Track; metric: Metric; active: boolean; onClick: () => void }) {
  const { name, summary, unit } = labels(metric)
  const plot = useMemo(() => flightPlot(track, metric), [track, metric])
  const value = metric === 'downrange' ? track.summary.range : plot.high
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={tr(`${name}のグラフを表示`, `Show ${name} chart`)}
      className="metric-card"
    >
      <span className="block text-ink-2 text-[13px] font-medium">
        {summary}
        <span className="sm:hidden"> [{unit}]</span>
      </span>
      <span className="mt-2 flex items-baseline gap-1.5 leading-tight">
        <strong className="num text-[23px] font-medium tracking-tight">{fmt(value, metric === 'groundSpeed' ? 0 : 1)}</strong>
        <span className="hidden sm:inline text-[13px] text-ink-2">{unit}</span>
      </span>
      <svg viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden="true">
        <path d={plot.path} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
    </button>
  )
}

function Profile({ track, metric }: { track: Track; metric: Metric }) {
  const plot = useMemo(() => flightPlot(track, metric), [track, metric])
  const t = usePlayback((s) => s.t)
  const { name, unit } = labels(metric)
  const exact = track.events.find((e) => e.t === t)?.at
  const v = t === plot.peak.t ? plot.high : reading(exact ?? sampleAt(track, t), metric)
  const [hover, setHover] = useState<number | null>(null)
  const probe = hover === null ? null : reading(sampleAt(track, hover), metric)
  const digits = metric === 'groundSpeed' ? 0 : 1
  const x = plot.x(t) * 100,
    y = plot.y(v) * 100
  const mark = plot.x(plot.peak.t) * 100
  const pointerTime = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return track.t0 + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (track.t1 - track.t0)
  }
  return (
    <div className="absolute inset-0 text-ink select-none" role="group" aria-label={tr(`時間と${name}のグラフ`, `${name} over time`)}>
      <div className="profile-readout absolute left-4 top-3 sm:left-6 sm:top-5 flex flex-wrap items-baseline gap-x-4 max-sm:flex-col">
        <h2 className="text-sm font-medium">
          {name} <span className="text-ink-2">[{unit}]</span>
        </h2>
        <span className="num text-[21px] sm:text-[27px] font-medium leading-tight text-signal">
          {fmt(Math.abs(v) < 0.005 ? 0 : v, digits + 1)}
        </span>
      </div>
      <div
        className="flight-plot absolute cursor-crosshair touch-pan-y"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setHover(null)
          seek(pointerTime(e))
        }}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(pointerTime(e))
          else if (e.pointerType === 'mouse' && !(e.target as Element).closest('button')) setHover(pointerTime(e))
          else setHover(null)
        }}
      >
        {plot.yticks.map((value) => (
          <div key={value} className="absolute w-full border-t border-line" style={{ top: plot.y(value) * 100 + '%' }}>
            <span className="absolute -translate-y-1/2 right-[calc(100%+10px)] num text-ink-2">{fmtMax(value, 5)}</span>
          </div>
        ))}
        {plot.xticks.map((value) => (
          <div key={value} className="absolute h-full border-l border-line" style={{ left: plot.x(value) * 100 + '%' }}>
            <span className="absolute top-full mt-2 -translate-x-1/2 num text-ink-2 whitespace-nowrap">{fmtMax(value, 5)}</span>
          </div>
        ))}
        <span className="absolute top-full mt-8 w-full text-center text-xs text-ink-2">
          {tr('打ち上げからの時間', 'Time since launch')} [s]
        </span>
        <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
          <path
            d={plot.path}
            fill="none"
            stroke="var(--signal)"
            strokeWidth="2.3"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="absolute inset-y-0 border-l border-dashed" style={{ left: x + '%', borderColor: 'var(--ink-2)' }} />
        {hover !== null && probe !== null && (
          <div
            className="pointer-events-none absolute inset-y-0 border-l border-line-strong z-10"
            style={{ left: plot.x(hover) * 100 + '%' }}
          >
            <span
              className="absolute size-2 rounded-full bg-ink -translate-x-1/2 -translate-y-1/2"
              style={{ top: plot.y(probe) * 100 + '%' }}
            />
            <span
              className={cn(
                'absolute num whitespace-nowrap rounded bg-ink text-surface px-2.5 py-1.5 text-xs',
                plot.x(hover) > 0.5 ? 'right-2' : 'left-2',
                plot.y(probe) > 0.5 ? 'top-1' : 'bottom-1',
              )}
            >
              {fmt(hover, 2)} s · {fmt(probe, digits + 1)} {unit}
            </span>
          </div>
        )}
        {plot.high > plot.low && mark > 17 && mark < 82 && (
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => seek(plot.peak.t)}
            className="absolute -translate-x-1/2 -translate-y-full pb-3 whitespace-nowrap text-xs text-ink-2 hover:text-signal"
            style={{ left: mark + '%', top: plot.y(plot.high) * 100 + '%' }}
          >
            <span className="num bg-surface px-1">
              {fmt(plot.peak.t)} s · {fmt(plot.high, digits + 1)} {unit}
            </span>
            <span className="absolute left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 size-2 rounded-full bg-signal" />
          </button>
        )}
        <div
          className="absolute size-2.5 bg-surface rounded-full border-2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: x + '%', top: y + '%', borderColor: 'var(--signal)' }}
        />
      </div>
    </div>
  )
}

function Player({ track, markers = false }: { track: Track; markers?: boolean }) {
  const { t, playing, speed } = usePlayback((s) => s)
  const Icon = playing ? Pause : t >= track.t1 ? RotateCcw : Play
  return (
    <div className="flight-player">
      <button
        aria-label={playing ? tr('一時停止', 'Pause') : t >= track.t1 ? tr('もう一度', 'Replay') : tr('再生', 'Play')}
        onClick={() => playback.toggle()}
        className="size-10 sm:w-[106px] flex gap-2 items-center justify-center rounded-md bg-signal text-signal-ink hover:brightness-110 shrink-0"
      >
        <Icon size={18} fill={Icon === RotateCcw ? 'none' : 'currentColor'} />
        <span className="hidden sm:inline font-semibold">
          {playing ? tr('一時停止', 'Pause') : t >= track.t1 ? tr('もう一度', 'Replay') : tr('再生', 'Play')}
        </span>
      </button>
      <button
        className="p-1 hover:text-ink text-ink-2 max-sm:hidden"
        aria-label={tr('最初に戻る', 'Restart')}
        onClick={() => seek(track.t0)}
      >
        <SkipBack size={18} />
      </button>
      <span className="num text-[13px] whitespace-nowrap sm:min-w-[6rem]">T+{fmt(t)} s</span>
      <div className="flex flex-1 min-w-0 relative">
        {markers && (
          <div className="absolute inset-x-[7px] top-0 pointer-events-none" aria-hidden="true">
            {track.events.map((event, i) => (
              <span
                key={i}
                className="absolute w-px h-2 bg-ink-3"
                style={{ left: ((event.t - track.t0) / (track.t1 - track.t0)) * 100 + '%' }}
              />
            ))}
          </div>
        )}
        <input
          className="min-w-0 flex-1"
          type="range"
          min={track.t0}
          max={track.t1}
          step="any"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              seek(t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1))
            }
          }}
          value={t}
          aria-label={tr('再生位置（秒）', 'Playback time (seconds)')}
          onChange={(e) => seek(e.target.valueAsNumber)}
          style={{ '--progress': ((t - track.t0) / (track.t1 - track.t0)) * 100 + '%' } as React.CSSProperties}
        />
      </div>
      <select
        value={speed}
        onChange={(e) => playback.setSpeed(Number(e.target.value))}
        aria-label={tr('再生速度', 'Playback speed')}
        className="h-9 rounded-md bg-surface border border-line px-2 text-[13px] cursor-pointer"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
    </div>
  )
}

function Timeline({ track, onEvents, onSeek }: { track: Track; onEvents: () => void; onSeek: (t: number) => void }) {
  const events = useMemo(() => overviewEvents(track), [track])
  const index = usePlayback((s) => events.reduce((last, e, i) => (e.t <= s.t ? i : last), -1))
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = list.current
    const item = root?.children[index]
    if (!root || !item || root.clientHeight >= root.scrollHeight) return
    const bounds = root.getBoundingClientRect()
    const current = item.getBoundingClientRect()
    if (current.bottom > bounds.bottom) root.scrollTop += current.bottom - bounds.bottom
    else if (current.top < bounds.top) root.scrollTop += current.top - bounds.top
  }, [index, track])
  return (
    <aside className="flight-events rounded-lg border border-line bg-surface flex flex-col min-w-0">
      <div className="flex items-center gap-2 px-5 pt-5 pb-4">
        <h2 className="font-semibold text-[15px]">{tr('飛行イベント', 'Flight events')}</h2>
        <span className="ml-auto text-[11px] text-ink-2">{tr('高度 / 対地速度', 'Altitude / Ground speed')}</span>
      </div>
      <div ref={list} className="scroll-quiet overflow-y-auto min-h-0 px-3 flex-1">
        {events.map((e, i) => {
          const state = e.at ?? sampleAt(track, e.t)
          return (
            <button className="flight-event group" key={i} onClick={() => onSeek(e.t)} aria-current={index === i ? 'step' : undefined}>
              <span className="event-dot" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <strong className="text-[13px] font-medium">{eventLabel(e, track.presentation)}</strong>
                  <span className="num shrink-0 text-xs text-ink-2">{fmt(e.t)} s</span>
                </span>
                <span className="mt-1 grid grid-cols-[6rem_1fr] num text-xs text-ink-2">
                  <span title={tr('高度', 'Altitude')}>{fmt(Math.abs(state.alt) < 5 ? 0 : state.alt / 1000, 2)} km</span>
                  <span title={tr('対地速度', 'Ground speed')}>{fmt(state.groundSpeed, 1)} m/s</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <button
        onClick={onEvents}
        className="flex justify-center items-center gap-2 border-t border-line mx-4 mt-3 py-4 text-[13px] font-medium text-ink-2 hover:text-signal"
      >
        {tr('すべてのイベントと分離物', 'All events and released bodies')}
        <ArrowRight size={15} />
      </button>
    </aside>
  )
}
