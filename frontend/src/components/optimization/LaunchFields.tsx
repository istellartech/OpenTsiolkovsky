import { useContext } from 'react'
import { findSite, LAUNCH_SITES } from '../../config/sites'
import { tr } from '../../lib/i18n'
import { fmtMax } from '../../lib/format'
import { isValidDateTime } from '../../lib/config'
import { type MultiStageInput, type SingleStageInput } from '../../lib/optimization-input'
import { OptimizationEditorContext } from './editor-context'
import { OptGroup, OptNumber, OptText } from './controls'
import { optInput } from './styles'

const path = 'problem.vehicle.launch'
export function LaunchFields({ p }: { p: MultiStageInput | SingleStageInput }) {
  const ctx = useContext(OptimizationEditorContext)
  const launch = p.vehicle.launch
  const site = findSite(launch.latitude_deg, launch.longitude_deg)
  const utc = launch.time_utc ?? '2000-01-01T00:00:00Z'
  const timeLabel = tr('打上げ日時（UTC）', 'Launch time (UTC)')
  return (
    <OptGroup title={tr('打上げ条件', 'Launch conditions')}>
      <div className="grid gap-3 @min-[560px]:grid-cols-2">
        <label className="min-w-0 text-xs font-medium text-ink-2">
          {tr('射場（概略位置）', 'Launch site (approx.)')}
          <select
            className={optInput + ' mt-1'}
            disabled={ctx.disabled}
            value={site?.id ?? ''}
            onChange={(e) => {
              const selected = LAUNCH_SITES.find((s) => s.id === e.target.value)
              if (!selected) return
              for (const key of ['latitude_deg', 'longitude_deg', 'altitude_m']) {
                const field = path + '.' + key
                if (ctx.fields[field]) ctx.setField(field, null)
              }
              ctx.edit(path, { ...launch, latitude_deg: selected.lat, longitude_deg: selected.lon, altitude_m: selected.alt })
            }}
          >
            <option value="" disabled>
              {tr('指定座標', 'Custom coordinates')}
            </option>
            {[...new Set(LAUNCH_SITES.map((s) => s.region))].map((region) => (
              <optgroup key={region} label={region}>
                {LAUNCH_SITES.filter((s) => s.region === region).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {/* Keep offsets and high-precision timestamps intact when imported. */}
        {/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(utc) && isValidDateTime(utc) ? (
          <label data-opt-field={path + '.time_utc'} className="min-w-0 text-xs font-medium text-ink-2">
            {timeLabel}
            <input
              type="datetime-local"
              step="1"
              className={optInput + ' mt-1'}
              disabled={ctx.disabled}
              value={utc.slice(0, -1)}
              onChange={(e) => {
                const text = e.target.value
                if (text) ctx.edit(path + '.time_utc', text + (text.length === 16 ? ':00Z' : 'Z'))
              }}
            />
          </label>
        ) : (
          <OptText path={path + '.time_utc'} label={timeLabel} value={utc} />
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-ink-2 hover:text-signal">
          {tr('座標・標高', 'Coordinates & elevation')}{' '}
          <span className="num ml-1">
            {fmtMax(launch.latitude_deg, 5)}°, {fmtMax(launch.longitude_deg, 5)}° · {fmtMax(launch.altitude_m ?? 0, 2)} m
          </span>
        </summary>
        <div className="mt-2 grid gap-2 @min-[380px]:grid-cols-3">
          <OptNumber path={path + '.latitude_deg'} label={tr('緯度', 'Latitude')} value={launch.latitude_deg} unit="°N" />
          <OptNumber path={path + '.longitude_deg'} label={tr('経度', 'Longitude')} value={launch.longitude_deg} unit="°E" />
          <OptNumber path={path + '.altitude_m'} label={tr('標高', 'Elevation')} value={launch.altitude_m ?? 0} unit="m" />
        </div>
      </details>
    </OptGroup>
  )
}
