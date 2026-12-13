import type { VehicleSpec } from '../lib/specs'
import type { Config } from '../lib/config'
import { cn } from '../lib/cn'
import { tr } from '../lib/i18n'
import type { Patch } from './inspector/shared'
import { Overview } from './inspector/OverviewTab'
import { LaunchTab } from './inspector/LaunchTab'
import { VehicleTab } from './inspector/VehicleTab'
import { AeroTab } from './inspector/AeroTab'
import { FlightTab } from './inspector/FlightTab'
import { SolverTab } from './inspector/SolverTab'

export type InspectorTab = 'overview' | 'launch' | 'vehicle' | 'aero' | 'flight'

export interface InspectorNav {
  tab: InspectorTab
  stage: number
}

const TABS: { id: InspectorTab; label: string }[] = [
  {
    id: 'overview',
    get label() {
      return tr('概要', 'Overview')
    },
  },
  {
    id: 'launch',
    get label() {
      return tr('発射・計算', 'Launch & run')
    },
  },
  {
    id: 'vehicle',
    get label() {
      return tr('機体', 'Vehicle')
    },
  },
  {
    id: 'aero',
    get label() {
      return tr('空力', 'Aero')
    },
  },
  {
    id: 'flight',
    get label() {
      return tr('姿勢・風', 'Attitude & Wind')
    },
  },
]

/** Which tab (and stage) holds a validation field. */
export function navForField(field: string): InspectorNav {
  const m = field.match(/^stages\[(\d+)\]\.(aero\.)?/)
  if (m) return { tab: m[2] ? 'aero' : 'vehicle', stage: Number(m[1]) }
  if (field.startsWith('attitude.') || field.startsWith('wind.')) return { tab: 'flight', stage: 0 }
  if (field.startsWith('launch.') || field.startsWith('simulation.') || field.startsWith('atmosphere.')) return { tab: 'launch', stage: 0 }
  return { tab: 'overview', stage: 0 }
}

interface Props {
  config: Config
  patch: Patch
  presetId: string
  specs: VehicleSpec
  nav: InspectorNav
  onNav: (nav: InspectorNav) => void
  issueFields: string[]
  onOptimize?: () => void
}

export function Inspector({ config, patch, presetId, specs, nav, onNav, issueFields, onOptimize }: Props) {
  const tabsWithIssues = new Set(issueFields.map((f) => navForField(f).tab))
  return (
    <div className="flex min-h-full flex-col">
      <div role="tablist" className="sticky top-0 z-10 flex overflow-x-auto border-b border-line bg-surface px-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={nav.tab === t.id}
            onClick={(e) => {
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              onNav({ ...nav, tab: t.id })
            }}
            className={cn(
              'relative h-12 flex-1 whitespace-nowrap px-1 text-[12px] font-medium transition-colors',
              nav.tab === t.id ? 'text-ink' : 'text-ink-2 hover:text-ink',
            )}
          >
            {t.label}
            {tabsWithIssues.has(t.id) && (
              <span
                className="absolute right-1 top-2 h-1.5 w-1.5 rounded-full bg-danger"
                aria-label={tr('入力エラーあり', 'Has input errors')}
              />
            )}
            {nav.tab === t.id && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-signal" />}
          </button>
        ))}
      </div>
      <div className="flex-1 px-4 pb-10 pt-3">
        {nav.tab === 'overview' && (
          <Overview config={config} patch={patch} presetId={presetId} specs={specs} onNav={onNav} onOptimize={onOptimize} />
        )}
        {nav.tab === 'launch' && (
          <>
            <LaunchTab config={config} patch={patch} />
            <SolverTab config={config} patch={patch} />
          </>
        )}
        {nav.tab === 'vehicle' && (
          <VehicleTab config={config} patch={patch} specs={specs} stage={nav.stage} onStage={(stage) => onNav({ tab: 'vehicle', stage })} />
        )}
        {nav.tab === 'aero' && (
          <AeroTab config={config} patch={patch} stage={nav.stage} onStage={(stage) => onNav({ tab: 'aero', stage })} />
        )}
        {nav.tab === 'flight' && <FlightTab config={config} patch={patch} />}
      </div>
    </div>
  )
}
