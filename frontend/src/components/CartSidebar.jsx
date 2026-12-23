import { Clock, KeyRound, ShoppingBag, Trash2, TriangleAlert } from 'lucide-react'

function DietMark({ vegType }) {
  const isVeg = vegType === 'veg'
  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
        isVeg ? 'border-emerald-400/80' : 'border-rose-400/80'
      }`}
      title={isVeg ? 'Vegetarian' : 'Non-Veg'}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-emerald-400' : 'bg-rose-400'}`}
      />
    </span>
  )
}

export default function CartSidebar({ cart, pendingPreview, disabled, onSendPrompt }) {
  const items = cart?.items || []
  const hasItems = items.length > 0

  return (
    <div className="anim-card-rise glass-panel rounded-2xl p-4">
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center">
            <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
          </div>
          <h2 className="text-sm font-bold text-white">Your Cart</h2>
        </div>
        {hasItems && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSendPrompt('Please remove everything from my cart.')}
            className="text-xs text-stone-400 hover:text-rose-400 flex items-center gap-1 disabled:opacity-40 transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>

      {!hasItems ? (
        <div className="rounded-xl bg-white/[0.02] border border-dashed border-white/15 p-5 text-center">
          <ShoppingBag className="h-7 w-7 text-stone-600 mx-auto mb-2" />
          <p className="text-xs text-stone-400 leading-relaxed">
            Cart is empty. Ask Genie to add safe dishes or{' '}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSendPrompt('Show my cart')}
              className="text-orange-400 hover:text-orange-300 underline underline-offset-2 cursor-pointer"
            >
              sync cart
            </button>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {cart.restaurant && (
            <div className="flex items-center justify-between text-xs border-b border-white/[0.08] pb-2.5">
              <span className="font-semibold text-stone-100 truncate pr-2">
                {cart.restaurant.name}
              </span>
              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-stone-300">
                <Clock className="h-3 w-3 text-orange-400" /> {cart.estimated_eta_minutes}m
              </span>
            </div>
          )}

          <ul className="space-y-2.5">
            {items.map((it, idx) => (
              <li
                key={it.dish_id}
                className="anim-cart-in flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 text-xs"
                style={{ animationDelay: `${idx * 40}ms` }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <DietMark vegType={it.veg_type} />
                    <span className="font-medium text-stone-100 truncate">{it.name}</span>
                  </div>
                  <div className="text-[11px] text-stone-400 pl-[22px] mt-0.5">
                    {it.quantity} × ₹{it.unit_price}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-white font-mono">₹{it.subtotal}</span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onSendPrompt(`Remove ${it.name} (${it.dish_id}) from my cart`)}
                    className="text-stone-500 hover:text-rose-400 transition disabled:opacity-40 cursor-pointer"
                    title="Remove item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-t border-white/[0.08] pt-3 flex items-center justify-between">
            <span className="text-xs font-medium text-stone-400">Order Total</span>
            <span className="text-lg font-extrabold text-white font-mono">
              ₹{cart.total_amount}
            </span>
          </div>

          {cart.requires_high_value_confirm && (
            <div className="anim-guardrail rounded-xl bg-amber-500/15 border border-amber-400/40 p-2.5 text-xs text-amber-200 flex items-start gap-2">
              <TriangleAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>Exceeds ₹2,000 — requires explicit second confirmation.</span>
            </div>
          )}

          {!cart.requires_high_value_confirm && cart.exceeds_default_budget && (
            <div className="rounded-xl bg-orange-500/10 border border-orange-400/25 px-3 py-2 text-[11px] text-orange-200">
              Above your default profile budget.
            </div>
          )}

          {pendingPreview ? (
            <div className="anim-trace-pop rounded-xl border border-orange-400/40 bg-orange-500/10 p-3 space-y-2.5 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-orange-200">
                <KeyRound className="h-3.5 w-3.5 text-orange-400" />
                <code className="font-mono text-[11px]">{pendingPreview.confirmation_id}</code>
              </div>
              {pendingPreview.delivery_address && (
                <p className="text-[11px] text-stone-300 leading-snug">
                  Deliver to: {pendingPreview.delivery_address}
                </p>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSendPrompt(
                    pendingPreview.requires_high_value_confirm
                      ? `Yes, I explicitly confirm this high-value order (${pendingPreview.confirmation_id}). Please place it.`
                      : `Yes, please place the order (${pendingPreview.confirmation_id}).`
                  )
                }
                className={`w-full rounded-xl py-2.5 font-bold text-white transition disabled:opacity-50 cursor-pointer ${
                  pendingPreview.requires_high_value_confirm
                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 shadow-[0_0_24px_-6px_rgba(245,158,11,0.65)] hover:brightness-110'
                    : 'btn-saffron'
                }`}
              >
                {pendingPreview.requires_high_value_confirm
                  ? 'Confirm High-Value Order'
                  : 'Confirm & Place Order'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSendPrompt('Preview my order')}
              className="w-full rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 disabled:opacity-50 text-white py-2.5 text-xs font-bold transition active:scale-[0.98] cursor-pointer"
            >
              Preview Order
            </button>
          )}
        </div>
      )}
    </div>
  )
}