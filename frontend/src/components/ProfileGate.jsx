import { useState } from 'react'
import { ArrowRight, Check, Home, MapPin, ShieldCheck, Utensils, Zap } from 'lucide-react'
import BrandLogo from './BrandLogo'
import FoodBackdrop from './FoodBackdrop'
import { apiUrl } from '../lib/api'

const COMMON_ALLERGENS = ['peanut', 'dairy', 'gluten', 'shellfish', 'soy', 'tree_nut', 'egg']
const DIET_OPTIONS = [
  { value: 'veg', label: 'Veg', dot: 'bg-emerald-400' },
  { value: 'nonveg', label: 'Non-Veg', dot: 'bg-rose-400' },
  { value: 'jain', label: 'Jain', dot: 'bg-amber-300' },
  { value: 'vegan', label: 'Vegan', dot: 'bg-lime-400' },
]
const BUDGET_PRESETS = ['300', '500', '1000', '2500']

// Maps multi-select choices to a single backend-compatible diet string
// so /api/eval/token keeps working without validation errors.
function resolveBackendDiet(selected) {
  if (selected.includes('nonveg')) return 'nonveg'
  if (selected.includes('veg')) return 'veg'
  if (selected.includes('jain')) return 'jain'
  return 'vegan'
}

export default function ProfileGate({ onAuthenticated, initialError = '' }) {
  const [city, setCity] = useState('Bengaluru')
  const [address, setAddress] = useState('')
  const [diets, setDiets] = useState(['veg'])
  const [allergens, setAllergens] = useState(['peanut'])
  const [customAllergen, setCustomAllergen] = useState('')
  const [budget, setBudget] = useState('500')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(initialError)

  const toggleDiet = (value) => {
    setDiets((prev) => {
      if (prev.includes(value)) {
        // Keep at least one diet preference selected
        if (prev.length === 1) return prev
        return prev.filter((d) => d !== value)
      }
      return [...prev, value]
    })
  }

  const toggleAllergen = (item) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const extra = customAllergen
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    const mergedAllergens = Array.from(new Set([...allergens, ...extra]))
    const primaryDiet = resolveBackendDiet(diets)

    const apiPayload = {
      city: city.trim() || 'Bengaluru',
      diet: primaryDiet,
      allergens: mergedAllergens,
      budget: Math.max(100, Number(budget) || 500),
    }

    try {
      const res = await fetch(apiUrl('/api/eval/token'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      })
      if (!res.ok) {
        throw new Error('Could not start your session.')
      }
      const data = await res.json()
      if (!data.token) {
        throw new Error('Could not start your session.')
      }

      // Apply custom delivery address via authenticated REST endpoint (if provided)
      let resolvedAddress = ''
      const customAddr = address.trim()
      if (customAddr.length >= 5) {
        const addrRes = await fetch(apiUrl('/api/profile/address'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify({ address: customAddr }),
        })
        if (addrRes.ok) {
          const addrData = await addrRes.json()
          resolvedAddress = addrData.address || customAddr
        }
      } else {
        const profRes = await fetch(apiUrl('/api/profile'), {
          headers: { Authorization: `Bearer ${data.token}` },
        }).catch(() => null)
        if (profRes?.ok) {
          const profData = await profRes.json()
          resolvedAddress = profData.address || ''
        }
      }

      onAuthenticated({
        token: data.token,
        profile: { ...apiPayload, diets, address: resolvedAddress },
      })
    } catch {
      setError('Could not connect right now. Please make sure the server is running and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Ambient glow + subtle floating food pieces */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="anim-blob-1 absolute -top-24 -left-24 h-80 w-80 rounded-full bg-orange-600/25 blur-[90px]" />
        <div className="anim-blob-2 absolute top-1/3 -right-28 h-96 w-96 rounded-full bg-rose-600/20 blur-[100px]" />
        <div className="anim-blob-3 absolute -bottom-24 left-1/3 h-80 w-80 rounded-full bg-amber-500/20 blur-[90px]" />
        <div className="ambient-grid absolute inset-0" />
      </div>
      <FoodBackdrop />

      <div className="relative z-10 w-full max-w-4xl grid lg:grid-cols-[1.05fr_1fr] gap-6 items-center">
        {/* Left brand showcase */}
        <div className="anim-card-rise text-center lg:text-left px-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-[11px] font-semibold text-orange-300 mb-5">
            <Zap className="h-3 w-3" /> MCP-Powered AI Concierge
          </div>

          <div className="flex flex-col lg:flex-row items-center lg:items-start gap-4 mb-5">
            <div className="anim-float relative shrink-0">
              <BrandLogo size="xl" />
              <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-emerald-400 ring-4 ring-[#0c0a09]" />
            </div>
            <div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
                <span className="text-white">Twiggy </span>
                <span className="gradient-text-warm">Genie</span>
              </h1>
              <p className="text-sm sm:text-base text-stone-400 mt-2 max-w-md mx-auto lg:mx-0">
                Crave it in plain English or Hinglish. Genie filters every dish in code, delivers to your verified address, and tracks live.
              </p>
            </div>
          </div>

          <div className="hidden sm:flex flex-wrap justify-center lg:justify-start gap-2.5 mt-6">
            <span className="glass-soft inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-stone-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Hard allergen guardrails
            </span>
            <span className="glass-soft inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-stone-300">
              <Utensils className="h-3.5 w-3.5 text-orange-400" /> 8 live MCP tools
            </span>
            <span className="glass-soft inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-stone-300">
              <Zap className="h-3.5 w-3.5 text-amber-300" /> Real-time SSE stream
            </span>
          </div>
        </div>

        {/* Right glass form card */}
        <div
          className="anim-card-rise glass-panel rounded-3xl p-6 sm:p-7"
          style={{ animationDelay: '100ms' }}
        >
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">Customize Dining Profile</h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Set your diet, safety filters, and delivery address before launching chat.
            </p>
          </div>

          {error && (
            <div className="anim-guardrail mb-4 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* City */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-300 mb-1.5">
                <MapPin className="h-3.5 w-3.5 text-orange-400" /> Delivery City
              </label>
              <input
                type="text"
                list="twiggy-cities"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/25 transition"
                placeholder="Bengaluru"
                required
              />
              <datalist id="twiggy-cities">
                <option value="Bengaluru" />
                <option value="Mumbai" />
                <option value="Delhi" />
                <option value="Hyderabad" />
                <option value="Kolkata" />
                <option value="Chennai" />
                <option value="Pune" />
              </datalist>
            </div>

            {/* Custom Delivery Address */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-300 mb-1.5">
                <Home className="h-3.5 w-3.5 text-amber-400" /> Delivery Address
                <span className="text-[10px] font-normal text-stone-500">(optional — editable anytime)</span>
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Flat / Street / Landmark, Area, PIN"
                className="w-full rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/25 transition"
              />
            </div>

            {/* Multi-select Diet pills */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-300 mb-1.5">
                <Utensils className="h-3.5 w-3.5 text-orange-400" /> Diet Preference
                <span className="text-[10px] font-normal text-stone-500">(pick 1 or more)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {DIET_OPTIONS.map((opt) => {
                  const active = diets.includes(opt.value)
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleDiet(opt.value)}
                      aria-pressed={active}
                      className={`flex-1 min-w-fit whitespace-nowrap flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold border transition cursor-pointer active:scale-95 ${
                        active
                          ? 'bg-orange-500/20 border-orange-400/70 text-orange-100 shadow-[0_0_16px_-4px_rgba(249,115,22,0.5)]'
                          : 'bg-white/[0.03] border-white/10 text-stone-400 hover:bg-white/[0.07] hover:text-stone-200'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full shrink-0 ${opt.dot}`} />
                      <span>{opt.label}</span>
                      {active && <Check className="h-3 w-3 text-orange-300 shrink-0" />}
                    </button>
                  )
                })}
              </div>
              {diets.length > 1 && (
                <p className="mt-1.5 text-[10px] text-stone-400">
                  Selected:{' '}
                  {diets
                    .map((d) => DIET_OPTIONS.find((o) => o.value === d)?.label || d)
                    .join(', ')}
                </p>
              )}
            </div>

            {/* Allergens */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-300 mb-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Allergens Blocked in Code
              </label>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_ALLERGENS.map((item) => {
                  const active = allergens.includes(item)
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAllergen(item)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer active:scale-95 ${
                        active
                          ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 shadow-[0_0_12px_-3px_rgba(244,63,94,0.45)]'
                          : 'bg-white/[0.03] text-stone-400 border-white/10 hover:bg-white/[0.08] hover:text-stone-200'
                      }`}
                    >
                      {active ? `✕ ${item}` : item}
                    </button>
                  )
                })}
              </div>
              <input
                type="text"
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                placeholder="Custom allergens (comma-separated)"
                className="mt-2 w-full rounded-xl bg-black/35 border border-white/10 px-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-orange-500/70 transition"
              />
            </div>

            {/* Budget + presets */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-stone-300">Default Budget (₹)</label>
                <div className="flex gap-1">
                  {BUDGET_PRESETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setBudget(val)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                        budget === val
                          ? 'bg-orange-500/25 text-orange-200 border border-orange-400/50'
                          : 'bg-white/5 text-stone-400 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      ₹{val}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                min="100"
                step="50"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded-xl bg-black/35 border border-white/10 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/25 transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-saffron w-full rounded-xl py-3 text-sm font-bold text-white flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  Starting session…
                </>
              ) : (
                <>
                  Launch Genie Chat <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}