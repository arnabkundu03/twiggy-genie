import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Clock,
  Flame,
  LogOut,
  MapPin,
  Pencil,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react'
import BrandLogo from './components/BrandLogo'
import CartSidebar from './components/CartSidebar'
import FoodBackdrop from './components/FoodBackdrop'
import MessageContent from './components/MessageContent'
import OrderTracker from './components/OrderTracker'
import ProfileGate from './components/ProfileGate'
import ToolTrace from './components/ToolTrace'
import { readSseStream } from './lib/sse'
import { apiUrl } from './lib/api'

const STORAGE_KEY = 'twiggy_genie_active_v2'
const LEGACY_STORAGE_KEY = 'twiggy_genie_session_v1'
const FINISHED_STATUSES = ['DELIVERED', 'CANCELLED']

const QUICK_PROMPTS = [
  {
    title: 'Spicy under ₹300',
    subtitle: 'Safe dishes matched to your profile',
    prompt: 'Order something spicy under ₹300',
    icon: Flame,
    accent: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
  },
  {
    title: 'My usual order',
    subtitle: 'Uses your past order memory',
    prompt: 'Suggest my usual order',
    icon: Sparkles,
    accent: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  },
  {
    title: 'Fastest safe picks',
    subtitle: 'Filter by shortest ETA & diet',
    prompt: 'What safe vegetarian dishes are fastest?',
    icon: Clock,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
  },
  {
    title: 'Surprise me',
    subtitle: 'Watch Genie clarify smartly',
    prompt: 'Something nice',
    icon: Zap,
    accent: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
  },
]

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
}

function loadSavedState() {
  try {
    // Clean up old v1 key so stale sessions don't skip the front page
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.session?.token || !parsed?.session?.profile) return null
    return {
      session: parsed.session,
      messages: Array.isArray(parsed.messages)
        ? parsed.messages.map((m) => ({ ...m, isStreaming: false }))
        : [],
      cart: parsed.cart ?? null,
      pendingPreview: parsed.pendingPreview ?? null,
      activeOrderId: parsed.activeOrderId ?? null,
    }
  } catch {
    return null
  }
}

