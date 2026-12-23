import { useState } from 'react'

const FOOD_CDN = 'https://cdn.jsdelivr.net/gh/shuding/fluentui-emoji-unicode/assets'

const BACKDROP_PIECES = [
  { code: '1f355', emoji: '🍕', label: 'Pizza', top: '9%', left: '3%', size: 46, rotate: -16, delay: '0s', dur: '15s', op: 0.24 },
  { code: '1f35b', emoji: '🍛', label: 'Curry', top: '24%', left: '1.5%', size: 42, rotate: 12, delay: '-4s', dur: '18s', op: 0.2 },
  { code: '1f95f', emoji: '🥟', label: 'Dumpling', top: '52%', left: '2.5%', size: 38, rotate: -10, delay: '-7s', dur: '16s', op: 0.22 },
  { code: '1f35c', emoji: '🍜', label: 'Noodles', top: '76%', left: '4%', size: 48, rotate: 14, delay: '-2s', dur: '20s', op: 0.22 },
  { code: '1fad3', emoji: '🫓', label: 'Flatbread', top: '87%', left: '21%', size: 36, rotate: -14, delay: '-9s', dur: '19s', op: 0.16 },
  { code: '1f354', emoji: '🍔', label: 'Burger', top: '11%', right: '3.5%', size: 44, rotate: 15, delay: '-3s', dur: '17s', op: 0.24 },
  { code: '1f958', emoji: '🥘', label: 'Kadai', top: '34%', right: '1.5%', size: 42, rotate: -12, delay: '-8s', dur: '21s', op: 0.2 },
  { code: '1f32e', emoji: '🌮', label: 'Taco', top: '60%', right: '2.5%', size: 40, rotate: 16, delay: '-5s', dur: '16s', op: 0.22 },
  { code: '1f35f', emoji: '🍟', label: 'Fries', top: '81%', right: '4%', size: 44, rotate: -15, delay: '-1s', dur: '18s', op: 0.22 },
  { code: '1f369', emoji: '🍩', label: 'Donut', top: '6%', left: '42%', size: 34, rotate: 18, delay: '-6s', dur: '22s', op: 0.15 },
  { code: '1f957', emoji: '🥗', label: 'Salad', top: '90%', right: '32%', size: 36, rotate: -8, delay: '-10s', dur: '19s', op: 0.15 },
  { code: '1f32f', emoji: '🌯', label: 'Roll', top: '18%', right: '23%', size: 32, rotate: -20, delay: '-11s', dur: '23s', op: 0.14 },
  { code: '1f9c1', emoji: '🧁', label: 'Cupcake', top: '72%', left: '28%', size: 32, rotate: 10, delay: '-3s', dur: '21s', op: 0.14 },
  { code: '2615', emoji: '☕', label: 'Chai', top: '42%', left: '34%', size: 30, rotate: -12, delay: '-5s', dur: '24s', op: 0.12 },
]

function FoodIcon({ code, emoji, label, size }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span
        role="img"
        aria-label={label}
        style={{ fontSize: `${Math.round(size * 0.72)}px`, lineHeight: 1 }}
        className="select-none"
      >
        {emoji}
      </span>
    )
  }

  return (
    <img
      src={`${FOOD_CDN}/${code}_3d.png`}
      alt=""
      aria-hidden="true"
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      style={{ width: `${size}px`, height: `${size}px` }}
      className="object-contain select-none drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]"
    />
  )
}

export function getDishIconMeta(dishName = '') {
  const n = dishName.toLowerCase()
  if (/paneer|kadai|masala|curry|korma|makhani|butter|gravy|chole|rajma|dal|tikka/.test(n)) {
    return { code: '1f958', emoji: '🥘', label: 'Curry' }
  }
  if (/paratha|roti|naan|bhature|kulcha|chapati|dosa|uttapam|idli|poori/.test(n)) {
    return { code: '1fad3', emoji: '🫓', label: 'Flatbread' }
  }
  if (/biryani|pulao|rice|khichdi|jeera/.test(n)) {
    return { code: '1f35a', emoji: '🍚', label: 'Rice' }
  }
  if (/noodle|ramen|chow|hakka|maggi|pasta|spaghetti/.test(n)) {
    return { code: '1f35c', emoji: '🍜', label: 'Noodles' }
  }
  if (/momo|dumpling|dimsum|wonton/.test(n)) {
    return { code: '1f95f', emoji: '🥟', label: 'Dumpling' }
  }
  if (/pizza|margherita/.test(n)) {
    return { code: '1f355', emoji: '🍕', label: 'Pizza' }
  }
  if (/burger|slider|pav/.test(n)) {
    return { code: '1f354', emoji: '🍔', label: 'Burger' }
  }
  if (/roll|wrap|kathi|shawarma|burrito|frankie/.test(n)) {
    return { code: '1f32f', emoji: '🌯', label: 'Roll' }
  }
  if (/taco|nacho/.test(n)) {
    return { code: '1f32e', emoji: '🌮', label: 'Taco' }
  }
  if (/fries|peri|finger/.test(n)) {
    return { code: '1f35f', emoji: '🍟', label: 'Fries' }
  }
  if (/chaat|salad|bhel|papdi|bowl/.test(n)) {
    return { code: '1f957', emoji: '🥗', label: 'Salad' }
  }
  if (/cake|pastry|brownie|cupcake|muffin/.test(n)) {
    return { code: '1f9c1', emoji: '🧁', label: 'Dessert' }
  }
  if (/donut|doughnut|jamun|halwa|jalebi|sweet|laddu|kheer|ice/.test(n)) {
    return { code: '1f369', emoji: '🍩', label: 'Sweet' }
  }
  if (/chai|coffee|tea|latte|lassi|shake|drink/.test(n)) {
    return { code: '2615', emoji: '☕', label: 'Beverage' }
  }
  if (/soup|stew|sambar|rasam/.test(n)) {
    return { code: '1f372', emoji: '🍲', label: 'Bowl' }
  }
  return { code: '1f35b', emoji: '🍛', label: 'Dish' }
}

export function DishThumb({ name }) {
  const meta = getDishIconMeta(name)
  return (
    <span className="h-7 w-7 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0">
      <FoodIcon code={meta.code} emoji={meta.emoji} label={meta.label} size={20} />
    </span>
  )
}

export default function FoodBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      {BACKDROP_PIECES.map((piece, i) => (
        <div
          key={`${piece.code}-${i}`}
          className="anim-food-drift absolute flex items-center justify-center rounded-2xl bg-white/[0.025] border border-white/[0.045]"
          style={{
            top: piece.top,
            left: piece.left,
            right: piece.right,
            width: `${piece.size + 18}px`,
            height: `${piece.size + 18}px`,
            opacity: piece.op,
            '--base-rot': `${piece.rotate}deg`,
            animationDuration: piece.dur,
            animationDelay: piece.delay,
          }}
        >
          <FoodIcon
            code={piece.code}
            emoji={piece.emoji}
            label={piece.label}
            size={piece.size}
          />
        </div>
      ))}
    </div>
  )
}