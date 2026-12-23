export default function BrandLogo({ size = 'md', className = '' }) {
  const sizes = {
    sm: { box: 'h-8 w-8 rounded-xl', svg: 'h-5 w-5', shadow: 'shadow-[0_0_16px_-4px_rgba(249,115,22,0.65)]' },
    md: { box: 'h-9 w-9 rounded-xl', svg: 'h-6 w-6', shadow: 'shadow-[0_0_20px_-4px_rgba(249,115,22,0.75)]' },
    lg: { box: 'h-16 w-16 rounded-2xl', svg: 'h-10 w-10', shadow: 'shadow-[0_0_45px_-6px_rgba(249,115,22,0.75)]' },
    xl: { box: 'h-16 w-16 rounded-2xl', svg: 'h-11 w-11', shadow: 'shadow-[0_0_45px_-4px_rgba(249,115,22,0.8)]' },
  }
  const s = sizes[size] || sizes.md

  return (
    <div
      className={`${s.box} ${s.shadow} bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 flex items-center justify-center shrink-0 ring-1 ring-white/20 ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={s.svg}
        aria-hidden="true"
      >
        {/* Chef Hat Crown */}
        <circle cx="22" cy="29" r="9.5" fill="#ffffff" />
        <circle cx="32" cy="21" r="12" fill="#ffffff" />
        <circle cx="42" cy="29" r="9.5" fill="#ffffff" />
        <polygon points="18,30 46,30 43.5,42.5 20.5,42.5" fill="#ffffff" />
        {/* Pleat accents */}
        <line x1="27" y1="31" x2="27.6" y2="39" stroke="#ea580c" strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="32" y1="29" x2="32" y2="39" stroke="#ea580c" strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="37" y1="31" x2="36.4" y2="39" stroke="#ea580c" strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" />
        {/* Headband */}
        <rect x="20.5" y="44.5" width="23" height="6.2" rx="2.4" fill="#ffffff" />
      </svg>
    </div>
  )
}