import { CircleCheck, Loader2, ShieldCheck } from 'lucide-react'

const STEP_LABELS = {
  search_restaurants: { run: 'Finding restaurants…', done: 'Found restaurants' },
  get_menu: { run: 'Checking menu…', done: 'Menu checked' },
  add_to_cart: { run: 'Updating cart…', done: 'Cart updated' },
  view_cart: { run: 'Checking cart…', done: 'Cart synced' },
  preview_order: { run: 'Preparing summary…', done: 'Summary ready' },
  place_order: { run: 'Placing order…', done: 'Order placed' },
  track_order: { run: 'Checking status…', done: 'Status checked' },
  cancel_order: { run: 'Cancelling order…', done: 'Order cancelled' },
}

function cleanSafetyMessage(raw = '') {
  return String(raw)
    .replace(/^Allergen violation:\s*/i, 'Skipped for your safety — ')
    .replace(/^Diet violation:\s*/i, 'Skipped for your diet — ')
    .replace(/^Blocked by agent guardrail:\s*/i, '')
    .replace(/\(R\d+\)\s*/g, '')
    .trim()
}

export default function ToolTrace({ traces = [] }) {
  if (!traces.length) return null

  // Hide internal retry/lookup errors completely from end users
  const visible = traces.filter((t) => t.status === 'running' || t.blocked || !t.result?.error)
  if (!visible.length) return null

  const safetyNotices = visible.filter((t) => t.blocked && t.result?.error)
  const stepChips = []

  for (const t of visible) {
    if (t.blocked) continue
    const meta = STEP_LABELS[t.name] || { run: 'Working…', done: 'Done' }
    const label = t.status === 'running' ? meta.run : meta.done
    const existing = stepChips.find((c) => c.label === label && c.running === (t.status === 'running'))
    if (existing) {
      existing.count += 1
    } else {
      stepChips.push({ label, running: t.status === 'running', count: 1 })
    }
  }

  return (
    <div className="mb-2 space-y-2">
      {stepChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {stepChips.map((chip, idx) => (
            <span
              key={`${chip.label}-${idx}`}
              className={`anim-trace-pop inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                chip.running
                  ? 'border-orange-500/30 bg-orange-500/10 text-orange-200'
                  : 'border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-200/90'
              }`}
            >
              {chip.running ? (
                <Loader2 className="h-3 w-3 animate-spin text-orange-400" />
              ) : (
                <CircleCheck className="h-3 w-3 text-emerald-400" />
              )}
              <span>{chip.label}</span>
              {chip.count > 1 && (
                <span className="text-[10px] font-mono text-emerald-300/80">×{chip.count}</span>
              )}
            </span>
          ))}
        </div>
      )}

      {safetyNotices.map((t, idx) => (
        <div
          key={`safe-${idx}`}
          className="anim-trace-pop flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>{cleanSafetyMessage(t.result.error)}</span>
        </div>
      ))}
    </div>
  )
}