import { DEFAULT_PRINT, MAX_OUTLINE, OUTLINE_COLOURS, RATIOS, type FrameStyle, type PrintSize, type RatioId } from '../config'
import { BACKGROUND_PRESETS, backgroundCss, sameBackground, type BackgroundPreset } from '../lib/backgrounds'
import type { Asset, Doc } from '../state/store'
import type { CollageActions } from '../state/useCollage'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { LEAVES } from '../lib/leaves'
import { forgetTaste, getTaste, setTasteEnabled, subscribeTaste } from '../lib/taste'
import { ImageIcon, PlusIcon } from './icons'
import { LayerList } from './LayerList'
import { TextPanel } from './TextPanel'

interface Props {
  doc: Doc
  assets: Asset[]
  selectedId: string | null
  actions: CollageActions
  frame: FrameStyle
  onFrame(frame: FrameStyle): void
  onBackgroundImage(file: File): void
  onDesignImage(file: File): void
}

/**
 * A print dimension. Typing is free (so "1" can become "10.5" without the
 * canvas jumping about); the value is applied once it is a sensible number.
 */
function SizeInput({ value, label, onValue }: { value: number; label: string; onValue(value: number): void }) {
  const [text, setText] = useState(String(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    // Changed from outside (undo, another collage): show the new value.
    setShown(value)
    setText(String(value))
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      aria-label={label}
      onChange={(e) => {
        setText(e.target.value)
        const n = Number(e.target.value)
        if (Number.isFinite(n) && n >= 1 && n <= 200) {
          setShown(n)
          onValue(n)
        }
      }}
      onBlur={() => setText(String(value))}
    />
  )
}


export function OutlineRow({
  id,
  label,
  value,
  color,
  note,
  onValue,
  onColor,
}: {
  id: string
  label: string
  value: number
  color: string
  note?: ReactNode
  onValue(value: number): void
  onColor(color: string): void
}) {
  const custom = !OUTLINE_COLOURS.includes(color.toLowerCase())
  return (
    <div className="outline-row">
      <div className="row-between">
        <label htmlFor={id}>{label}</label>
        <span className="outline-note">
          {note}
          <output htmlFor={id}>{value === 0 ? 'Off' : value}</output>
        </span>
      </div>
      <div className="outline-controls">
        <input id={id} type="range" min={0} max={MAX_OUTLINE} step={1} value={value} onChange={(e) => onValue(Number(e.target.value))} />
        <div className="outline-colours">
          {OUTLINE_COLOURS.map((c) => (
            <button
              key={c}
              className={`swatch ${color.toLowerCase() === c ? 'is-on' : ''}`}
              style={{ background: c }}
              onClick={() => onColor(c)}
              aria-label={c === '#ffffff' ? `${label}: white outline` : `${label}: black outline`}
            />
          ))}
          <label className={`swatch swatch-custom ${custom ? 'is-on' : ''}`} style={custom ? { background: color } : undefined} title="Any colour">
            <input type="color" value={color} onChange={(e) => onColor(e.target.value)} aria-label={`${label}: outline colour`} />
          </label>
        </div>
      </div>
    </div>
  )
}

const FRAMES: { id: FrameStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'thin', label: 'Thin' },
  { id: 'paper', label: 'Paper' },
]

