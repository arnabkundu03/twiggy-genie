import { useEffect, useState } from 'react'
import {
  ChefHat,
  CircleCheck,
  CircleX,
  PackageCheck,
  RefreshCw,
  Truck,
} from 'lucide-react'
import { readSseStream } from '../lib/sse'
import { apiUrl } from '../lib/api'

const STAGES = [
  { key: 'PLACED', label: 'Order Placed', icon: PackageCheck },
  { key: 'ACCEPTED', label: 'Accepted', icon: CircleCheck },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: CircleCheck },
]

export default function OrderTracker({
  token,
  orders,
  activeOrderId,
  onSelectOrder,
  onRefreshOrders,
  onOrderStatusUpdate,
  onUnauthorized,
  onCancelOrder,
  disabled,
}) {
  const [liveOrder, setLiveOrder] = useState(null)
  const [streamError, setStreamError] = useState('')

  useEffect(() => {
    if (!token || !activeOrderId) {
      setLiveOrder(null)
      setStreamError('')
      return undefined
    }

    const controller = new AbortController()
    setStreamError('')

    const startStream = async () => {
      try {
        const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(activeOrderId)}/stream`), {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (res.status === 401) {
          onUnauthorized()
          return
        }
        await readSseStream(
          res,
          (event, data) => {
            if (event === 'status') {
              setLiveOrder(data)
              onOrderStatusUpdate(data)
            } else if (event === 'error') {
              setStreamError(data.error || 'Could not track order.')
            }
          },
          controller.signal
        )
      } catch (err) {
        if (err.name !== 'AbortError') {
          setStreamError(err.message || 'Live tracking stream disconnected.')
        }
      }
    }

    startStream()
    return () => controller.abort()
  }, [token, activeOrderId, onOrderStatusUpdate, onUnauthorized])

  const fallbackOrder = orders.find((o) => o.order_id === activeOrderId)
  const current = liveOrder?.order_id === activeOrderId ? liveOrder : fallbackOrder
  const stageIdx = STAGES.findIndex((s) => s.key === current?.status)
  const progressPct = stageIdx >= 0 ? Math.round((stageIdx / (STAGES.length - 1)) * 100) : 0
  const canCancel =
    current && ['PLACED', 'ACCEPTED', 'PREPARING'].includes(current.status)

  return (
    <div
      className="anim-card-rise glass-panel rounded-2xl p-4 space-y-4"
      style={{ animationDelay: '90ms' }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Truck className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <h2 className="text-sm font-bold text-white">Live Tracker</h2>
        </div>
        <button
          type="button"
          onClick={onRefreshOrders}
          className="text-xs text-stone-400 hover:text-orange-300 flex items-center gap-1 transition cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {current ? (
        <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-white truncate">
                {current.order_id}
              </div>
              <div className="text-[11px] text-stone-400 truncate">
                {current.restaurant_name} · ₹{current.total_amount}
              </div>
            </div>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wide uppercase border ${
                current.status === 'DELIVERED'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : current.status === 'CANCELLED'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                    : 'bg-orange-500/20 text-orange-300 border-orange-400/40'
              }`}
            >
              {current.status?.replaceAll('_', ' ')}
            </span>
          </div>

          {current.status === 'CANCELLED' ? (
            <div className="flex items-center gap-2 text-xs text-rose-300 font-medium py-1">
              <CircleX className="h-4 w-4" /> This order was cancelled.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Smooth animated progress bar */}
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-400 transition-all duration-700 ease-out"
                  style={{ width: `${Math.max(progressPct, 8)}%` }}
                />
              </div>

              {/* Stage timeline */}
              <div className="space-y-2">
                {STAGES.map((stage, idx) => {
                  const Icon = stage.icon
                  const done = stageIdx >= idx
                  const active = stageIdx === idx && current.status !== 'DELIVERED'
                  return (
                    <div
                      key={stage.key}
                      className={`flex items-center gap-2.5 text-xs transition-colors duration-300 ${
                        done ? 'text-stone-100 font-medium' : 'text-stone-500'
                      }`}
                    >
                      <div className="relative flex h-6 w-6 items-center justify-center shrink-0">
                        {active && (
                          <span className="anim-radar absolute inset-0 rounded-full bg-orange-400/50" />
                        )}
                        <span
                          className={`relative flex h-6 w-6 items-center justify-center rounded-full border transition-all duration-300 ${
                            active
                              ? 'bg-orange-500 border-orange-300 text-white shadow-[0_0_16px_rgba(249,115,22,0.75)]'
                              : done
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                                : 'bg-white/[0.04] border-white/10 text-stone-500'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                        </span>
                      </div>
                      <span>{stage.label}</span>
                      {active && (
                        <span className="ml-auto text-[10px] font-semibold text-orange-300 animate-pulse">
                          LIVE
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {streamError && <p className="text-[11px] text-rose-300">{streamError}</p>}

          {canCancel && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onCancelOrder(current.order_id)}
              className="w-full rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 py-1.5 text-xs font-semibold transition disabled:opacity-40 cursor-pointer"
            >
              Cancel Order
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs text-stone-400">
          Place an order or select one below to watch live SSE status transitions.
        </p>
      )}

      {orders.length > 0 && (
        <div className="space-y-2">
          <div className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
            Recent Orders
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {orders.map((o) => {
              const selected = o.order_id === activeOrderId
              return (
                <button
                  key={o.order_id}
                  type="button"
                  onClick={() => onSelectOrder(o.order_id)}
                  className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                    selected
                      ? 'border-orange-400/50 bg-orange-500/15 shadow-[0_0_16px_-6px_rgba(249,115,22,0.5)]'
                      : 'border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold text-stone-100">
                    <span className="font-mono text-[11px]">{o.order_id}</span>
                    <span className="font-mono">₹{o.total_amount}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-400 mt-0.5">
                    <span className="truncate pr-2">{o.restaurant_name}</span>
                    <span className="shrink-0 uppercase text-[10px]">{o.status}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}