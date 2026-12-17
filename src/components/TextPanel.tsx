import { useState } from 'react'
import { FONTS, TEXT_SIZE, type TextAlign, type TextStyle } from '../lib/text'
import type { Layer } from '../state/store'
import type { CollageActions } from '../state/useCollage'
import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon, PlusIcon } from './icons'

const COLOURS = ['#26343d', '#111111', '#ffffff', '#d42f24', '#3d7180', '#e8b04a']

function Colours({
  label,
  value,
  onValue,
  none,
}: {
  label: string
  value: string | null
  onValue(colour: string | null): void
  /** Offers "no colour" first (for the box behind the text). */
  none?: boolean
}) {
  const custom = value !== null && !COLOURS.includes(value.toLowerCase())
  return (
    <div className="text-colours" role="group" aria-label={label}>
      {none && (
        <button
          className={`swatch swatch-none ${value === null ? 'is-on' : ''}`}
          onClick={() => onValue(null)}
          aria-label={`${label}: none`}
          aria-pressed={value === null}
          title="None"
        />
      )}
      {COLOURS.map((c) => (
        <button
          key={c}
          className={`swatch ${value?.toLowerCase() === c ? 'is-on' : ''}`}
          style={{ background: c }}
          onClick={() => onValue(c)}
          aria-label={`${label}: ${c}`}
          aria-pressed={value?.toLowerCase() === c}
        />
      ))}
      <label className={`swatch swatch-custom ${custom ? 'is-on' : ''}`} style={custom ? { background: value! } : undefined} title="Any colour">
        <input type="color" value={value ?? '#ffffff'} onChange={(e) => onValue(e.target.value)} aria-label={`${label}: any colour`} />
      </label>
    </div>
  )
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  shown,
  onValue,
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  shown: string
  onValue(value: number): void
}) {
  return (
    <div className="text-slider">
      <div className="row-between">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{shown}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onValue(Number(e.target.value))} />
    </div>
  )
}

const ALIGNS: { id: TextAlign; label: string; Icon: typeof AlignLeftIcon }[] = [
  { id: 'left', label: 'Align left', Icon: AlignLeftIcon },
  { id: 'center', label: 'Centre', Icon: AlignCenterIcon },
  { id: 'right', label: 'Align right', Icon: AlignRightIcon },
]

const MORE_KEY = 'posy.textMore'