export default function App() {
  const [initialState] = useState(() => loadSavedState())

  const [session, setSession] = useState(() => initialState?.session ?? null)
  const [authError, setAuthError] = useState('')
  const [messages, setMessages] = useState(() => initialState?.messages ?? [])
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [cart, setCart] = useState(() => initialState?.cart ?? null)
  const [pendingPreview, setPendingPreview] = useState(() => initialState?.pendingPreview ?? null)
  const [orders, setOrders] = useState([])
  const [activeOrderId, setActiveOrderId] = useState(() => initialState?.activeOrderId ?? null)
  const [isOrderFinished, setIsOrderFinished] = useState(false)
  const [mobileTab, setMobileTab] = useState('chat')
  const [hasNewOrderDot, setHasNewOrderDot] = useState(false)

  // Multi-item dish selection state
  const [selectedDishes, setSelectedDishes] = useState({})

  // Editable verified delivery address modal state
  const [addressOpen, setAddressOpen] = useState(false)
  const [addressDraft, setAddressDraft] = useState('')
  const [addressSaving, setAddressSaving] = useState(false)
  const [addressError, setAddressError] = useState('')
  const [toast, setToast] = useState('')

  const messagesEndRef = useRef(null)
  const chatAbortRef = useRef(null)
  const resumedCheckRef = useRef(Boolean(initialState?.activeOrderId))

  // Refs avoid stale closures in SSE / async order callbacks
  const activeOrderIdRef = useRef(activeOrderId)
  const cartRef = useRef(cart)
  const ordersRef = useRef(orders)

  useEffect(() => {
    activeOrderIdRef.current = activeOrderId
  }, [activeOrderId])

  useEffect(() => {
    cartRef.current = cart
  }, [cart])

  useEffect(() => {
    ordersRef.current = orders
  }, [orders])

  const showToast = useCallback((msg) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 2800)
  }, [])

  const clearSession = useCallback((reason = '') => {
    chatAbortRef.current?.abort()
    try {
      localStorage.removeItem(STORAGE_KEY)
      localStorage.removeItem(LEGACY_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
    resumedCheckRef.current = false
    setSession(null)
    setAuthError(reason)
    setMessages([])
    setCart(null)
    setPendingPreview(null)
    setOrders([])
    setActiveOrderId(null)
    setIsOrderFinished(false)
    setHasNewOrderDot(false)
    setSelectedDishes({})
    setIsStreaming(false)
    setAddressOpen(false)
  }, [])

  const handleUnauthorized = useCallback(() => {
    clearSession('Session expired — please start a fresh session.')
  }, [clearSession])

  // Persist ONLY while an order journey is actively in progress;
  // remove immediately once idle or once delivery finishes.
  useEffect(() => {
    try {
      if (!session || isOrderFinished) {
        localStorage.removeItem(STORAGE_KEY)
        return
      }
      const hasActiveProgress =
        messages.length > 0 ||
        Boolean(cart?.items?.length) ||
        Boolean(pendingPreview) ||
        Boolean(activeOrderId)

      if (!hasActiveProgress) {
        localStorage.removeItem(STORAGE_KEY)
        return
      }

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          session,
          messages: messages.map((m) => ({ ...m, isStreaming: false })),
          cart,
          pendingPreview,
          activeOrderId,
        })
      )
    } catch {
      // Ignore quota / private-mode storage errors
    }
  }, [session, messages, cart, pendingPreview, activeOrderId, isOrderFinished])

  // Sync verified profile address from DB on load
  useEffect(() => {
    if (!session?.token) return
    let active = true
    fetch(apiUrl('/api/profile'), {
      headers: { Authorization: `Bearer ${session.token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.address) return
        setSession((prev) => {
          if (!prev || prev.profile.address === data.address) return prev
          return { ...prev, profile: { ...prev.profile, address: data.address } }
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [session?.token])

  const loadOrders = useCallback(async () => {
    if (!session?.token) return
    try {
      const res = await fetch(apiUrl('/api/orders'), {
        headers: { Authorization: `Bearer ${session.token}` },
      })
      if (res.status === 401) {
        handleUnauthorized()
        return
      }
      if (!res.ok) return
      const data = await res.json()
      const list = Array.isArray(data) ? data : []

      // If the user closed the app mid-delivery and reopened after completion,
      // clear the finished session and land cleanly on the front page.
      if (resumedCheckRef.current) {
        resumedCheckRef.current = false
        const savedOrder = list.find((o) => o.order_id === activeOrderIdRef.current)
        const savedDone = savedOrder && FINISHED_STATUSES.includes(savedOrder.status)
        const hasOtherActive = list.some((o) => !FINISHED_STATUSES.includes(o.status))
        const hasCartItems = Boolean(cartRef.current?.items?.length)
        if (savedDone && !hasOtherActive && !hasCartItems) {
          clearSession('')
          return
        }
      }

      setOrders(list)
    } catch {
      // Ignore transient refresh failures
    }
  }, [session?.token, handleUnauthorized, clearSession])

  useEffect(() => {
    loadOrders()
  }, [loadOrders])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleAuthenticated = (newSession) => {
    resumedCheckRef.current = false
    setAuthError('')
    setMessages([])
    setCart(null)
    setPendingPreview(null)
    setOrders([])
    setActiveOrderId(null)
    setIsOrderFinished(false)
    setSelectedDishes({})
    setSession(newSession)
    setMobileTab('chat')
  }

  const openAddressModal = () => {
    setAddressDraft(session?.profile?.address || '')
    setAddressError('')
    setAddressOpen(true)
  }

  const saveDeliveryAddress = async (e) => {
    e.preventDefault()
    const cleaned = addressDraft.trim()
    if (cleaned.length < 5) {
      setAddressError('Please enter a full address (at least 5 characters).')
      return
    }
    setAddressSaving(true)
    setAddressError('')
    try {
      const res = await fetch(apiUrl('/api/profile/address'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ address: cleaned }),
      })
      if (res.status === 401) {
        handleUnauthorized()
        return
      }
      if (!res.ok) {
        throw new Error('Could not save that address right now. Please try again.')
      }
      const data = await res.json()
      setSession((prev) => ({ ...prev, profile: { ...prev.profile, address: data.address } }))
      setPendingPreview(null)
      setAddressOpen(false)
      showToast('Delivery address updated!')
    } catch {
      setAddressError('Could not save that address right now. Please try again.')
    } finally {
      setAddressSaving(false)
    }
  }

  const handleOrderStatusUpdate = useCallback((updated) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.order_id === updated.order_id ? { ...o, status: updated.status } : o
      )
    )

    // Keep the DELIVERED / CANCELLED receipt visible now,
    // but clear saved storage so next refresh/reopen opens Page 1.
    if (
      updated.order_id === activeOrderIdRef.current &&
      FINISHED_STATUSES.includes(updated.status)
    ) {
      const hasOtherActive = ordersRef.current.some(
        (o) =>
          o.order_id !== updated.order_id &&
          !FINISHED_STATUSES.includes(o.status)
      )
      const hasCartItems = Boolean(cartRef.current?.items?.length)
      if (!hasOtherActive && !hasCartItems) {
        setIsOrderFinished(true)
        try {
          localStorage.removeItem(STORAGE_KEY)
        } catch {
          // Ignore storage errors
        }
      }
    }
  }, [])

  const handleSelectOrder = useCallback((orderId) => {
    setActiveOrderId(orderId)
    const chosen = ordersRef.current.find((o) => o.order_id === orderId)
    if (chosen && !FINISHED_STATUSES.includes(chosen.status)) {
      setIsOrderFinished(false)
    }
  }, [])

  // Multi-item selection helpers
  const toggleDishSelect = useCallback((dish) => {
    setSelectedDishes((prev) => {
      const next = { ...prev }
      if (next[dish.key]) {
        delete next[dish.key]
      } else {
        next[dish.key] = { ...dish, qty: 1 }
      }
      return next
    })
  }, [])

  const updateDishQty = useCallback((key, delta) => {
    setSelectedDishes((prev) => {
      const item = prev[key]
      if (!item) return prev
      const newQty = item.qty + delta
      const next = { ...prev }
      if (newQty <= 0) {
        delete next[key]
      } else {
        next[key] = { ...item, qty: newQty }
      }
      return next
    })
  }, [])

  const keepOnlyRestaurant = useCallback((restName) => {
    setSelectedDishes((prev) => {
      const next = {}
      for (const [k, v] of Object.entries(prev)) {
        if ((v.restaurant || 'menu') === restName) next[k] = v
      }
      return next
    })
  }, [])

  const selectedList = useMemo(() => Object.values(selectedDishes), [selectedDishes])
  const selectedQtyTotal = useMemo(
    () => selectedList.reduce((sum, it) => sum + it.qty, 0),
    [selectedList]
  )
  const selectedPriceTotal = useMemo(
    () => selectedList.reduce((sum, it) => sum + (it.price || 0) * it.qty, 0),
    [selectedList]
  )
  const selectedRestaurants = useMemo(
    () => Array.from(new Set(selectedList.map((it) => it.restaurant).filter(Boolean))),
    [selectedList]
  )
  const hasMultipleRestaurants = selectedRestaurants.length > 1

  const sendMessage = async (rawText) => {
    const text = rawText.trim()
    if (!text || isStreaming || !session?.token) return

    const userMsg = { id: makeId(), role: 'user', content: text }
    const assistantId = makeId()
    const assistantPlaceholder = {
      id: assistantId,
      role: 'assistant',
      content: '',
      traces: [],
      isStreaming: true,
      error: null,
    }

    const apiHistory = [
      ...messages
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && !m.error)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: text },
    ]

    setInput('')
    setMobileTab('chat')
    setIsStreaming(true)
    setMessages((prev) => [...prev, userMsg, assistantPlaceholder])

    const controller = new AbortController()
    chatAbortRef.current = controller

    const updateAssistant = (updater) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? updater(m) : m))
      )
    }

    try {
      const res = await fetch(apiUrl('/api/chat'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ messages: apiHistory }),
        signal: controller.signal,
      })

      if (res.status === 401) {
        handleUnauthorized()
        return
      }

      await readSseStream(
        res,
        (event, data) => {
          if (event === 'tool_call') {
            updateAssistant((m) => ({
              ...m,
              traces: [
                ...m.traces,
                { name: data.name, args: data.args, result: null, blocked: false, status: 'running' },
              ],
            }))
          } else if (event === 'tool_result') {
            updateAssistant((m) => {
              const nextTraces = [...m.traces]
              const matchIdx = nextTraces.findLastIndex(
                (t) => t.name === data.name && t.status === 'running'
              )
              if (matchIdx !== -1) {
                nextTraces[matchIdx] = {
                  ...nextTraces[matchIdx],
                  result: data.result,
                  blocked: Boolean(data.blocked),
                  status: 'done',
                }
              }
              return { ...m, traces: nextTraces }
            })
            if (data.name === 'preview_order' && data.result?.confirmation_id) {
              setIsOrderFinished(false)
              setPendingPreview(data.result)
            }
            if (data.name === 'place_order' && data.result?.order_id) {
              setPendingPreview(null)
            }
          } else if (event === 'cart_update') {
            setCart(data)
            if (data?.items?.length) {
              setIsOrderFinished(false)
            } else {
              setPendingPreview(null)
            }
          } else if (event === 'order_placed' && data.order_id) {
            setIsOrderFinished(false)
            setActiveOrderId(data.order_id)
            setHasNewOrderDot(true)
            loadOrders()
          } else if (event === 'token') {
            updateAssistant((m) => ({ ...m, content: m.content + (data.text || '') }))
          } else if (event === 'error') {
            updateAssistant((m) => ({
              ...m,
              error: 'I ran into a quick hiccup while checking that. Please try sending your message again.',
            }))
          } else if (event === 'done') {
            updateAssistant((m) => ({
              ...m,
              content: m.content || data.reply || '',
              isStreaming: false,
            }))
          }
        },
        controller.signal
      )
    } catch (err) {
      if (err.name !== 'AbortError') {
        updateAssistant((m) => ({
          ...m,
          error: 'Could not reach Genie right now. Please try again in a moment.',
          isStreaming: false,
        }))
      }
    } finally {
      updateAssistant((m) => ({ ...m, isStreaming: false }))
      setIsStreaming(false)
    }
  }

  const addSelectedToCart = () => {
    if (!selectedList.length || hasMultipleRestaurants || isStreaming) return
    const itemsText = selectedList.map((it) => `${it.qty}x ${it.name}`).join(', ')
    const restLabel = selectedRestaurants[0] ? ` from ${selectedRestaurants[0]}` : ''
    setSelectedDishes({})
    sendMessage(`Add all of these items${restLabel} to my cart: ${itemsText}`)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    sendMessage(input)
  }

  if (!session) {
    return <ProfileGate onAuthenticated={handleAuthenticated} initialError={authError} />
  }

  const cartCount = (cart?.items || []).reduce((sum, it) => sum + (it.quantity || 0), 0)

  return (
    <div className="relative h-screen flex flex-col overflow-hidden bg-[#0c0a09]">
      {/* Animated ambient backdrop + subtle food pieces */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="anim-blob-1 absolute -top-28 -left-20 h-96 w-96 rounded-full bg-orange-600/20 blur-[110px]" />
        <div className="anim-blob-2 absolute top-1/2 -right-28 h-[28rem] w-[28rem] rounded-full bg-rose-600/15 blur-[120px]" />
        <div className="anim-blob-3 absolute -bottom-28 left-1/3 h-80 w-80 rounded-full bg-amber-500/15 blur-[100px]" />
        <div className="ambient-grid absolute inset-0" />
      </div>
      <FoodBackdrop />

      {/* Header */}
      <header className="relative z-20 shrink-0 border-b border-white/[0.08] bg-[#120e0c]/80 backdrop-blur-xl px-4 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <BrandLogo size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#120e0c]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-extrabold text-white tracking-tight">Twiggy Genie</h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                  Live
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400 truncate mt-0.5">
                <span className="text-stone-200 font-medium">{session.profile.city}</span>
                <span>·</span>
                <span className="capitalize">
                  {(session.profile.diets?.length ? session.profile.diets : [session.profile.diet])
                    .map((d) => (d === 'nonveg' ? 'Non-Veg' : d))
                    .join(', ')}
                </span>
                <span>·</span>
                <span className="font-mono">₹{session.profile.budget}</span>
                {session.profile.allergens?.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/30 px-1.5 py-px text-[10px] text-rose-300 font-semibold">
                    <ShieldCheck className="h-2.5 w-2.5" />
                    No {session.profile.allergens.join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAddressModal}
              className="hidden md:inline-flex items-center gap-1.5 max-w-[230px] rounded-xl bg-white/[0.04] hover:bg-orange-500/15 border border-white/10 hover:border-orange-400/40 px-3 py-1.5 text-xs text-stone-200 transition cursor-pointer"
              title="Edit delivery address"
            >
              <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="truncate">
                {session.profile.address || 'Set delivery address'}
              </span>
              <Pencil className="h-3 w-3 text-stone-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={openAddressModal}
              className="md:hidden inline-flex items-center justify-center rounded-xl bg-white/[0.05] border border-white/10 p-2 text-amber-400 cursor-pointer"
              title="Edit delivery address"
            >
              <MapPin className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => clearSession('')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 px-3 py-1.5 text-xs font-semibold text-stone-200 transition active:scale-95 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-orange-400" />
              <span className="hidden sm:inline">Switch Profile</span>
            </button>
          </div>
        </div>
      </header>

      {/* Narrow-screen segmented tabs */}
      <nav className="relative z-20 lg:hidden shrink-0 bg-[#120e0c]/75 backdrop-blur-xl border-b border-white/[0.08] p-2">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/40 p-1 border border-white/[0.06] text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMobileTab('chat')}
            className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mobileTab === 'chat'
                ? 'bg-orange-500 text-white shadow-[0_0_18px_-4px_rgba(249,115,22,0.75)]'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Chat
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('cart')}
            className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mobileTab === 'cart'
                ? 'bg-orange-500 text-white shadow-[0_0_18px_-4px_rgba(249,115,22,0.75)]'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Cart
            {cartCount > 0 && (
              <span className="px-1.5 rounded-full bg-white/25 text-white text-[10px]">
                {cartCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab('orders')
              setHasNewOrderDot(false)
            }}
            className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mobileTab === 'orders'
                ? 'bg-orange-500 text-white shadow-[0_0_18px_-4px_rgba(249,115,22,0.75)]'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Truck className="h-3.5 w-3.5" /> Orders
            {hasNewOrderDot && (
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-h-0 max-w-7xl w-full mx-auto lg:grid lg:grid-cols-[1fr_350px] lg:gap-4 lg:p-4">
        {/* Chat Column */}
        <section
          className={`flex flex-col min-h-0 h-full lg:glass-panel lg:rounded-3xl overflow-hidden ${
            mobileTab !== 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
                <div className="anim-float relative mb-5">
                  <BrandLogo size="lg" />
                </div>
                <h2 className="anim-card-rise text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  What are you craving in{' '}
                  <span className="gradient-text-warm">{session.profile.city}</span>?
                </h2>
                <p
                  className="anim-card-rise text-xs sm:text-sm text-stone-400 mt-2 mb-7 max-w-sm"
                  style={{ animationDelay: '70ms' }}
                >
                  Ask naturally in English or Hinglish. Pick multiple dishes directly from any menu and add them together in one click.
                </p>

                <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {QUICK_PROMPTS.map((item, idx) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.prompt}
                        type="button"
                        onClick={() => sendMessage(item.prompt)}
                        style={{ animationDelay: `${120 + idx * 65}ms` }}
                        className="anim-card-rise group glass-soft hover:bg-white/[0.08] hover:border-orange-400/40 rounded-2xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 ${item.accent}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <ArrowRight className="h-4 w-4 text-stone-600 group-hover:text-orange-400 group-hover:translate-x-0.5 transition-all" />
                        </div>
                        <div className="text-sm font-bold text-stone-100 mt-2.5">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{item.subtitle}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex gap-3 ${
                    m.role === 'user' ? 'justify-end anim-msg-user' : 'justify-start anim-msg-assistant'
                  }`}
                >
                  {m.role === 'assistant' && <BrandLogo size="sm" className="mt-0.5" />}

                  <div className={`max-w-[90%] ${m.role === 'user' ? 'order-first' : 'flex-1 min-w-0 max-w-[90%]'}`}>
                    {m.role === 'assistant' && <ToolTrace traces={m.traces} />}

                    {(m.content || m.isStreaming || m.error) && (
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-gradient-to-br from-orange-500 via-orange-600 to-rose-600 text-white font-medium rounded-tr-sm shadow-[0_10px_28px_-10px_rgba(249,115,22,0.75)] whitespace-pre-wrap'
                            : 'bg-white/[0.06] border border-white/[0.08] text-stone-200 rounded-tl-sm border-l-2 border-l-orange-500/70'
                        }`}
                      >
                        {m.role === 'assistant' ? (
                          <MessageContent
                            content={m.content}
                            selectedDishes={selectedDishes}
                            onToggleDish={toggleDishSelect}
                            onChangeDishQty={updateDishQty}
                          />
                        ) : (
                          m.content
                        )}

                        {m.isStreaming && !m.content && (
                          <div className="flex items-center gap-1.5 py-1">
                            <span className="typing-dot h-2 w-2 rounded-full bg-orange-400" />
                            <span className="typing-dot h-2 w-2 rounded-full bg-amber-400" />
                            <span className="typing-dot h-2 w-2 rounded-full bg-rose-400" />
                          </div>
                        )}

                        {m.error && (
                          <div className="mt-1.5 rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 text-xs text-stone-300">
                            {m.error}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {m.role === 'user' && (
                    <div className="h-8 w-8 rounded-xl bg-white/10 border border-white/15 text-stone-200 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Multi-Item Selection Bar */}
          {selectedList.length > 0 && (
            <div className="anim-trace-pop shrink-0 border-t border-orange-400/25 bg-[#1c1410]/95 backdrop-blur-xl px-3.5 py-2.5">
              {hasMultipleRestaurants ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-amber-200">
                    Pick dishes from one restaurant at a time:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedRestaurants.map((rest) => (
                      <button
                        key={rest}
                        type="button"
                        onClick={() => keepOnlyRestaurant(rest)}
                        className="rounded-lg bg-orange-500/20 hover:bg-orange-500 border border-orange-400/40 px-2.5 py-1 text-[11px] font-semibold text-orange-100 hover:text-white transition cursor-pointer"
                      >
                        Keep {rest}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedDishes({})}
                      className="rounded-lg px-2 py-1 text-[11px] text-stone-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500 text-xs font-extrabold text-white shrink-0">
                      {selectedQtyTotal}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className="text-xs font-bold text-white truncate">
                        {selectedQtyTotal} {selectedQtyTotal === 1 ? 'item' : 'items'} selected
                        {selectedPriceTotal > 0 && (
                          <span className="ml-1.5 font-mono text-amber-300">
                            · ₹{selectedPriceTotal}
                          </span>
                        )}
                      </div>
                      {selectedRestaurants[0] && (
                        <div className="text-[10px] text-stone-400 truncate">
                          from {selectedRestaurants[0]}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDishes({})}
                      className="rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-3 py-1.5 text-xs font-semibold text-stone-300 transition cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={addSelectedToCart}
                      className="btn-saffron rounded-xl px-4 py-1.5 text-xs font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {isStreaming ? 'Wait…' : `Add ${selectedQtyTotal} to Cart`}
                      {!isStreaming && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Floating composer */}
          <form
            onSubmit={handleSubmit}
            className="shrink-0 border-t border-white/[0.08] p-3 bg-black/30 backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 rounded-2xl bg-white/[0.05] border border-white/10 focus-within:border-orange-500/60 focus-within:ring-2 focus-within:ring-orange-500/20 p-1.5 pl-4 transition">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isStreaming}
                placeholder="Ask Genie in English or Hinglish… (e.g., spicy veg under 300)"
                className="flex-1 bg-transparent py-2 text-sm text-white placeholder-stone-500 focus:outline-none disabled:opacity-60"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => chatAbortRef.current?.abort()}
                  className="rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/15 px-3.5 py-2 text-xs font-bold text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                  title="Stop generating"
                >
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-rose-400" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="btn-saffron rounded-xl px-4 py-2 text-sm font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Right Sidebar (Cart + Orders) */}
        <aside
          className={`overflow-y-auto p-3 lg:p-0 space-y-4 ${
            mobileTab === 'chat' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className={mobileTab === 'orders' ? 'hidden lg:block' : 'block'}>
            <CartSidebar
              cart={cart}
              pendingPreview={pendingPreview}
              disabled={isStreaming}
              onSendPrompt={sendMessage}
            />
          </div>
          <div className={mobileTab === 'cart' ? 'hidden lg:block' : 'block'}>
            <OrderTracker
              token={session.token}
              orders={orders}
              activeOrderId={activeOrderId}
              onSelectOrder={handleSelectOrder}
              onRefreshOrders={loadOrders}
              onOrderStatusUpdate={handleOrderStatusUpdate}
              onUnauthorized={handleUnauthorized}
              onCancelOrder={(id) => sendMessage(`Cancel order ${id}`)}
              disabled={isStreaming}
            />
          </div>
        </aside>
      </div>

      {/* Edit Delivery Address Modal */}
      {addressOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setAddressOpen(false)}
        >
          <div
            className="anim-card-rise glass-panel w-full max-w-md rounded-3xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-amber-400" />
                  Delivery Address
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Orders deliver strictly to this verified address.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddressOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {addressError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-xs text-rose-200">
                {addressError}
              </div>
            )}

            <form onSubmit={saveDeliveryAddress} className="space-y-3">
              <textarea
                rows={3}
                value={addressDraft}
                onChange={(e) => setAddressDraft(e.target.value)}
                placeholder="e.g., Flat 4B, 18 Park Street, Near Metro Gate 2, Kolkata 700016"
                className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/25 resize-none"
                autoFocus
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddressOpen(false)}
                  className="rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 px-4 py-2 text-xs font-semibold text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addressSaving}
                  className="btn-saffron rounded-xl px-4 py-2 text-xs font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  {addressSaving ? 'Saving…' : 'Save Address'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="anim-trace-pop fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-emerald-500/20 border border-emerald-400/40 backdrop-blur-xl px-4 py-2 text-xs font-semibold text-emerald-200 shadow-lg flex items-center gap-1.5">
          <Check className="h-3.5 w-3.5" /> {toast}
        </div>
      )}
    </div>
  )
}