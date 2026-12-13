import { useState } from 'react'
import { MoreHorizontal, Pencil, SplitSquareHorizontal } from 'lucide-react'
import type { SavedRunInfo } from '../../lib/optimization-storage'
import { tr } from '../../lib/i18n'
import { Menu } from '../Header'
import { fmt } from '../../lib/format'
import { RunBadges } from './controls'
import { optAccent, optButton, optInput } from './styles'

export function OptimizationHistory({
  runs,
  loading,
  active,
  hasResult,
  running,
  onOpen,
  onCompare,
  onEdit,
  onArchive,
  onExport,
}: {
  runs: SavedRunInfo[]
  loading: boolean
  active?: string
  hasResult: boolean
  running: boolean
  onOpen: (id: string) => Promise<void>
  onCompare: (id: string) => Promise<void>
  onEdit: (id: string) => Promise<void>
  onArchive: (id: string, value: boolean) => Promise<void>
  onExport: (id: string) => Promise<void>
}) {
  const [search, setSearch] = useState(''),
    [archived, setArchived] = useState(false),
    [busy, setBusy] = useState<string | null>(null)
  const visible = runs.filter(
    (run) => run.archived === archived && `${run.label} ${run.runId}`.toLowerCase().includes(search.toLowerCase()),
  )
  const act = async (id: string, action: () => Promise<void>) => {
    setBusy(id)
    try {
      await action()
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-[9px] border border-line bg-surface p-3 sm:px-4">
        <h3 className="text-base font-semibold">
          {tr('保存した実行', 'Saved runs')} <span className="num ml-1 text-sm text-ink-3">{visible.length}</span>
        </h3>
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[1fr_auto]">
          <label className="block text-xs text-ink-2">
            {tr('ケース名・実行IDで検索', 'Search case name or run ID')}
            <input className={`${optInput} mt-1`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className="flex min-h-9 items-center gap-2 self-end text-[12px] text-ink-2">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="accent-[var(--signal)]" />
            {tr('アーカイブを表示', 'Show archived')}
          </label>
        </div>
      </section>
      {loading ? (
        <p role="status" className="py-8 text-center text-[12px] text-ink-3">
          {tr('保存した実行を読み込み中…', 'Loading saved runs…')}
        </p>
      ) : !visible.length ? (
        <div className="rounded-[9px] border border-dashed border-line-strong bg-surface p-8 text-center text-[12px] leading-relaxed text-ink-3">
          {search
            ? tr('検索条件に一致する実行はありません。', 'No runs match your search.')
            : archived
              ? tr('アーカイブした実行はありません。', 'No archived runs.')
              : tr(
                  'まだ保存された実行はありません。最適化を実行するか、結果JSONを読み込んでください。',
                  'No saved runs yet. Solve a problem or import a result JSON.',
                )}
        </div>
      ) : (
        <ol className="space-y-3">
          {visible.map((run) => (
            <li
              key={run.id}
              className={`grid items-center gap-3 rounded-[9px] border bg-surface p-3 sm:px-4 lg:grid-cols-[minmax(0,1fr)_auto] ${active === run.id ? 'border-signal/50' : 'border-line'}`}
            >
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
                <div className="contents">
                  <h4 className="break-words text-[15px] font-semibold">{run.label}</h4>
                  <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
                    <RunBadges converged={run.converged} validation={run.validation} />
                    <span>{new Date(run.createdAt).toLocaleString()}</span>
                    {active === run.id && <span className="font-medium text-signal">{tr('表示中', 'Current')}</span>}
                    {run.context && (
                      <span className="num">
                        {run.context.id.slice(0, 6)} · r{run.context.revision}
                      </span>
                    )}
                    {run.origin === 'import' && <span>{tr('読込済み', 'Imported')}</span>}
                  </div>
                </div>
                {run.payloadKg !== null && (
                  <span className="num col-start-2 row-start-1 text-[15px] font-semibold" title={run.payloadKg + ' kg'}>
                    {fmt(run.payloadKg, run.problemKind === 'multi_stage' ? 1 : 2)}{' '}
                    <span className="text-[11px] font-normal text-ink-3">kg</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 max-lg:border-t max-lg:border-line max-lg:pt-3 max-sm:[&_button]:px-2">
                <button
                  type="button"
                  className={optAccent}
                  disabled={running || busy !== null}
                  onClick={() => void act(run.id, () => onOpen(run.id))}
                >
                  {busy === run.id ? tr('処理中…', 'Working…') : tr('結果を表示', 'Open result')}
                </button>
                {hasResult && (
                  <button
                    type="button"
                    className={optButton}
                    disabled={running || busy !== null || active === run.id}
                    onClick={() => void act(run.id, () => onCompare(run.id))}
                    aria-label={tr('比較対象にする', 'Use as reference')}
                  >
                    <SplitSquareHorizontal className="size-3.5 max-sm:hidden" />
                    {tr('比較', 'Compare')}
                  </button>
                )}
                <button
                  type="button"
                  className={optButton}
                  disabled={running || busy !== null}
                  onClick={() => void act(run.id, () => onEdit(run.id))}
                >
                  <Pencil className="size-3.5 max-sm:hidden" />
                  <span className="max-sm:hidden">{tr('入力を編集', 'Edit inputs')}</span>
                  <span className="sm:hidden">{tr('編集', 'Edit')}</span>
                </button>
                <div className="ml-auto">
                  <Menu
                    align="right"
                    trigger={(toggle) => (
                      <button
                        type="button"
                        className={optButton}
                        aria-label={tr('その他の操作', 'More actions') + ' · ' + run.label}
                        aria-haspopup="menu"
                        disabled={busy !== null}
                        onClick={toggle}
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                    )}
                    items={[
                      { label: tr('ケース保存', 'Save case'), onSelect: () => void act(run.id, () => onExport(run.id)) },
                      {
                        label: archived ? tr('アーカイブから戻す', 'Restore from archive') : tr('アーカイブ', 'Archive'),
                        onSelect: () => void act(run.id, () => onArchive(run.id, !archived)),
                      },
                    ]}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] leading-relaxed text-ink-3">
        {tr(
          'アーカイブは一覧から隠すだけで、あとで戻せます。ブラウザのサイトデータ削除や保存領域の消去で履歴は失われます。',
          'Archiving only hides a run and can be undone. Clearing browser site data or storage removes this history.',
        )}
      </p>
    </div>
  )
}
