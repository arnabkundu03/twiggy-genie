import { Check, Flame, Minus, Plus } from 'lucide-react'
import { DishThumb } from './FoodBackdrop'

function stripMarkdown(text = '') {
  return text.replace(/\*\*/g, '').replace(/`/g, '').replace(/\*/g, '').trim()
}

function parsePrice(text = '') {
  const m = stripMarkdown(text).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/)
  return m ? Math.round(Number(m[1])) : 0
}

function extractRestaurantName(text = '') {
  let clean = stripMarkdown(text)
    .replace(/^#+\s*/, '')
    .replace(/^\d+\.\s*/, '')
    // Strip leading emojis / punctuation
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .trim()
  // Cut off rating/cuisine suffix inside parentheses or after dashes
  clean = clean.split(/\s*[\(\[–—]\s*/)[0].trim()
  if (!clean || clean.length > 65 || clean.endsWith(':') || clean.endsWith('?')) return ''
  return clean
}

function renderInline(text) {
  if (!text) return null
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-orange-500/15 border border-orange-400/25 font-mono text-[12px] text-orange-300"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-stone-300">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <span key={idx}>{part}</span>
  })
}

const isTableSeparator = (line) =>
  /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)

const isDividerLine = (line) => /^\s*([-*_]\s*){3,}$/.test(line)

const splitRow = (line) => {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

function parseBlocks(content) {
  const lines = content.split(/\r?\n/)
  const blocks = []
  let i = 0
  let currentRestaurant = ''

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // Horizontal rule (---, ***, ___)
    if (isDividerLine(trimmed)) {
      blocks.push({ type: 'hr' })
      currentRestaurant = ''
      i += 1
      continue
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitRow(line)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]))
        i += 1
      }
      blocks.push({ type: 'table', headers, rows, restaurant: currentRestaurant })
      continue
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      const candidate = extractRestaurantName(headingMatch[2])
      if (candidate) currentRestaurant = candidate
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] })
      i += 1
      continue
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i += 1
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    // Paragraph (also check last line for restaurant name before a table)
    const pLines = []
    while (i < lines.length) {
      const cur = lines[i].trim()
      if (!cur) break
      if (
        isDividerLine(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) ||
        /^(#{1,3})\s+/.test(cur) ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break
      }
      pLines.push(cur)
      i += 1
    }
    if (pLines.length) {
      const lastCandidate = extractRestaurantName(pLines[pLines.length - 1])
      if (lastCandidate && !/^here are|^all of|^which one|^just reply/i.test(lastCandidate)) {
        currentRestaurant = lastCandidate
      }
      blocks.push({ type: 'p', lines: pLines })
    }
  }

  return blocks
}

function SpiceMeter({ value }) {
  const match = String(value).match(/(\d)/)
  if (!match) return <span>{renderInline(value)}</span>
  const level = Math.min(5, Math.max(0, Number(match[1])))

  return (
    <div className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-0.5" title={`Spice level ${level}/5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Flame
            key={n}
            className={`h-3.5 w-3.5 ${
              n <= level
                ? level >= 4
                  ? 'text-rose-400 fill-rose-500/80'
                  : 'text-orange-400 fill-orange-500/80'
                : 'text-stone-700'
            }`}
          />
        ))}
      </span>
      <span className="text-[11px] font-mono text-stone-400">{level}/5</span>
    </div>
  )
}

function IndexBadge({ raw }) {
  const clean = stripMarkdown(raw).replace(/[\uFE0F\u20E3]/g, '').trim()
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-orange-500/15 border border-orange-400/30 text-[11px] font-bold font-mono text-orange-200">
      {clean || raw}
    </span>
  )
}

function DishCell({ raw }) {
  const plain = stripMarkdown(raw)
  const sizeMatch = plain.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
  const mainName = sizeMatch ? sizeMatch[1] : plain
  const variant = sizeMatch ? sizeMatch[2] : null

  return (
    <div className="flex items-center gap-2.5 min-w-[150px]">
      <DishThumb name={plain} />
      <div className="min-w-0 leading-tight">
        <div className="font-semibold text-stone-100 truncate">{mainName}</div>
        {variant && <div className="text-[10px] text-stone-400 mt-0.5">{variant}</div>}
      </div>
    </div>
  )
}

