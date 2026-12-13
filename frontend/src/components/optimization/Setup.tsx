import { ArrowLeft, Gauge, Import, Layers, Pencil, Route } from 'lucide-react'
import { cn } from '../../lib/cn'
import { tr } from '../../lib/i18n'
import { fmtMax } from '../../lib/format'
import { phaseViews, type EditorSection, type MultiStageInput, type SingleStageInput } from '../../lib/optimization-input'
import { vehicleMetrics } from '../../lib/optimization-vehicle'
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

type Rocket = MultiStageInput | SingleStageInput
export function MissionLinks({
  p,
  onSection,
  source,
  onImport,
  disabled,
}: {
  p: Rocket
  onSection: (s: EditorSection) => void
  source: string
  onImport: () => void
  disabled: boolean
}) {
  const phases = phaseViews(p)
  const mass = vehicleMetrics(p).launchMass
  const variables = phases.some((phase) => !phase.fixed)
    ? tr('姿勢・時間を探索', 'Vary attitude and timing')
    : tr('姿勢を探索', 'Vary attitude')
  const links = [
    ['vehicle', Layers, tr('機体', 'Vehicle'), p.vehicle.name, tr('機体を編集', 'Edit vehicle')],
    ['sequence', Route, tr('飛行区間', 'Phases'), tr(`${phases.length} 区間`, `${phases.length} phases`), tr('区間を編集', 'Edit phases')],
    [
      'constraints',
      Gauge,
      tr('制約', 'Limits'),
      tr('最大動圧', 'Max q') + ' ' + fmtMax(p.max_dynamic_pressure_pa / 1000, 2) + ' kPa',
      tr('制約を編集', 'Edit limits'),
    ],
  ] as const
  return (
    <section className="divide-y divide-line rounded-[9px] border border-line bg-surface px-3 sm:px-4">
      {links.map(([id, Icon, label, value, action]) => (
        <div
          key={id}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 @min-[680px]:grid-cols-[7rem_minmax(0,1fr)_auto_auto]"
        >
          <h3 className="flex items-center gap-2 text-[13px] font-semibold">
            <Icon className="size-4 text-ink-2" />
            {label}
          </h3>
          <div className="min-w-0 text-xs text-ink-2 @max-[680px]:col-start-1 @max-[680px]:row-start-2 @min-[680px]:text-[13px]">
            <div className="break-words">{value}</div>
            {id === 'sequence' && <div className="mt-1 text-[11px] text-ink-3">{variables}</div>}
            {id === 'vehicle' && (
              <div className="mt-1 text-[11px] text-ink-3">
                {tr('全備質量（初期推定）', 'Launch mass (guess)')} · {fmtMax(mass, 1)} kg
              </div>
            )}
          </div>
          {id === 'vehicle' && (
            <button
              type="button"
              className={cn(
                optButton,
                'min-w-0 max-w-60 text-ink-2 @max-[680px]:col-span-2 @max-[680px]:row-start-3 @max-[680px]:max-w-full',
              )}
              title={source}
              onClick={onImport}
              disabled={disabled}
            >
              <Import className="size-4 shrink-0" />
              <span className="min-w-0 text-left">
                {tr('飛行解析から取り込む', 'Import from simulation')}
                <span className="block truncate text-[11px] font-normal text-ink-3">{source}</span>
              </span>
            </button>
          )}
          <button
            type="button"
            className={cn(
              optButton,
              'col-start-2 row-start-1 row-span-2 min-h-9 min-w-28 border-signal/50 bg-signal/10 font-semibold text-signal hover:border-signal hover:bg-signal/15 active:bg-signal/20 pointer-coarse:min-h-11 @min-[680px]:col-start-4 @min-[680px]:row-span-1',
            )}
            onClick={() => onSection(id)}
          >
            <Pencil className="size-3.5" aria-hidden />
            {action}
          </button>
        </div>
      ))}
    </section>
  )
}
