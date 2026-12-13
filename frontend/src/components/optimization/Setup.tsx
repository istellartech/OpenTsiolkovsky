import { ArrowLeft, ArrowRight, Gauge, Import, Route, SlidersHorizontal } from 'lucide-react'
import { cn } from '../../lib/cn'
import { tr } from '../../lib/i18n'
import { fmtMax } from '../../lib/format'
import { phaseViews, type EditorSection, type MultiStageInput, type SingleStageInput } from '../../lib/optimization-input'
import { optButton } from './styles'

export function SetupNav({ section, onSection }: { section: EditorSection; onSection: (s: EditorSection) => void }) {
  const pages = [
    ['vehicle', tr('機体', 'Vehicle')],
    ['sequence', tr('飛行区間', 'Phases')],
    ['constraints', tr('制約', 'Limits')],
  ] as const
  return (
    <nav
      aria-label={tr('設定項目', 'Settings sections')}
      className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-bg py-2"
    >
      <button
        type="button"
        onClick={() => onSection('mission')}
        className="flex min-h-9 items-center gap-1 text-xs font-medium text-signal hover:underline"
      >
        <ArrowLeft className="size-4" />
        {tr('目標に戻る', 'Back to target')}
      </button>
      {section === 'numerics' || section === 'json' ? (
        <h2 className="text-sm font-semibold">
          {section === 'numerics' ? tr('その他の設定', 'More settings') : tr('JSON編集', 'JSON editor')}
        </h2>
      ) : (
        <div className="flex gap-1">
          {pages.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? 'page' : undefined}
              onClick={() => onSection(id)}
              className={cn(
                'min-h-9 rounded-md px-2 text-xs font-medium hover:bg-signal/5',
                section === id ? 'bg-signal/10 text-signal' : 'text-ink-2',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </nav>
  )
}

export function MissionOverview({
  p,
  source,
  onImport,
  onMore,
  disabled,
}: {
  p: MultiStageInput | SingleStageInput
  source: string
  onImport: () => void
  onMore: () => void
  disabled: boolean
}) {
  const orbital = p.kind === 'multi_stage'
  const variableTime = phaseViews(p).some((phase) => !phase.fixed)
  const height = orbital ? p.orbit.altitude_m : p.target_apogee_altitude_m
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold tracking-tight @min-[600px]:text-xl">
          {tr('目標から飛行条件を探す', 'Find flight conditions for a target')}
        </h2>
        <div className="flex min-w-0 max-w-full items-center gap-2 @max-[620px]:w-full">
          <button type="button" disabled={disabled} onClick={onImport} className={cn(optButton, 'min-w-0 text-signal')}>
            <Import className="size-4 shrink-0" />
            <span className="truncate">
              {tr('飛行解析から取り込む', 'Import from simulation')}
              <span className="@max-[500px]:hidden"> · {source}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onMore}
            className={cn(optButton, 'ml-auto shrink-0 text-ink-2 max-sm:px-2')}
            aria-label={tr('その他の設定', 'More settings')}
          >
            <SlidersHorizontal className="size-4" />
            <span className="@max-[310px]:sr-only">{tr('その他の設定', 'More settings')}</span>
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] [overflow-wrap:anywhere] items-center gap-1 rounded-xl border border-signal/20 bg-signal/5 px-2 py-3 text-center @min-[600px]:gap-4 @min-[600px]:py-5 [&_p]:text-[11px] [&_p]:text-ink-2 [&_strong]:block [&_strong]:mt-1 [&_strong]:text-xs [&_strong]:font-semibold @min-[600px]:[&_strong]:text-base">
        <div>
          <p>{orbital ? tr('目標円軌道', 'Circular orbit') : tr('目標頂点高度', 'Apogee')}</p>
          <strong className="num text-balance">
            {fmtMax(height / 1000, 2)} km
            {orbital && (
              <span className="@max-[430px]:block">
                <span className="@max-[430px]:hidden"> · </span>
                {fmtMax(p.orbit.inclination_deg, 2)}°
              </span>
            )}
          </strong>
        </div>
        <ArrowRight className="size-4 text-signal" aria-hidden />
        <div>
          <p>{tr('探索', 'Vary')}</p>
          <strong>{variableTime ? tr('姿勢・時間', 'Attitude & timing') : tr('姿勢', 'Attitude')}</strong>
        </div>
        <ArrowRight className="size-4 text-signal" aria-hidden />
        <div>
          <p>{tr('最大化', 'Maximize')}</p>
          <strong className="text-signal">{orbital ? tr('衛星質量', 'Satellite mass') : tr('追加搭載量', 'Extra payload')}</strong>
        </div>
      </div>
    </div>
  )
}

export function MissionLinks({ p, onSection }: { p: MultiStageInput | SingleStageInput; onSection: (s: EditorSection) => void }) {
  const phases = phaseViews(p)
  const links = [
    ['sequence', Route, tr('飛行区間', 'Phases'), tr(`${phases.length} 区間`, `${phases.length} phases`)],
    ['constraints', Gauge, tr('制約', 'Limits'), tr('最大動圧', 'Max q') + ' ' + fmtMax(p.max_dynamic_pressure_pa / 1000, 2) + ' kPa'],
  ] as const
  return (
    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {links.map(([section, Icon, label, value]) => (
        <button
          key={section}
          type="button"
          className="flex min-h-12 w-full items-center gap-2 px-4 text-xs hover:bg-signal/5"
          onClick={() => onSection(section)}
        >
          <Icon className="size-4 text-ink-2" />
          <span className="font-medium">{label}</span>
          <span className="ml-auto text-ink-2">{value}</span>
          <ArrowRight className="size-4 text-signal" />
        </button>
      ))}
    </div>
  )
}