function DataTable({
  headers,
  rows,
  restaurant,
  selectedDishes,
  onToggleDish,
  onChangeDishQty,
}) {
  const norm = headers.map((h) => h.toLowerCase())
  const dishCol = norm.findIndex((h) => /(dish|item|menu|name)/.test(h))
  const priceCol = norm.findIndex((h) => /(price|cost|inr|₹)/.test(h))
  const spiceCol = norm.findIndex((h) => /spice/.test(h))
  const indexCol = norm.findIndex((h) => /^(#|no\.?|sr\.?|num)$/.test(h.trim()))
  const isSummary = norm.some((h) => /(qty|quantity|subtotal|total|eta|status|conf)/.test(h))
  const showSelect = Boolean(onToggleDish && dishCol !== -1 && priceCol !== -1 && !isSummary)

  return (
    <div className="my-3 rounded-2xl border border-white/10 bg-black/35 overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-white/[0.04] border-b border-white/10">
              {showSelect && (
                <th className="pl-3 pr-1 py-2.5 w-9" aria-label="Select" />
              )}
              {headers.map((h, idx) => (
                <th
                  key={idx}
                  className={`px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-stone-400 whitespace-nowrap ${
                    idx === priceCol ? 'text-right' : ''
                  }`}
                >
                  {stripMarkdown(h)}
                </th>
              ))}
              {showSelect && (
                <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-stone-400 text-right">
                  Qty
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map((row, rIdx) => {
              const dishPlain = dishCol !== -1 ? stripMarkdown(row[dishCol] || '') : ''
              const priceNum = priceCol !== -1 ? parsePrice(row[priceCol] || '') : 0
              const itemKey = `${restaurant || 'menu'}::${dishPlain}`
              const selectedEntry = showSelect ? selectedDishes?.[itemKey] : null
              const qty = selectedEntry?.qty || 0
              const isSelected = qty > 0
              const payload = { key: itemKey, name: dishPlain, price: priceNum, restaurant }

              return (
                <tr
                  key={rIdx}
                  onClick={() => showSelect && onToggleDish(payload)}
                  className={`transition-colors ${showSelect ? 'cursor-pointer' : ''} ${
                    isSelected
                      ? 'bg-orange-500/[0.13] hover:bg-orange-500/[0.18]'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {showSelect && (
                    <td className="pl-3 pr-1 py-2.5 align-middle">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleDish(payload)
                        }}
                        aria-label={isSelected ? `Deselect ${dishPlain}` : `Select ${dishPlain}`}
                        className={`h-5 w-5 rounded-md border flex items-center justify-center transition cursor-pointer ${
                          isSelected
                            ? 'bg-orange-500 border-orange-300 text-white shadow-[0_0_10px_rgba(249,115,22,0.6)]'
                            : 'bg-white/[0.04] border-white/20 hover:border-orange-400/60'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </button>
                    </td>
                  )}
                  {headers.map((_, cIdx) => {
                    const cell = row[cIdx] ?? ''
                    return (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 align-middle ${
                          cIdx === priceCol
                            ? 'text-right font-mono font-bold text-amber-200 whitespace-nowrap'
                            : cIdx === indexCol
                              ? 'w-12'
                              : ''
                        }`}
                      >
                        {cIdx === indexCol ? (
                          <IndexBadge raw={cell} />
                        ) : cIdx === dishCol ? (
                          <DishCell raw={cell} />
                        ) : cIdx === spiceCol ? (
                          <SpiceMeter value={cell} />
                        ) : (
                          <span className="text-stone-200">{renderInline(cell)}</span>
                        )}
                      </td>
                    )
                  })}
                  {showSelect && (
                    <td
                      className="px-3 py-2.5 text-right align-middle whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isSelected ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-orange-400/45 bg-orange-500/20 p-0.5">
                          <button
                            type="button"
                            onClick={() => onChangeDishQty(itemKey, -1)}
                            className="h-6 w-6 rounded-md hover:bg-orange-500/40 text-orange-100 flex items-center justify-center transition cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-mono text-xs font-bold text-white">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onChangeDishQty(itemKey, 1)}
                            className="h-6 w-6 rounded-md hover:bg-orange-500/40 text-orange-100 flex items-center justify-center transition cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleDish(payload)}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-400/35 bg-orange-500/15 hover:bg-orange-500 text-orange-200 hover:text-white px-2.5 py-1 text-[11px] font-bold transition active:scale-95 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Select
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function MessageContent({
  content,
  selectedDishes,
  onToggleDish,
  onChangeDishQty,
}) {
  if (!content) return null
  const blocks = parseBlocks(content)

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-stone-200">
      {blocks.map((block, idx) => {
        if (block.type === 'hr') {
          return <hr key={idx} className="my-3 border-white/10" />
        }
        if (block.type === 'table') {
          return (
            <DataTable
              key={idx}
              headers={block.headers}
              rows={block.rows}
              restaurant={block.restaurant}
              selectedDishes={selectedDishes}
              onToggleDish={onToggleDish}
              onChangeDishQty={onChangeDishQty}
            />
          )
        }
        if (block.type === 'heading') {
          return (
            <h3 key={idx} className="text-sm font-bold text-white tracking-tight pt-1">
              {renderInline(block.text)}
            </h3>
          )
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1 pl-4 list-disc marker:text-orange-400">
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ul>
          )
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="space-y-1 pl-4 list-decimal marker:text-orange-400">
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ol>
          )
        }
        return (
          <p key={idx} className="space-y-0.5">
            {block.lines.map((ln, i) => (
              <span key={i} className="block">
                {renderInline(ln)}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}