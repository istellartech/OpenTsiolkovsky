import { refineFlightMesh } from '../../lib/optimization'
import { optButton } from './styles'
import { useContext, type ReactNode } from 'react'
import { tr } from '../../lib/i18n'
import type { Bounds, EditorSection, MultiStageInput, OptimizationInput, SingleStageInput } from '../../lib/optimization-input'
import { isRocketInput, phaseViews } from '../../lib/optimization-input'
import { editStage, phaseLabel, vehicleMetrics, type StageField } from '../../lib/optimization-vehicle'
import { fmt } from '../../lib/format'
import { cn } from '../../lib/cn'
import { OptGroup, OptNumber, OptText } from './controls'
import { OptimizationEditorContext } from './editor-context'
import { SequenceTimeline } from './SequenceTimeline'
import { ConstraintFields } from './ConstraintFields'

const grid = 'grid gap-x-3 gap-y-2 @min-[380px]:grid-cols-2'
const grid3 = 'grid gap-x-3 gap-y-2 @min-[500px]:grid-cols-3'
const grid4 = 'grid gap-x-3 gap-y-2 @min-[380px]:grid-cols-2 @min-[700px]:grid-cols-4'
type Rocket = MultiStageInput | SingleStageInput

/** Target and flight inputs are separate from optional solver settings. */
export function OptimizationEditor({
  input,
  onJson,
  section = 'mission',
}: {
  input: OptimizationInput
  onJson: () => void
  section?: EditorSection
}) {
  const p = input.problem
  if (!isRocketInput(p)) return <BenchmarkFields input={input} onJson={onJson} />
  return (
    <div className="space-y-3">
      {section === 'mission' && <MissionFields p={p} />}
      {section === 'vehicle' ? <VehicleFields p={p} /> : null}
      {section === 'sequence' ? <SequenceFields p={p} /> : null}
      {section === 'constraints' ? <ConstraintFields p={p} /> : null}
      {section === 'numerics' ? <AdvancedFields input={input} p={p} onJson={onJson} /> : null}
    </div>
  )
}

/** Lower/upper bounds; the initial guess is clamped into them automatically. */
function RangeField({
  path,
  label,
  value,
  unit,
  hint,
  className,
}: {
  path: string
  label: string
  value: Bounds
  unit: string
  hint?: string
  className?: string
}) {
  const ctx = useContext(OptimizationEditorContext)
  const set = (key: 'lower' | 'upper', v: number) => {
    const next = { ...value, [key]: v }
    next.initial = Math.min(Math.max(value.initial, Math.min(next.lower, next.upper)), Math.max(next.lower, next.upper))
    ctx.edit(path, next)
  }
  return (
    <div data-opt-field={path} className={cn('min-w-0', className)}>
      <p className="mb-1 text-[11px] font-medium text-ink-2">{label}</p>
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 [&_label]:sr-only">
        <OptNumber path={`${path}.lower`} label={tr('下限', 'Min')} value={value.lower} unit={unit} onValue={(v) => set('lower', v)} />
        <span className="pt-1.5 text-ink-3">〜</span>
        <OptNumber path={`${path}.upper`} label={tr('上限', 'Max')} value={value.upper} unit={unit} onValue={(v) => set('upper', v)} />
      </div>
      {hint ? <p className="mt-0.5 text-[10px] leading-snug text-ink-3">{hint}</p> : null}
    </div>
  )
}

