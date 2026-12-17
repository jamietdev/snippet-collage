import type { ReactNode, SVGProps } from 'react'

function Icon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  )
}

type P = SVGProps<SVGSVGElement>

export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
)
export const UndoIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
)
export const RedoIcon = (p: P) => (
  <Icon {...p}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H10a6 6 0 0 0 0 12h3" />
  </Icon>
)
export const ShuffleIcon = (p: P) => (
  <Icon {...p}>
    <path d="M16 3h5v5" />
    <path d="M4 20 21 3" />
    <path d="M21 16v5h-5" />
    <path d="m15 15 6 6" />
    <path d="m4 4 5 5" />
  </Icon>
)
export const ForwardIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 14 6-6 6 6" />
  </Icon>
)
export const BackwardIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 10 6 6 6-6" />
  </Icon>
)
export const BrushIcon = (p: P) => (
  <Icon {...p}>
    <path d="m14 5 5 5" />
    <path d="M19.5 3.5a2.1 2.1 0 0 1 1 3L12 15l-4-4 8.5-8.5a2.1 2.1 0 0 1 3 1Z" />
    <path d="M8 11c-3 0-4.5 2-4.5 4.5 0 1.5-1 2.5-1.5 3 3.5 1 8 .5 8-3.5" />
  </Icon>
)
export const ToFrontIcon = (p: P) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.18" />
    <path d="M15 5.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" strokeDasharray="2.5 2.5" />
  </Icon>
)
export const ToBackIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="4" width="11" height="11" rx="2.5" strokeDasharray="2.5 2.5" />
    <path d="M18 9h0a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v0" fill="none" />
    <path d="M15 9h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-3h4a2 2 0 0 0 2-2Z" fill="currentColor" fillOpacity="0.18" stroke="none" />
  </Icon>
)
export const SidebarIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M9 4v16" />
  </Icon>
)
export const TrashIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 7h16" />
    <path d="M9 7V4h6v3" />
    <path d="m6 7 1 13h10l1-13" />
  </Icon>
)
export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)
export const ImageIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m4 18 5-5 4 4 3-3 4 4" />
  </Icon>
)
export const GripIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 9h14M5 15h14" />
  </Icon>
)
export const MinusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 12h14" />
  </Icon>
)
/** A sticker's outline: a shape inside a second, offset ring. */
export const BorderIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 5.5c3 0 6.5 2.5 6.5 6.5S15 18.5 12 18.5 5.5 16 5.5 12 9 5.5 12 5.5Z" />
    <path d="M12 2.5c4.5 0 9.5 3.5 9.5 9.5s-5 9.5-9.5 9.5S2.5 18 2.5 12 7.5 2.5 12 2.5Z" strokeDasharray="2.5 2.5" />
  </Icon>
)
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
)
export const RetryIcon = (p: P) => (
  <Icon {...p}>
    <path d="M20 11a8 8 0 1 0-2.3 6" />
    <path d="M20 4v7h-7" />
  </Icon>
)
export const DownloadIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 4v11" />
    <path d="m7 11 5 5 5-5" />
    <path d="M5 20h14" />
  </Icon>
)
/** The share-sheet arrow out of a box. */
export const ShareIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 3v12" />
    <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
    <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" />
  </Icon>
)
export const EnvelopeIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4 8 8 6 8-6" />
  </Icon>
)

/** Five-petal flower used as the brand mark and as decoration. */
export function Flower({
  size = 24,
  petal = '#ff8f73',
  heart = '#ffd166',
  ...props
}: { size?: number; petal?: string; heart?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="-16 -16 32 32" aria-hidden="true" {...props}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse key={angle} rx="4.4" ry="8" cy="-7" fill={petal} transform={`rotate(${angle})`} />
      ))}
      <circle r="4" fill={heart} />
    </svg>
  )
}
export const AlignLeftIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />
  </Icon>
)
export const AlignCenterIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />
  </Icon>
)
export const AlignRightIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />
  </Icon>
)
export const TextIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 6V4h14v2M12 4v16M9 20h6" />
  </Icon>
)
