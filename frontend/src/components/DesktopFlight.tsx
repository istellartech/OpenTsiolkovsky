import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { eventLabel, overviewEvents } from '../lib/events'
import { fmt } from '../lib/format'
import { tr, useLang } from '../lib/i18n'
import { playback, usePlayback } from '../lib/playback'
import { sampleAt, type Track } from '../lib/trajectory'

export type Layout = 'split' | 'map' | 'plot'

const clamp = (ratio: number) => Math.max(0.35, Math.min(0.6, ratio))

export function DesktopFlight({
  track,
  layout,
  globe,
  plot,
  selector,
  player,
  onEvents,
}: {
  track: Track
  layout: Layout
  globe: ReactNode
  plot: ReactNode
  selector: ReactNode
  player: ReactNode
  onEvents: () => void
}) {
  const [ratio, setRatio] = useState(0.55)
  const panes = useRef<HTMLDivElement>(null)
  const s = track.summary
  const stats = [
    [tr('最高高度', 'Peak altitude'), fmt(s.apogee / 1000, 2), 'km'],
    [tr('上昇時最高慣性速度', 'Peak ascent speed (inertial)'), fmt(s.maxSpeed, 1), 'm/s'],
    [tr('上昇時最大動圧', 'Ascent Max-Q'), fmt(s.maxQ / 1000, 2), 'kPa'],
    [tr('最終到達距離', 'Final downrange'), fmt(s.range, 2), 'km'],
    [tr('飛行時間', 'Flight duration'), fmt(s.duration, 1), 's'],
  ]
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <section className="flex flex-1 flex-col rounded-lg border border-line bg-surface">
        <div ref={panes} className="flex min-h-[320px] flex-1">
          {layout !== 'plot' && (
            <div className="relative min-w-0 overflow-hidden rounded-tl-lg" style={{ flex: layout === 'split' ? ratio : 1 }}>
              <div className="absolute inset-0">{globe}</div>
            </div>
          )}
          {layout === 'split' && (
            <div
              role="separator"
              aria-orientation="vertical"
              tabIndex={0}
              aria-label={tr('地図と時系列の境界（左右キーで調整）', 'Map and plot divider (use arrow keys)')}
              aria-valuemin={35}
              aria-valuemax={60}
              aria-valuenow={Math.round(ratio * 100)}
              title={tr('ドラッグで幅を変更、ダブルクリックで初期幅に戻す', 'Drag to resize, double-click to reset')}
              className="group flex w-3 shrink-0 touch-none cursor-col-resize items-center justify-center border-x border-line bg-surface-2 hover:bg-line"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!panes.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                const { left, width } = panes.current.getBoundingClientRect()
                setRatio(clamp((e.clientX - left - 6) / (width - 12)))
              }}
              onDoubleClick={() => setRatio(0.55)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.stopPropagation()
                  e.preventDefault()
                  setRatio(clamp(ratio + (e.key === 'ArrowLeft' ? -0.05 : 0.05)))
                }
              }}
            >
              <span className="h-10 w-[3px] rounded bg-line-strong group-hover:bg-ink-3" />
            </div>
          )}
          {layout !== 'map' && (
            <div className="desktop-profile relative min-w-0" style={{ flex: layout === 'split' ? 1 - ratio : 1 }}>
              {plot}
              <div className="absolute right-4 top-5">{selector}</div>
            </div>
          )}
        </div>
        {player}
        <EventStrip track={track} onEvents={onEvents} />
      </section>
      <dl className="grid grid-cols-5 divide-x divide-line rounded-lg border border-line bg-surface py-4">
        {stats.map(([label, value, unit]) => (
          <div key={label} className="px-4 xl:px-6">
            <dt className="text-xs text-ink-2">{label}</dt>
            <dd className="num mt-1 text-[20px] font-medium xl:text-[23px]">
              {value} <span className="text-[13px] font-normal text-ink-2">{unit}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function EventStrip({ track, onEvents }: { track: Track; onEvents: () => void }) {
  const list = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [anchor, setAnchor] = useState(0)
  const inspect = (index: number, button: HTMLButtonElement) => {
    const box = button.getBoundingClientRect()
    setAnchor(box.left + box.width / 2 - list.current!.parentElement!.getBoundingClientRect().left)
    setHover(index)
  }
  const events = useMemo(() => overviewEvents(track), [track])
  const lang = useLang()
  const current = usePlayback((s) => events.reduce((last, e, i) => (e.t <= s.t ? i : last), -1))
  useEffect(() => {
    const el = list.current!
    const observer = new ResizeObserver(() => setOverflow(el.scrollWidth > el.clientWidth + 1))
    observer.observe(el)
    return () => observer.disconnect()
  }, [track, lang])
  useEffect(() => {
    const el = list.current!
    const item = el.children[current]
    if (!item || el.matches(':hover')) return
    const { left, right } = el.getBoundingClientRect()
    const box = item.getBoundingClientRect()
    if (box.left < left) el.scrollLeft += box.left - left
    else if (box.right > right) el.scrollLeft += box.right - right
  }, [current, track])
  const event = hover === null ? null : events[hover]
  const state = event && (event.at ?? sampleAt(track, event.t))
  const scroll = (direction: number) => list.current?.scrollBy({ left: direction * list.current.clientWidth * 0.75 })
  return (
    <div
      className="relative flex items-center border-t border-line bg-surface-2 rounded-b-lg px-3"
      role="group"
      aria-label={tr('飛行イベント', 'Flight events')}
    >
      {overflow && (
        <button className="p-1" onClick={() => scroll(-1)} aria-label={tr('前のイベントを表示', 'Show earlier events')}>
          <ChevronLeft size={16} />
        </button>
      )}
      <div ref={list} className="event-strip" onScroll={() => setHover(null)}>
        {events.map((e, i) => (
          <button
            key={i}
            className="event-step"
            aria-describedby={hover === i ? 'flight-event-info' : undefined}
            aria-current={i === current ? 'step' : undefined}
            onClick={() => {
              playback.pause()
              playback.seek(e.t)
            }}
            onMouseEnter={(e) => inspect(i, e.currentTarget)}
            onMouseLeave={() => setHover(null)}
            onFocus={(e) => inspect(i, e.currentTarget)}
            onBlur={() => setHover(null)}
          >
            <span>{eventLabel(e, track.presentation)}</span>
            <span className="num">{fmt(e.t)} s</span>
          </button>
        ))}
      </div>
      {overflow && (
        <button className="p-1" onClick={() => scroll(1)} aria-label={tr('次のイベントを表示', 'Show later events')}>
          <ChevronRight size={16} />
        </button>
      )}
      <button
        onClick={onEvents}
        className="ml-2 flex shrink-0 items-center gap-2 border-l border-line pl-4 pr-2 py-2 text-xs font-medium text-ink-2 hover:text-signal"
      >
        {tr('イベント詳細', 'Event details')}
        <ArrowRight size={15} />
      </button>
      {event && state && (
        <div
          role="tooltip"
          id="flight-event-info"
          style={{ left: `clamp(156px, ${anchor}px, 100% - 156px)` }}
          className="absolute bottom-full mb-1 w-[296px] -translate-x-1/2 flex flex-wrap justify-between gap-2 bg-ink text-surface rounded-md px-4 py-2 shadow-lg text-xs pointer-events-none"
        >
          <strong className="max-w-[158px] break-words">{eventLabel(event, track.presentation)}</strong>
          <span className="num">T+{fmt(event.t, 2)} s</span>
          <span>
            {tr('高度', 'Altitude')} {fmt(Math.abs(state.alt) < 5 ? 0 : state.alt / 1000, 2)} km
          </span>
          <span>
            {tr('対地速度', 'Ground speed')} {fmt(state.groundSpeed, 1)} m/s
          </span>
        </div>
      )}
    </div>
  )
}