function MissionFields({ p }: { p: Rocket }) {
  return (
    <OptGroup
      className="border-signal/25 [&_label]:text-xs [&_input]:min-h-10 [&_input]:text-[16px] [&_input]:font-medium [&_input]:pr-9"
      title={
        <span className="block text-balance text-base">
          {p.kind === 'multi_stage'
            ? tr('円軌道に投入する衛星質量を最大化', 'Maximize satellite mass at the target orbit')
            : tr('目標高度での追加搭載量を最大化', 'Maximize extra payload at the target apogee')}
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-3 @min-[680px]:grid-cols-4">
        {p.kind === 'multi_stage' ? (
          <>
            <OptNumber
              path="problem.orbit.altitude_m"
              label={tr('円軌道の高度', 'Circular-orbit altitude')}
              value={p.orbit.altitude_m}
              scale={1000}
              unit="km"
            />
            <OptNumber
              path="problem.orbit.inclination_deg"
              label={tr('軌道傾斜角', 'Inclination')}
              value={p.orbit.inclination_deg}
              unit="°"
            />
          </>
        ) : (
          <>
            <OptNumber
              path="problem.target_apogee_altitude_m"
              label={tr('目標の頂点高度', 'Target apogee')}
              value={p.target_apogee_altitude_m}
              scale={1000}
              unit="km"
            />
            <OptNumber
              path="problem.azimuth_deg"
              label={tr('発射方位角（固定）', 'Launch azimuth (fixed)')}
              value={p.azimuth_deg}
              unit="°"
            />
          </>
        )}
        {p.kind === 'multi_stage' ? (
          <RangeField
            path="problem.net_payload_kg"
            className="col-span-2 [&>p:first-child]:text-xs"
            label={tr('衛星質量を探す範囲', 'Satellite mass search range')}
            value={p.net_payload_kg}
            unit="kg"
            hint={tr('衛星分離機構（PAF）を除く。', 'Excludes the payload adapter.')}
          />
        ) : (
          <RangeField
            path="problem.additional_payload_kg"
            className="col-span-2 [&>p:first-child]:text-xs"
            label={tr('追加ペイロードを探す範囲', 'Additional payload search range')}
            value={p.additional_payload_kg}
            unit="kg"
          />
        )}
      </div>
    </OptGroup>
  )
}

function VehicleFields({ p }: { p: Rocket }) {
  const ctx = useContext(OptimizationEditorContext)
  const metrics = vehicleMetrics(p)
  const multi = p.kind === 'multi_stage'
  const stageEdit = (i: number, field: StageField) => (v: number) => ctx.replace((input) => editStage(input, i, field, v))
  const rows: {
    label: string
    unit: string
    scale?: number
    path: (i: number) => string
    value: (i: number) => number
    field?: StageField
    integer?: boolean
  }[] = multi
    ? [
        {
          label: tr('乾燥質量', 'Dry mass'),
          unit: 'kg',
          path: (i) => `problem.stages.${i}.dry_kg`,
          value: (i) => p.stages[i].dry_kg,
          field: 'dry_kg',
        },
        {
          label: tr('推進剤', 'Propellant'),
          unit: 'kg',
          path: (i) => `problem.stages.${i}.propellant_kg`,
          value: (i) => p.stages[i].propellant_kg,
          field: 'propellant_kg',
        },
        {
          label: tr('うち予備（残す量）', 'of which reserve'),
          unit: 'kg',
          path: (i) => `problem.stages.${i}.reserve_kg`,
          value: (i) => p.stages[i].reserve_kg,
          field: 'reserve_kg',
        },
        {
          label: tr('真空推力', 'Vacuum thrust'),
          unit: 'kN',
          scale: 1000,
          path: (i) => `problem.vehicle.stages.${i}.engine.thrust_vac_n`,
          value: (i) => Number(p.vehicle.stages[i].engine?.thrust_vac_n ?? 0),
          field: 'thrust_vac_n',
        },
        {
          label: tr('真空比推力 Isp', 'Vacuum Isp'),
          unit: 's',
          path: (i) => `problem.vehicle.stages.${i}.engine.isp_vac_s`,
          value: (i) => Number(p.vehicle.stages[i].engine?.isp_vac_s ?? 0),
          field: 'isp_vac_s',
        },
      ]
    : [
        {
          label: tr('乾燥質量（既存搭載物込み）', 'Dry mass (incl. existing payload)'),
          unit: 'kg',
          path: () => 'problem.dry_mass_kg',
          value: () => p.dry_mass_kg,
        },
        { label: tr('推進剤', 'Propellant'), unit: 'kg', path: () => 'problem.propellant_mass_kg', value: () => p.propellant_mass_kg },
        {
          label: tr('うち予備（残す量）', 'of which reserve'),
          unit: 'kg',
          path: () => 'problem.reserve_propellant_kg',
          value: () => p.reserve_propellant_kg,
        },
      ]
  rows.push(
    {
      label: tr('代表直径', 'Reference diameter'),
      unit: 'm',
      path: (i) => `problem.vehicle.stages.${i}.aero.diameter_m`,
      value: (i) => p.vehicle.stages[i]?.aero?.diameter_m ?? 0.5,
    },
    {
      label: tr('ノズル出口面積', 'Nozzle exit area'),
      unit: 'm²',
      path: (i) => `problem.vehicle.stages.${i}.engine.nozzle_exit_area_m2`,
      value: (i) => p.vehicle.stages[i]?.engine?.nozzle_exit_area_m2 ?? 0,
    },
  )
  if (multi)
    rows.push({
      label: tr('着火回数の上限', 'Max ignitions'),
      unit: '',
      integer: true,
      path: (i) => `problem.stages.${i}.max_ignitions`,
      value: (i) => p.stages[i].max_ignitions,
    })
  const stages = metrics.stages
  return (
    <OptGroup
      title={tr('機体', 'Vehicle')}
      note={
        multi
          ? tr(
              '各計算区間の質量と推進性能。ブースタ付き機体では実機の段数と異なることがあります。衛星・PAFは段の質量に含めず別枠で数えます。',
              'Stage masses and engine performance. Burn time, wet mass and Δv are derived automatically and applied to the burn limits and sequence.',
            )
          : tr('エンジン推力・燃焼時間は機体データの値を固定で使います。', 'Engine thrust and burn time are fixed by the vehicle data.')
      }
    >
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <OptText path="problem.vehicle.name" label={tr('ケース名', 'Case name')} value={p.vehicle.name} />
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full @max-[650px]:block @max-[650px]:[&_tbody]:block @max-[650px]:[&_tr]:mb-3 @max-[650px]:[&_tr]:grid @max-[650px]:[&_tr]:grid-cols-[repeat(auto-fit,minmax(120px,1fr))] @max-[650px]:[&_tr]:gap-1 @max-[650px]:[&_th]:col-span-full @max-[650px]:[&_td]:min-w-0 @max-[650px]:[&_td]:px-0 border-separate border-spacing-y-0.5 text-left text-[12px]">
            <thead className="@max-[650px]:hidden">
              <tr className="text-[11px] text-ink-3">
                <th className="w-[38%] font-normal" />
                {stages.map((_, i) => (
                  <th key={i} className="px-1 font-medium text-ink-2">
                    <span
                      className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                      style={{ background: `var(--stage-${(i % 5) + 1})` }}
                    />
                    {tr(`第${i + 1}段`, `Stage ${i + 1}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th className="pr-2 align-middle font-normal text-ink-2">{row.label}</th>
                  {stages.map((_, i) => (
                    <td key={i} className="px-1">
                      <span className="block text-[11px] text-ink-3 @min-[650px]:hidden">{tr(`第${i + 1}段`, `Stage ${i + 1}`)}</span>
                      <CompactNumber
                        path={row.path(i)}
                        label={`${row.label} ${tr(`第${i + 1}段`, `stage ${i + 1}`)}`}
                        value={row.value(i)}
                        unit={row.unit}
                        scale={row.scale}
                        integer={row.integer}
                        onValue={row.field ? stageEdit(i, row.field) : undefined}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <Derived label={tr('全備質量（段単体）', 'Stage wet mass')} values={stages.map((s) => `${fmt(s.wet, 0)} kg`)} />
              {multi ? (
                <>
                  <Derived label={tr('燃焼できる時間', 'Available burn time')} values={stages.map((s) => `${fmt(s.burnLimit, 1)} s`)} />
                  <Derived
                    label={tr('推力重量比（着火時）', 'Thrust/weight at ignition')}
                    values={stages.map((s, i) => fmt(s.thrustToWeight, 2) + (i === 0 ? tr('（地上）', ' (SL)') : ''))}
                    warn={stages.map((s, i) => (i === 0 ? s.thrustToWeight < 1.15 : s.thrustToWeight < 0.4))}
                  />
                  <Derived
                    label={tr('理想Δv（損失なし）', 'Ideal Δv (lossless)')}
                    values={stages.map((s) => `${fmt(s.idealDeltaV, 0)} m/s`)}
                  />
                </>
              ) : null}
            </tbody>
          </table>
          {multi ? (
            <div className={cn(grid4, 'mt-2')}>
              <OptNumber
                path="problem.fairing_off_area_scale"
                label={tr('投棄後の空力面積倍率', 'Area scale after jettison')}
                value={p.fairing_off_area_scale}
                unit="×"
              />
              <OptNumber path="problem.fairing_kg" label={tr('フェアリング', 'Fairing')} value={p.fairing_kg} unit="kg" />
              <OptNumber
                path="problem.payload_adapter_kg"
                label={tr('衛星分離機構（PAF）', 'Payload adapter (PAF)')}
                value={p.payload_adapter_kg}
                unit="kg"
              />
            </div>
          ) : null}
        </div>
        <Sub title={tr('データの出典・仮定', 'Sources and assumptions')}>
          <OptText path="problem.data_source" label={tr('機体全体', 'Vehicle')} value={p.data_source} multiline />
          {multi &&
            p.stages.map((stage, i) => (
              <OptText
                key={i}
                path={`problem.stages.${i}.source`}
                label={tr(`第${i + 1}段`, `Stage ${i + 1}`)}
                value={stage.source}
                multiline
              />
            ))}
        </Sub>
        <VehicleSummary p={p} />
      </div>
    </OptGroup>
  )
}

function CompactNumber(props: {
  path: string
  label: string
  value: number
  unit: string
  scale?: number
  integer?: boolean
  onValue?: (v: number) => void
}) {
  return (
    <div className="[&_label]:sr-only [&_input]:pr-9">
      <OptNumber {...props} />
    </div>
  )
}
function Derived({ label, values, warn }: { label: string; values: string[]; warn?: boolean[] }) {
  return (
    <tr className="text-[11px]">
      <th className="pr-2 font-normal text-ink-3">{label}</th>
      {values.map((v, i) => (
        <td key={i} className={cn('num px-3', warn?.[i] ? 'text-danger' : 'text-ink-2')}>
          <span className="block text-[11px] text-ink-3 @min-[650px]:hidden">{tr(`第${i + 1}段`, `Stage ${i + 1}`)}</span> {v}
        </td>
      ))}
    </tr>
  )
}

function VehicleSummary({ p }: { p: Rocket }) {
  const m = vehicleMetrics(p)
  const parts =
    p.kind === 'multi_stage'
      ? [
          ...m.stages.map((s, i) => ({ label: tr(`第${i + 1}段`, `Stage ${i + 1}`), value: s.wet, color: `var(--stage-${(i % 5) + 1})` })),
          { label: tr('フェアリング・PAF', 'Fairing / PAF'), value: p.fairing_kg + p.payload_adapter_kg, color: 'var(--ink-3)' },
          { label: tr('衛星（初期推定）', 'Satellite (guess)'), value: m.payload, color: 'var(--ok)' },
        ]
      : [
          { label: tr('機体', 'Vehicle'), value: m.stages[0]?.wet ?? 0, color: 'var(--stage-1)' },
          { label: tr('追加ペイロード（初期推定）', 'Extra payload (guess)'), value: m.payload, color: 'var(--ok)' },
        ]
  return (
    <aside className="rounded-[9px] border border-line bg-surface p-4 text-[12px]">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold">{tr('機体と質量', 'Vehicle and mass')}</h3>
      </div>

      <p className="text-[11px] text-ink-3">{tr('打上げ時の全備質量（初期推定）', 'Launch mass (initial guess)')}</p>
      <p className="num text-[22px] font-medium">
        {fmt(m.launchMass / 1000, 2)} <span className="text-[12px] font-normal text-ink-3">t</span>
      </p>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.label}
            style={{ width: `${(Math.max(0, part.value) / Math.max(1, m.launchMass)) * 100}%`, background: part.color }}
          />
        ))}
      </div>
      <dl className="mt-2 space-y-1 text-[11px]">
        {parts.map((part) => (
          <div key={part.label} className="flex justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: part.color }} />
              {part.label}
            </dt>
            <dd className="num text-ink-2">{fmt(part.value, 0)} kg</dd>
          </div>
        ))}
      </dl>
      {p.kind === 'multi_stage' ? (
        <details className="mt-3 border-t border-line pt-2 text-xs text-ink-2">
          <summary className="cursor-pointer py-1 hover:text-signal">{tr('理想Δv・ペイロード比', 'Ideal Δv and payload fraction')}</summary>
          <dl className="mt-2 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <dt className="text-ink-3">{tr('理想Δv合計', 'Total ideal Δv')}</dt>
              <dd className="num text-ink-2">{fmt(m.idealDeltaV, 0)} m/s</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-3">{tr('ペイロード比（初期推定）', 'Payload fraction (guess)')}</dt>
              <dd className="num text-ink-2">{fmt(m.payloadFraction * 100, 2)} %</dd>
            </div>
          </dl>
          <p className="pt-1 text-[11px] leading-relaxed text-ink-3">
            {tr(
              '低軌道には損失込みで約9.3〜9.8 km/sが目安です（理想Δvは重力・空気抵抗損失を含みません）。',
              'Low Earth orbit typically needs about 9.3–9.8 km/s including losses (ideal Δv excludes gravity and drag losses).',
            )}
          </p>
        </details>
      ) : null}
    </aside>
  )
}

function DurationControl({ path, value, fixedOnly }: { path: string; value: Bounds; fixedOnly: boolean }) {
  const ctx = useContext(OptimizationEditorContext)
  const fixed = value.lower === value.upper
  return (
    <div className="flex flex-wrap items-end gap-2" data-opt-field={path}>
      {fixed ? (
        <div className="w-32 [&_label]:sr-only">
          <OptNumber
            path={`${path}.initial`}
            label={tr('継続時間', 'Duration')}
            value={value.initial}
            unit="s"
            onValue={(v) => ctx.edit(path, { initial: v, lower: v, upper: v })}
          />
        </div>
      ) : (
        <div className="grid w-[17rem] grid-cols-[1fr_auto_1fr] items-center gap-1.5 [&_label]:sr-only">
          <OptNumber
            path={`${path}.lower`}
            label={tr('下限', 'Min')}
            value={value.lower}
            unit="s"
            onValue={(v) => ctx.edit(path, { lower: v, upper: value.upper, initial: Math.min(Math.max(value.initial, v), value.upper) })}
          />
          <span className="text-ink-3">〜</span>
          <OptNumber
            path={`${path}.upper`}
            label={tr('上限', 'Max')}
            value={value.upper}
            unit="s"
            onValue={(v) => ctx.edit(path, { lower: value.lower, upper: v, initial: Math.min(Math.max(value.initial, value.lower), v) })}
          />
        </div>
      )}
      {!fixedOnly ? (
        <button
          type="button"
          disabled={ctx.disabled}
          className="min-h-9 rounded-[6px] px-2 text-[11px] text-ink-2 underline underline-offset-2 hover:text-ink disabled:opacity-40"
          onClick={() => {
            ctx.setField(`${path}.lower`, null)
            ctx.setField(`${path}.upper`, null)
            ctx.setField(`${path}.initial`, null)
            ctx.edit(
              path,
              fixed
                ? { initial: value.initial, lower: Math.max(0.1, Math.round(value.initial * 0.5)), upper: Math.round(value.initial * 1.5) }
                : { initial: value.initial, lower: value.initial, upper: value.initial },
            )
          }}
        >
          {fixed ? tr('範囲で最適化する', 'Optimize within a range') : tr('固定する', 'Fix')}
        </button>
      ) : null}
    </div>
  )
}

function SequenceFields({ p }: { p: Rocket }) {
  const phases = phaseViews(p)
  return (
    <OptGroup
      title={tr('飛行シーケンス', 'Flight sequence')}
      note={tr(
        '各区間の時間です。「範囲で最適化」にした区間は、範囲の中で最適な長さを求めます。帯の長さは初期推定の値です。',
        'Duration of each segment. Segments set to “optimize within a range” get their best length inside it. Bar widths show the initial guess.',
      )}
    >
      <SequenceTimeline phases={phases} compact />
      {p.kind === 'multi_stage' ? (
        <ol className="divide-y divide-line rounded-[8px] border border-line">
          {p.phases.map((phase, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1">
              <span className="flex min-w-0 items-center gap-2 text-[12px]">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: `var(--stage-${(phase.stage % 5) + 1})`, opacity: phase.mode === 'burn' ? 1 : 0.35 }}
                />
                <span className="min-w-0">
                  <span className="font-medium">{phaseLabel(p.phases, i, p.vehicle)}</span>
                  <span className="ml-2 text-[10px] text-ink-3">
                    {phase.duration_s.lower === phase.duration_s.upper
                      ? tr('時間固定', 'Fixed duration')
                      : tr('時間を最適化', 'Optimized duration')}
                  </span>
                </span>
              </span>
              <DurationControl path={`problem.phases.${i}.duration_s`} value={phase.duration_s} fixedOnly={phase.vertical} />
            </li>
          ))}
        </ol>
      ) : (
        <div className={grid}>
          <OptNumber path="problem.vertical_ascent_s" label={tr('垂直上昇の時間', 'Vertical rise')} value={p.vertical_ascent_s} unit="s" />
          <RangeField
            path="problem.coast_duration_s"
            label={tr('燃焼終了から頂点までの時間', 'Coast to apogee')}
            value={p.coast_duration_s}
            unit="s"
          />
        </div>
      )}
    </OptGroup>
  )
}

function MeshAction({ p }: { p: Rocket }) {
  const ctx = useContext(OptimizationEditorContext)
  const count = p.kind === 'multi_stage' ? p.phases.reduce((n, phase) => n + phase.intervals, 0) : p.burn_intervals + p.coast_intervals
  const limit = p.kind === 'multi_stage' ? Math.min(64, 16 * p.phases.length) : 28
  const blocked = ctx.issues.some((i) => /degree|intervals/.test(i.path)) || (count >= limit && p.degree >= 8)
  const refine = () =>
    ctx.replace((input) => {
      const refined: OptimizationInput = JSON.parse(refineFlightMesh(JSON.stringify(input)))
      return { ...input, problem: refined.problem }
    })
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-ink-2">{tr(`計 ${count} 分割・${p.degree} 次`, `${count} intervals · degree ${p.degree}`)}</span>
      <button type="button" className={optButton} disabled={ctx.disabled || blocked} onClick={refine}>
        {tr('メッシュを一括調整', 'Refine mesh')}
      </button>
    </div>
  )
}
function AdvancedFields({ input, p, onJson }: { input: OptimizationInput; p: Rocket; onJson: () => void }) {
  return (
    <>
      <Sub
        title={tr('計算メッシュ', 'Computation mesh')}
        note={tr(
          '一括調整では上限の範囲で各区間の分割数と多項式の次数を増やします。計算時間は長くなります。',
          'Refinement increases interval counts and polynomial degree within their limits. This increases solve time.',
        )}
      >
        <MeshAction p={p} />
        <OptNumber path="problem.degree" label={tr('多項式の次数（3〜8）', 'Polynomial degree (3–8)')} value={p.degree} integer />
        <div className={grid4}>
          {p.kind === 'multi_stage' ? (
            p.phases.map((phase, i) => (
              <OptNumber
                key={i}
                path={`problem.phases.${i}.intervals`}
                label={phaseLabel(p.phases, i, p.vehicle)}
                value={phase.intervals}
                integer
              />
            ))
          ) : (
            <>
              <OptNumber path="problem.burn_intervals" label={tr('燃焼の区間数', 'Burn intervals')} value={p.burn_intervals} integer />
              <OptNumber path="problem.coast_intervals" label={tr('惰行の区間数', 'Coast intervals')} value={p.coast_intervals} integer />
            </>
          )}
        </div>
      </Sub>
      <Sub
        title={tr('初期推定', 'Initial guess')}
        note={tr(
          '機体の取り込み時に設定されます。収束しない場合に調整してください。',
          'Initialized on import. Adjust if the solver does not converge.',
        )}
      >
        {p.kind === 'multi_stage' ? (
          <>
            <OptNumber
              path="problem.initial_azimuth_deg"
              label={tr('打上げ方位角の初期値', 'Initial launch azimuth')}
              value={p.initial_azimuth_deg}
              unit="°"
            />
            <InitialGuessFields p={p} />
            <details>
              <summary className="cursor-pointer text-xs text-signal">{tr('区間ごとの姿勢を調整', 'Adjust attitude by phase')}</summary>
              <div className="mt-3 space-y-2">
                {p.phases.map((phase, i) =>
                  phase.vertical ? null : (
                    <div key={i} className={grid3}>
                      <p className="self-center text-[12px] text-ink-2">{phaseLabel(p.phases, i, p.vehicle)}</p>
                      <OptNumber
                        path={`problem.phases.${i}.initial_attitude_end_deg.0`}
                        label={tr('方位角', 'Azimuth')}
                        value={phase.initial_attitude_end_deg[0]}
                        unit="°"
                      />
                      <OptNumber
                        path={`problem.phases.${i}.initial_attitude_end_deg.1`}
                        label={tr('仰角', 'Elevation')}
                        value={phase.initial_attitude_end_deg[1]}
                        unit="°"
                      />
                    </div>
                  ),
                )}
              </div>
            </details>
          </>
        ) : (
          <OptNumber
            path="problem.initial_pitch_end_deg"
            label={tr('燃焼終了時の仰角', 'Elevation at burnout')}
            value={p.initial_pitch_end_deg}
            unit="°"
          />
        )}
      </Sub>
      <Sub title={tr('ソルバー', 'Solver')}>
        <SolverFields input={input} />
        <OptNumber
          path="problem.vehicle.simulation.end_time_s"
          label={tr('計算時間の上限', 'Simulation time horizon')}
          value={p.vehicle.simulation.end_time_s}
          unit="s"
        />
      </Sub>
      <Sub
        title={tr('検証の許容値', 'Validation tolerances')}
        note={tr(
          '最適化後に制御を独立に積分し直し、最適化の軌道との差や制約の超過がこの値以内かを確認します。物理的な上限を緩める設定ではありません。',
          'After solving, the controls are reintegrated independently; differences and limit excesses must stay within these. They do not relax physical limits.',
        )}
      >
        <div className={grid4}>
          {(
            [
              ['position_m', tr('位置', 'Position'), 'm'],
              ['velocity_m_s', tr('速度', 'Velocity'), 'm/s'],
              ['mass_kg', tr('質量', 'Mass'), 'kg'],
              ['dynamic_pressure_pa', tr('動圧', 'Dynamic pressure'), 'Pa'],
              ['angle_of_attack_deg', tr('迎角', 'Angle of attack'), '°'],
              ['specific_force_m_s2', tr('加速度', 'Acceleration'), 'm/s²'],
              ['pitch_rate_deg_s', tr('姿勢レート', 'Attitude rate'), '°/s'],
            ] as const
          ).map(([key, label, unit]) => (
            <OptNumber key={key} path={`problem.validation.${key}`} label={label} unit={unit} value={p.validation[key]} />
          ))}
        </div>
        {p.kind === 'multi_stage' ? (
          <div className={grid4}>
            {(
              [
                ['radius_tolerance_m', tr('投入半径', 'Insertion radius'), 'm'],
                ['speed_tolerance_m_s', tr('投入速度', 'Insertion speed'), 'm/s'],
                ['radial_velocity_tolerance_m_s', tr('上下方向速度', 'Radial speed'), 'm/s'],
                ['inclination_tolerance_deg', tr('傾斜角', 'Inclination'), '°'],
                ['apsis_tolerance_m', tr('近地点・遠地点', 'Perigee / apogee'), 'm'],
              ] as const
            ).map(([key, label, unit]) => (
              <OptNumber key={key} path={`problem.orbit.${key}`} label={label} value={p.orbit[key]} unit={unit} />
            ))}
          </div>
        ) : null}
      </Sub>
      <button type="button" className="text-[12px] text-ink-2 underline underline-offset-2" onClick={onJson}>
        {tr('JSONで全設定を直接編集する', 'Edit the full input as JSON')}
      </button>
    </>
  )
}
function InitialGuessFields({ p }: { p: MultiStageInput }) {
  const ctx = useContext(OptimizationEditorContext)
  const b = p.net_payload_kg
  return (
    <div className={grid}>
      <OptNumber
        path="problem.net_payload_kg.initial"
        label={tr('衛星質量の初期推定', 'Satellite mass guess')}
        value={b.initial}
        unit="kg"
        onValue={(v) => ctx.edit('problem.net_payload_kg', { ...b, initial: Math.min(Math.max(v, b.lower), b.upper) })}
      />
    </div>
  )
}
function Sub({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className="cursor-pointer px-4 py-3.5 text-[13px] font-medium marker:text-ink-3 hover:text-signal">{title}</summary>
      <div className="space-y-3 border-t border-line p-4">
        {note && <p className="text-xs leading-relaxed text-ink-2">{note}</p>}
        {children}
      </div>
    </details>
  )
}

function BenchmarkFields({ input, onJson }: { input: OptimizationInput; onJson: () => void }) {
  const p = input.problem
  if (p.kind === 'double_integrator')
    return (
      <OptGroup
        title={tr('二重積分器（数値ベンチマーク）', 'Double integrator (numerical benchmark)')}
        note={tr(
          '重力・空力・推進剤を含まない、解析解のある試験問題です。',
          'A test problem with an analytic solution; no gravity, aerodynamics or propellant.',
        )}
      >
        <div className={grid}>
          <OptNumber path="problem.distance_m" label={tr('移動距離', 'Distance')} value={p.distance_m} unit="m" />
          <OptNumber path="problem.time_cost" label={tr('時間コスト', 'Time cost')} value={p.time_cost} />
        </div>
        <RangeField path="problem.duration_s" label={tr('終端時刻', 'Final time')} value={p.duration_s} unit="s" />
        <div className={grid}>
          <OptNumber path="problem.intervals" label={tr('区間数', 'Intervals')} value={p.intervals} integer />
          <OptNumber path="problem.degree" label={tr('次数', 'Degree')} value={p.degree} integer />
        </div>
        <SolverFields input={input} />
        <button type="button" className="text-[12px] underline" onClick={onJson}>
          {tr('JSONを確認', 'Inspect JSON')}
        </button>
      </OptGroup>
    )
  return (
    <OptGroup
      title={tr('HS071（接続試験）', 'HS071 (connection test)')}
      note={tr('既知解を持つ小さな制約付き問題でソルバーを確認します。', 'A small constrained problem with a known solution.')}
    >
      <SolverFields input={input} />
      <button type="button" className="text-[12px] underline" onClick={onJson}>
        {tr('JSONを確認', 'Inspect JSON')}
      </button>
    </OptGroup>
  )
}
function SolverFields({ input }: { input: OptimizationInput }) {
  const ctx = useContext(OptimizationEditorContext)
  return (
    <>
      <div className={grid}>
        <OptNumber
          path="solver.max_iterations"
          label={tr('最大反復数', 'Maximum iterations')}
          value={input.solver?.max_iterations ?? 300}
          integer
        />
        <OptNumber path="solver.tolerance" label={tr('収束の許容値', 'Convergence tolerance')} value={input.solver?.tolerance ?? 1e-8} />
      </div>
      <label className="flex min-h-9 items-center gap-2 text-[12px] text-ink-2">
        <input
          type="checkbox"
          checked={input.solver?.derivative_test ?? false}
          disabled={ctx.disabled}
          onChange={(event) => ctx.edit('solver.derivative_test', event.target.checked)}
          className="accent-[var(--signal)]"
        />
        {tr('求解前に一次微分を検査する（開発用）', 'Check first derivatives before solving (development)')}
      </label>
    </>
  )
}
export function endEventLabel(event: string): string {
  const labels: Record<string, string> = {
    none: tr('なし', 'None'),
    separate_stage: tr('段分離', 'Stage separation'),
    jettison_fairing: tr('フェアリング投棄', 'Fairing jettison'),
    deploy_payload: tr('衛星分離', 'Payload deployment'),
  }
  return labels[event] ?? event
}