export function Controls({ doc, assets, selectedId, actions, frame, onFrame, onBackgroundImage, onDesignImage }: Props) {
  const custom = doc.background.kind === 'solid' ? doc.background.color : '#ff7f5e'
  const isImage = doc.background.kind === 'image'
  const preset = isImage ? undefined : BACKGROUND_PRESETS.find((p) => sameBackground(p.background, doc.background))
  const isCustom = !isImage && !preset
  const backgroundName = isImage ? 'Your picture' : (preset?.label ?? 'Your colour')
  const presetButton = (preset: BackgroundPreset) => {
    const on = sameBackground(preset.background, doc.background)
    return (
      <button
        key={preset.id}
        className={`swatch ${on ? 'is-on' : ''}`}
        onClick={() => actions.setBackground(preset.background)}
        aria-label={preset.label}
        aria-pressed={on}
        title={preset.label}
      >
        <i style={{ background: backgroundCss(preset.background) }} />
      </button>
    )
  }
  const selected = doc.layers.find((l) => l.id === selectedId)
  const print: PrintSize = doc.custom ?? DEFAULT_PRINT
  const taste = useSyncExternalStore(subscribeTaste, getTaste)

  return (
    <aside className="controls panel" aria-label="Collage settings">
      <section data-part="shape">
        <h2>Shape</h2>
        <div className="ratio-row" role="radiogroup" aria-label="Canvas shape">
          {(Object.keys(RATIOS) as RatioId[]).map((id) => {
            const r = RATIOS[id]
            return (
              <button
                key={id}
                role="radio"
                aria-checked={doc.ratio === id}
                className={`ratio ${doc.ratio === id ? 'is-on' : ''}`}
                aria-label={`${r.label} ${r.sub}`}
                title={r.label}
                onClick={() => actions.setRatio(id)}
              >
                <i style={{ aspectRatio: `${r.w} / ${r.h}`, ...(r.w > r.h ? { width: 30, height: 'auto' } : { height: 30 }) }} />
                <small>{r.sub}</small>
              </button>
            )
          })}
          <button
            role="radio"
            aria-checked={doc.ratio === 'custom'}
            className={`ratio ratio-custom ${doc.ratio === 'custom' ? 'is-on' : ''}`}
            title="Custom print size"
            aria-label="Custom print size"
            onClick={() => actions.setRatio('custom', print)}
          >
            <i>
              <PlusIcon width={14} height={14} />
            </i>
            <small>Custom</small>
          </button>
        </div>
        <div className="custom-size">
          {doc.ratio === 'custom' && (
            <div className="custom-fields">
              <label>
                <span>W</span>
                <SizeInput value={print.w} label="Width" onValue={(w) => actions.setRatio('custom', { ...print, w })} />
              </label>
              <span className="custom-times">×</span>
              <label>
                <span>H</span>
                <SizeInput value={print.h} label="Height" onValue={(h) => actions.setRatio('custom', { ...print, h })} />
              </label>
              <div className="segmented custom-unit" role="radiogroup" aria-label="Unit">
                {(['in', 'cm'] as const).map((unit) => (
                  <button
                    key={unit}
                    role="radio"
                    aria-checked={print.unit === unit}
                    className={print.unit === unit ? 'is-on' : ''}
                    onClick={() => actions.setRatio('custom', { ...print, unit })}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section data-part="frame">
        <h2 id="frame-label">Frame</h2>
        <div className="segmented" role="radiogroup" aria-labelledby="frame-label">
          {FRAMES.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={frame === f.id}
              className={frame === f.id ? 'is-on' : ''}
              onClick={() => onFrame(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      <section data-part="background">
        <div className="row-between">
          <h2>Background</h2>
          <span className="current">{backgroundName}</span>
        </div>
        <div className="swatches">
          {BACKGROUND_PRESETS.map(presetButton)}
          <label
            className={`swatch swatch-image ${isImage ? 'is-on' : ''}`}
            style={isImage ? { background: backgroundCss(doc.background) } : undefined}
            title="Use your own picture"
          >
            {!isImage && <ImageIcon width={16} height={16} />}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onBackgroundImage(file)
                e.target.value = ''
              }}
              aria-label="Upload a background picture"
            />
          </label>
          <label className={`swatch swatch-custom ${isCustom ? 'is-on' : ''}`} title="Pick any colour">
            <input
              type="color"
              value={custom}
              onChange={(e) => actions.setBackground({ kind: 'solid', color: e.target.value }, 'colour')}
              aria-label="Custom background colour"
            />
          </label>
        </div>
      </section>

      <section data-part="leaves">
        <h2>Custom designs</h2>
        <div className="leaves">
          <label className="design-upload" title="Add your own design (a PNG with a see-through background works best)">
            <PlusIcon width={16} height={16} />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onDesignImage(file)
                e.target.value = ''
              }}
              aria-label="Add your own design"
            />
          </label>
          {LEAVES.map((leaf) => (
            <button key={leaf.name} onClick={() => void actions.addLeaf(leaf)} aria-label={`Add ${leaf.name}`} title={leaf.name}>
              <img src={leaf.small} alt="" />
            </button>
          ))}
        </div>
      </section>

      <section data-part="outline">
        <h2>Sticker outline</h2>
        <OutlineRow
          id="outline-all"
          label="All stickers"
          value={doc.outline}
          color={doc.outlineColor ?? '#ffffff'}
          onValue={actions.setOutline}
          onColor={actions.setOutlineColor}
        />
        {selected && !selected.text ? (
          <OutlineRow
            id="outline-one"
            label="This sticker"
            value={selected.outline ?? doc.outline}
            color={selected.outlineColor ?? doc.outlineColor ?? '#ffffff'}
            onValue={(outline) => actions.setLayerOutline(selected.id, { outline })}
            onColor={(outlineColor) => actions.setLayerOutline(selected.id, { outlineColor })}
            note={
              selected.outline !== undefined || selected.outlineColor !== undefined ? (
                <button
                  className="link-btn"
                  onClick={() => actions.setLayerOutline(selected.id, { outline: undefined, outlineColor: undefined })}
                >
                  Match all
                </button>
              ) : (
                'Same as all'
              )
            }
          />
        ) : (
          <p className="hint outline-hint">Select a sticker to give it its own outline.</p>
        )}
      </section>

      <TextPanel selected={selected} actions={actions} />

      <section data-part="style">
        <div className="row-between">
          <h2>Your style</h2>
          <label className="switch">
            <input type="checkbox" checked={taste.enabled} onChange={(e) => setTasteEnabled(e.target.checked)} />
            <span>{taste.enabled ? 'On' : 'Off'}</span>
          </label>
        </div>
        {taste.count === 0 ? (
          <p className="hint taste-note">
            Arrange a collage your way and Snippet learns from it. New layouts and Shuffle then lean towards how you like
            things.
          </p>
        ) : (
          <p className="hint taste-note">
            Learned from {taste.count} collage{taste.count === 1 ? '' : 's'} you arranged
            {taste.traits.length > 0 ? `. You like ${taste.traits.join(', ')}.` : '.'}{' '}
            <button className="link-btn" onClick={() => window.confirm('Forget everything learned about your layout style?') && forgetTaste()}>
              Forget
            </button>
          </p>
        )}
      </section>

      <section className="layers-section" data-part="layers">
        <h2>Layers</h2>
        <LayerList doc={doc} assets={assets} selectedId={selectedId} actions={actions} />
      </section>
    </aside>
  )
}
