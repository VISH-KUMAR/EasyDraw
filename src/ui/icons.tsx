/**
 * Inline SVG icon set — no icon library dependency.
 * All icons are 18×18, stroke-based, inherit `currentColor` so the toolbar's
 * active/hover CSS just changes `color`.
 */
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    width: 18,
    height: 18,
    viewBox: "0 0 18 18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export const SelectIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 2l10 8-5.5 1L6 16 4 2z" />
  </svg>
);

export const PenIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12.5 2.5l3 3L7 14H4v-3l8.5-8.5z" />
    <path d="M11 4l3 3" />
  </svg>
);

export const RectIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="3" y="4.5" width="12" height="9" rx="1" />
  </svg>
);

export const EllipseIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <ellipse cx="9" cy="9" rx="6.5" ry="4.8" />
  </svg>
);

export const LineIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 14L14 4" />
  </svg>
);

export const TextIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 5V3.5h10V5" />
    <path d="M9 3.5V15" />
    <path d="M6.5 15h5" />
  </svg>
);

export const PolygonIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M9 2.5l5.5 4-2 6.5h-7l-2-6.5 5.5-4z" />
  </svg>
);

export const StarIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M9 2l1.8 4.4L15.5 7l-3.6 3.2.9 5.3L9 13l-3.8 2.5.9-5.3L2.5 7l4.7-.6L9 2z" />
  </svg>
);

export const ArrowIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3 15L14 4" />
    <path d="M8.5 4H14v5.5" />
  </svg>
);

export const FillIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M11 2.5 4.6 8.9a1.8 1.8 0 000 2.5l3 3a1.8 1.8 0 002.5 0L16.5 8l-3-3-2.5-2.5z" />
    <path d="M11 2.5l5.5 5.5" />
    <path d="M14.8 12.6c.8 1.1 1.2 1.9 1.2 2.5a1.2 1.2 0 01-2.4 0c0-.6.4-1.4 1.2-2.5z" />
  </svg>
);

export const GridIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M2.5 6h13M2.5 12h13M6 2.5v13M12 2.5v13" />
  </svg>
);

export const ImportIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M9 2.5v9" />
    <path d="M5.5 8L9 11.5 12.5 8" />
    <path d="M3 13.5v2h12v-2" />
  </svg>
);

export const UndoIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3.5 7h7a3.5 3.5 0 010 7H6" />
    <path d="M6.5 3.5L3 7l3.5 3.5" />
  </svg>
);

export const RedoIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M14.5 7h-7a3.5 3.5 0 000 7H12" />
    <path d="M11.5 3.5L15 7l-3.5 3.5" />
  </svg>
);
