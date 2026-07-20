import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Copy,
  RefreshCw,
  ShieldAlert,
  Loader2,
  Save
} from 'lucide-react'
import clsx from 'clsx'
import {
  ENV_EDITOR,
  type EnvEditorData,
  type EnvPathEntry,
  type EnvScope
} from '@shared/tools/env-editor'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useScanCache, useToast } from '../../lib/store'

interface EnvEditorCache {
  data: EnvEditorData
}

/** A pending variable write/delete awaiting user confirmation. */
interface VarConfirm {
  scope: EnvScope
  name: string
  value: string | null
  previous?: string
  isNew: boolean
}

/** A pending PATH save awaiting user confirmation. */
interface PathConfirm {
  scope: EnvScope
  entries: EnvPathEntry[]
}

const SCOPES: { id: EnvScope; label: string }[] = [
  { id: 'user', label: 'User' },
  { id: 'machine', label: 'System' }
]

/** Find the actual key used for `PATH` in a variables map (case-insensitive), defaulting to `Path`. */
function pathKey(vars: Record<string, string>): string {
  return Object.keys(vars).find((k) => k.toLowerCase() === 'path') ?? 'Path'
}

/**
 * Env Editor view — user/system tabs over environment variables, with a
 * dedicated PATH editor (ordered entries, missing/duplicate highlighting,
 * reordering). Every write is confirmed first; system-scope writes elevate.
 * Results are cached (key `tool:env-editor`) so switching tabs never re-reads.
 */