/** Adding text, and everything about the selected text: words, font, size, style, colours. */
export function TextPanel({ selected, actions }: { selected: Layer | undefined; actions: CollageActions }) {
  const text = selected?.text
  // Whether the style and spacing controls are open, kept between texts and visits.
  const [more, setMore] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === '1'
    } catch {
      return false
    }
  })
  const remember = (open: boolean) => {
    if (open === more) return
    setMore(open)
    try {
      localStorage.setItem(MORE_KEY, open ? '1' : '0')
    } catch {
      // Not remembered; still works for this visit.
    }
  }
  const add = () => {
    actions.addText()
    // Ready to type over the placeholder once the box has rendered.
    requestAnimationFrame(() => {
      const box = document.getElementById('text-content') as HTMLTextAreaElement | null
      box?.focus()
      box?.select()
    })
  }

  if (!selected || !text) {
    return (
      <section data-part="text">
        <div className="row-between">
          <h2>Text</h2>
        </div>
        <button className="btn add-text" onClick={add}>
          <PlusIcon width={16} height={16} />
          Add text
        </button>
        <p className="hint">Select a text on the collage to change its words and style.</p>
      </section>
    )
  }

  const id = selected.id
  const set = (patch: Partial<TextStyle>) => actions.setText(id, patch)
  const toggles: { key: 'bold' | 'italic' | 'underline' | 'strike' | 'caps'; label: string; glyph: string }[] = [
    { key: 'bold', label: 'Bold', glyph: 'B' },
    { key: 'italic', label: 'Italic', glyph: 'I' },
    { key: 'underline', label: 'Underline', glyph: 'U' },
    { key: 'strike', label: 'Strike-through', glyph: 'S' },
    { key: 'caps', label: 'All capitals', glyph: 'AA' },
  ]

  return (
    <section data-part="text" className="text-panel">
      <div className="row-between">
        <h2>Text</h2>
        <button className="link-btn" onClick={add}>
          Add another
        </button>
      </div>

      <textarea
        id="text-content"
        className="text-content"
        value={text.content}
        rows={Math.min(5, Math.max(2, text.content.split('\n').length))}
        onChange={(e) => set({ content: e.target.value })}
        aria-label="Text"
        spellCheck
      />

      <div className="font-grid" role="radiogroup" aria-label="Font">
        {FONTS.map((f) => (
          <button
            key={f.id}
            role="radio"
            aria-checked={text.font === f.id}
            className={text.font === f.id ? 'is-on' : ''}
            style={{ fontFamily: f.family }}
            onClick={() => set({ font: f.id })}
          >
            {f.label}
          </button>
        ))}
      </div>

      <h3>Colour</h3>
      <Colours label="Text colour" value={text.color} onValue={(color) => color && set({ color })} />

      <details className="text-more" open={more} onToggle={(e) => remember(e.currentTarget.open)}>
        <summary>Style and spacing</summary>

      <div className="text-style-row">
        <div className="text-toggles" role="group" aria-label="Style">
          {toggles.map((t) => (
            <button
              key={t.key}
              className={`text-toggle is-${t.key} ${text[t.key] ? 'is-on' : ''}`}
              aria-pressed={text[t.key]}
              aria-label={t.label}
              title={t.label}
              onClick={() => set({ [t.key]: !text[t.key] })}
            >
              {t.glyph}
            </button>
          ))}
        </div>
        <div className="text-toggles" role="radiogroup" aria-label="Alignment">
          {ALIGNS.map(({ id: a, label, Icon }) => (
            <button
              key={a}
              role="radio"
              aria-checked={text.align === a}
              className={`text-toggle ${text.align === a ? 'is-on' : ''}`}
              aria-label={label}
              title={label}
              onClick={() => set({ align: a })}
            >
              <Icon width={16} height={16} />
            </button>
          ))}
        </div>
      </div>

      <Slider
        id="text-size"
        label="Size"
        value={Math.round(selected.scale * TEXT_SIZE)}
        min={16}
        max={400}
        step={1}
        shown={String(Math.round(selected.scale * TEXT_SIZE))}
        onValue={(size) => actions.setTextScale(id, size / TEXT_SIZE)}
      />
      <Slider
        id="text-spacing"
        label="Letter spacing"
        value={text.spacing}
        min={-0.05}
        max={0.5}
        step={0.01}
        shown={text.spacing === 0 ? 'Normal' : `${Math.round(text.spacing * 100)}`}
        onValue={(spacing) => set({ spacing })}
      />
      <Slider
        id="text-line"
        label="Line height"
        value={text.lineHeight}
        min={0.8}
        max={2.2}
        step={0.05}
        shown={text.lineHeight.toFixed(2)}
        onValue={(lineHeight) => set({ lineHeight })}
      />

      <Slider
        id="text-border"
        label="Border"
        value={text.border}
        min={0}
        max={20}
        step={0.5}
        shown={text.border === 0 ? 'Off' : String(text.border)}
        onValue={(border) => set({ border })}
      />
      {text.border > 0 && <Colours label="Border colour" value={text.borderColor} onValue={(borderColor) => borderColor && set({ borderColor })} />}

      <h3>Box behind</h3>
      <Colours label="Box colour" value={text.box} onValue={(box) => set({ box })} none />

      <label className="switch text-shadow">
        <input type="checkbox" checked={text.shadow} onChange={(e) => set({ shadow: e.target.checked })} />
        <span>Soft shadow</span>
      </label>
      </details>
    </section>
  )
}