export default function EnvEditorView(): JSX.Element {
  const toast = useToast()
  const cache = useScanCache()
  const prev = cache.get<EnvEditorCache>('tool:env-editor')

  const [tab, setTab] = useState<EnvScope>('user')
  const [data, setData] = useState<EnvEditorData | null>(prev?.data ?? null)
  const [loading, setLoading] = useState(!prev)
  const [busy, setBusy] = useState(false)

  const [pathDraft, setPathDraft] = useState<Record<EnvScope, EnvPathEntry[]>>({
    user: prev?.data.path.user ?? [],
    machine: prev?.data.path.machine ?? []
  })
  const [newPathValue, setNewPathValue] = useState<Record<EnvScope, string>>({
    user: '',
    machine: ''
  })

  const [editingVar, setEditingVar] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [newVarName, setNewVarName] = useState('')
  const [newVarValue, setNewVarValue] = useState('')

  const [varConfirm, setVarConfirm] = useState<VarConfirm | null>(null)
  const [pathConfirm, setPathConfirm] = useState<PathConfirm | null>(null)

  const load = async (): Promise<void> => {
    setLoading(true)
    const result = await window.toolApi.invoke<EnvEditorData>(ENV_EDITOR.get)
    setData(result)
    setPathDraft({ user: result.path.user, machine: result.path.machine })
    cache.set('tool:env-editor', { data: result })
    setLoading(false)
  }

  useEffect(() => {
    if (!prev) void load()
    // Only run once on mount; cached data is used otherwise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const vars = data?.[tab] ?? {}
  const pKey = useMemo(() => pathKey(vars), [vars])
  const varRows = useMemo(
    () =>
      Object.entries(vars)
        .filter(([name]) => name.toLowerCase() !== pKey.toLowerCase())
        .sort((a, b) => a[0].localeCompare(b[0])),
    [vars, pKey]
  )

  const draft = pathDraft[tab]
  const originalJoined = (data?.path[tab] ?? []).map((e) => e.value).join(';')
  const draftJoined = draft.map((e) => e.value).join(';')
  const pathDirty = draftJoined !== originalJoined

  const requestSetVar = (name: string, value: string, previous?: string, isNew = false): void => {
    setVarConfirm({ scope: tab, name, value, previous, isNew })
  }

  const requestDeleteVar = (name: string): void => {
    setVarConfirm({ scope: tab, name, value: null, previous: vars[name], isNew: false })
  }

  const confirmVar = async (): Promise<void> => {
    if (!varConfirm) return
    setBusy(true)
    const { scope, name, value } = varConfirm
    const res =
      value === null
        ? await window.toolApi.invoke<{ ok: boolean; error?: string }>(
            ENV_EDITOR.delete,
            scope,
            name
          )
        : await window.toolApi.invoke<{ ok: boolean; error?: string }>(
            ENV_EDITOR.set,
            scope,
            name,
            value
          )
    setBusy(false)
    setVarConfirm(null)
    setEditingVar(null)
    if (res.ok) {
      toast('success', value === null ? `Deleted ${name}` : `Saved ${name}`)
      setNewVarName('')
      setNewVarValue('')
      await load()
    } else {
      toast('error', res.error || 'Failed to update the variable.')
    }
  }

  const requestSavePath = (): void => {
    setPathConfirm({ scope: tab, entries: draft })
  }

  const confirmPath = async (): Promise<void> => {
    if (!pathConfirm) return
    setBusy(true)
    const joined = pathConfirm.entries.map((e) => e.value).join(';')
    const res = await window.toolApi.invoke<{ ok: boolean; error?: string }>(
      ENV_EDITOR.set,
      pathConfirm.scope,
      pathKey(data?.[pathConfirm.scope] ?? {}),
      joined
    )
    setBusy(false)
    setPathConfirm(null)
    if (res.ok) {
      toast('success', 'PATH updated.')
      await load()
    } else {
      toast('error', res.error || 'Failed to update PATH.')
    }
  }

  const movePathEntry = (index: number, dir: -1 | 1): void => {
    setPathDraft((cur) => {
      const list = [...cur[tab]]
      const target = index + dir
      if (target < 0 || target >= list.length) return cur
      ;[list[index], list[target]] = [list[target], list[index]]
      return { ...cur, [tab]: list }
    })
  }

  const removePathEntry = (index: number): void => {
    setPathDraft((cur) => ({ ...cur, [tab]: cur[tab].filter((_, i) => i !== index) }))
  }

  const addPathEntry = (): void => {
    const value = newPathValue[tab].trim()
    if (!value) return
    setPathDraft((cur) => ({
      ...cur,
      [tab]: [...cur[tab], { value, exists: false, dup: cur[tab].some((e) => e.value === value) }]
    }))
    setNewPathValue((cur) => ({ ...cur, [tab]: '' }))
  }

  const resetPathDraft = (): void => {
    setPathDraft((cur) => ({ ...cur, [tab]: data?.path[tab] ?? [] }))
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Env Editor"
        subtitle="View and edit user & system environment variables, with a dedicated PATH editor."
        actions={
          <button className="btn-ghost" onClick={load} disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        }
      />

      <div className="flex items-center gap-2">
        {SCOPES.map((s) => (
          <button
            key={s.id}
            onClick={() => setTab(s.id)}
            className={clsx(
              'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              tab === s.id
                ? 'bg-accent text-white shadow-glow'
                : 'bg-film/5 text-ink-muted hover:bg-film/10'
            )}
          >
            {s.label}
          </button>
        ))}
        {tab === 'machine' && (
          <span className="ml-1 flex items-center gap-1.5 rounded-lg bg-warn/10 px-2.5 py-1 text-xs font-medium text-warn">
            <ShieldAlert size={13} />
            System-scope writes require administrator approval
          </span>
        )}
      </div>

      {loading && !data ? (
        <div className="card grid flex-1 place-items-center p-12 text-sm text-ink-muted">
          <Loader2 size={22} className="animate-spin text-accent" />
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto pr-1">
          {/* Variables table */}
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Variables</h3>
              <span className="text-xs text-ink-faint">{varRows.length} variables</span>
            </div>

            <div className="mb-3 flex items-center gap-2">
              <input
                value={newVarName}
                onChange={(e) => setNewVarName(e.target.value)}
                placeholder="NAME"
                className="w-48 rounded-lg border border-film/10 bg-base-800/60 px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent/50"
              />
              <input
                value={newVarValue}
                onChange={(e) => setNewVarValue(e.target.value)}
                placeholder="value"
                className="flex-1 rounded-lg border border-film/10 bg-base-800/60 px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent/50"
              />
              <button
                className="btn-primary"
                disabled={!newVarName.trim() || busy}
                onClick={() => requestSetVar(newVarName.trim(), newVarValue, undefined, true)}
              >
                <Plus size={15} />
                Add
              </button>
            </div>

            <div className="space-y-1.5">
              {varRows.length === 0 && (
                <div className="p-6 text-center text-sm text-ink-faint">No variables.</div>
              )}
              {varRows.map(([name, value]) => {
                const isEditing = editingVar === name
                return (
                  <div
                    key={name}
                    className="group flex items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-2.5 hover:bg-base-700/70"
                  >
                    <span className="w-52 shrink-0 truncate text-sm font-medium text-ink" title={name}>
                      {name}
                    </span>
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-accent/40 bg-base-800/60 px-2 py-1 text-sm text-ink outline-none"
                      />
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-muted" title={value}>
                        {value}
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-1">
                      {isEditing ? (
                        <>
                          <button
                            className="grid h-8 w-8 place-items-center rounded-lg text-good hover:bg-film/10"
                            title="Save"
                            onClick={() => requestSetVar(name, editValue, value)}
                          >
                            <Check size={15} />
                          </button>
                          <button
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-faint hover:bg-film/10"
                            title="Cancel"
                            onClick={() => setEditingVar(null)}
                          >
                            <X size={15} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint opacity-0 transition-opacity hover:bg-film/10 hover:text-ink group-hover:opacity-100"
                            title="Copy value"
                            onClick={() => navigator.clipboard.writeText(value)}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint opacity-0 transition-opacity hover:bg-film/10 hover:text-ink group-hover:opacity-100"
                            title="Edit"
                            onClick={() => {
                              setEditingVar(name)
                              setEditValue(value)
                            }}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint opacity-0 transition-opacity hover:bg-film/10 hover:text-danger group-hover:opacity-100"
                            title="Delete"
                            onClick={() => requestDeleteVar(name)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* PATH editor */}
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">PATH</h3>
                <p className="text-xs text-ink-faint">
                  {draft.length} entries
                  {draft.some((e) => !e.exists) && (
                    <span className="ml-2 text-danger">
                      · {draft.filter((e) => !e.exists).length} missing
                    </span>
                  )}
                  {draft.some((e) => e.dup) && (
                    <span className="ml-2 text-warn">
                      · {draft.filter((e) => e.dup).length} duplicate
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {pathDirty && (
                  <button className="btn-ghost" onClick={resetPathDraft} disabled={busy}>
                    Discard
                  </button>
                )}
                <button className="btn-primary" onClick={requestSavePath} disabled={!pathDirty || busy}>
                  <Save size={15} />
                  Save PATH
                </button>
              </div>
            </div>

            <div className="mb-3 flex items-center gap-2">
              <input
                value={newPathValue[tab]}
                onChange={(e) => setNewPathValue((cur) => ({ ...cur, [tab]: e.target.value }))}
                placeholder="C:\path\to\add"
                className="flex-1 rounded-lg border border-film/10 bg-base-800/60 px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent/50"
                onKeyDown={(e) => e.key === 'Enter' && addPathEntry()}
              />
              <button className="btn-ghost" onClick={addPathEntry} disabled={!newPathValue[tab].trim()}>
                <Plus size={15} />
                Add entry
              </button>
            </div>

            <div className="space-y-1">
              {draft.length === 0 && (
                <div className="p-6 text-center text-sm text-ink-faint">PATH is empty.</div>
              )}
              {draft.map((entry, i) => (
                <motion.div
                  key={`${entry.value}-${i}`}
                  layout
                  className={clsx(
                    'group flex items-center gap-2 rounded-lg border p-2 text-sm',
                    !entry.exists
                      ? 'border-danger/30 bg-danger/5'
                      : entry.dup
                        ? 'border-warn/30 bg-warn/5'
                        : 'border-film/5 bg-base-700/40'
                  )}
                >
                  <span className="w-6 shrink-0 text-right text-xs text-ink-faint">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-ink" title={entry.value}>
                    {entry.value}
                  </span>
                  {!entry.exists && (
                    <span className="flex shrink-0 items-center gap-1 rounded-md bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-danger">
                      <AlertTriangle size={10} />
                      Missing
                    </span>
                  )}
                  {entry.dup && (
                    <span className="shrink-0 rounded-md bg-warn/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warn">
                      Duplicate
                    </span>
                  )}
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-film/10 hover:text-ink disabled:opacity-30"
                      onClick={() => movePathEntry(i, -1)}
                      disabled={i === 0}
                      title="Move up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-film/10 hover:text-ink disabled:opacity-30"
                      onClick={() => movePathEntry(i, 1)}
                      disabled={i === draft.length - 1}
                      title="Move down"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-film/10 hover:text-danger"
                      onClick={() => removePathEntry(i)}
                      title="Remove"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={varConfirm !== null}
        title={
          varConfirm
            ? varConfirm.value === null
              ? `Delete ${varConfirm.name}?`
              : `${varConfirm.isNew ? 'Create' : 'Update'} ${varConfirm.name}?`
            : ''
        }
        lines={
          varConfirm
            ? [
                `Scope: ${varConfirm.scope === 'machine' ? 'System (elevated)' : 'User'}`,
                ...(varConfirm.previous !== undefined ? [`Previous value: ${varConfirm.previous}`] : []),
                varConfirm.value === null ? 'New value: (deleted)' : `New value: ${varConfirm.value}`
              ]
            : []
        }
        sizeLabel={varConfirm?.scope === 'machine' ? 'System' : 'User'}
        mode="permanent"
        busy={busy}
        onCancel={() => setVarConfirm(null)}
        onConfirm={confirmVar}
      />

      <ConfirmDialog
        open={pathConfirm !== null}
        title={`Save PATH (${pathConfirm?.scope === 'machine' ? 'System — elevated' : 'User'})?`}
        lines={pathConfirm?.entries.map((e, i) => `${i + 1}. ${e.value}`) ?? []}
        sizeLabel={`${pathConfirm?.entries.length ?? 0} entries`}
        mode="permanent"
        busy={busy}
        onCancel={() => setPathConfirm(null)}
        onConfirm={confirmPath}
      />
    </div>
  )
}
