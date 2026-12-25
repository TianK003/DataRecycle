import type { Cause } from '../../../modules/burn-engine/give';

/**
 * What Loop wears for each cause, as SVG on Loop's own 200x200 grid. Text, so that Mascot.tsx and scripts/render-assets.mjs
 * draw the same shapes. Node reads this file as it is, so it must not import anything but types.
 */
export type Outfit = {
  /** Follows "Loop" in the labels for screen readers. */
  name: string;
  /** Behind the body, in the colours of the network. */
  behind?: (body: string, feet: string) => string;
  /** On the signal bars, which move apart from each other. Wi-Fi waves stay as they are. */
  outerBars?: string;
  middleBar?: string;
  /** On the body, below the eyes and the mouth. */
  body: string;
  /** Over the eyes, so it has to leave them open. */
  face?: string;
  /** Over everything else. */
  head?: string;
};

/** The part of the grid that outfits use. They reach further than Loop does. */
export const OUTFIT_BOX = { x: -50, y: -10, width: 300, height: 220 };

const INK = '#1F2A44';
const CORAL = '#FF6B5E';
const CORAL_DARK = '#D9493D';
const BROWN = '#9A6B4B';
const BROWN_DARK = '#7A4A3A';

const bothSides = (left: string) => `${left}<g transform="translate(200 0) scale(-1 1)">${left}</g>`;
const tip = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="7" fill="${CORAL}"/>`;
/** Round glasses. The lenses are open, so that blinking and closed eyes show. */
const glasses = (arms: string, width: number) =>
  `<g fill="none" stroke="${INK}" stroke-width="${width}"><circle cx="72" cy="94" r="23"/><circle cx="128" cy="94" r="23"/>` +
  `<path d="M95 92 Q100 87 105 92 ${arms}"/></g>`;

export const OUTFITS: Record<Cause, Outfit> = {
  relay: {
    name: 'the lifeguard',
    // The swim ring goes around Loop: this is its far side.
    behind: () => `<path d="M6 150 C6 126 194 126 194 150" stroke="${CORAL_DARK}" stroke-width="26" fill="none"/>`,
    body:
      `<path d="M6 148 C6 192 194 192 194 148" stroke="${CORAL}" stroke-width="27" stroke-linecap="round" fill="none"/>` +
      `<path d="M36 171 L48 176 M94 181 L106 181 M152 176 L164 171" stroke="#FFFFFF" stroke-width="27" fill="none"/>`,
    // Sunglasses, pushed up.
    head:
      `<path d="M36 66 Q100 40 164 66" stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none"/>` +
      `<path d="M57 53 Q76 45 95 50 Q96 72 78 73 Q59 73 57 53 Z M143 53 Q124 45 105 50 Q104 72 122 73 Q141 73 143 53 Z" fill="${INK}"/>` +
      `<path d="M65 56 L72 54 M112 54 L119 52" stroke="#8FA0C4" stroke-width="5" stroke-linecap="round" fill="none"/>`,
  },
  science: {
    name: 'the professor',
    behind: () =>
      bothSides('<g fill="#E9EDF5"><circle cx="34" cy="56" r="17"/><circle cx="18" cy="76" r="18"/><circle cx="14" cy="100" r="15"/></g>'),
    // A tweed jacket, open in the middle, and a bow tie.
    body:
      bothSides(
        `<g stroke="${BROWN_DARK}" stroke-width="3" stroke-linejoin="round">` +
          `<path d="M20 116 C20 162 52 191 97 191 L93 168 C68 164 48 146 42 126 Z" fill="${BROWN}"/>` +
          `<path d="M42 126 C48 146 68 164 93 168 L86 180 L62 170 L64 160 L40 146 Z" fill="#B98660"/></g>`,
      ) +
      `<path d="M100 173 L78 162 V186 Z M100 173 L122 162 V186 Z" fill="${CORAL}" stroke="${CORAL_DARK}" stroke-width="2" stroke-linejoin="round"/>` +
      `<circle cx="100" cy="174" r="6" fill="${CORAL_DARK}"/>`,
    face:
      glasses('M49 90 L30 84 M151 90 L170 84', 5) +
      bothSides('<path d="M50 66 Q68 50 90 62 Q70 62 50 66 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="6" stroke-linejoin="round"/>'),
  },
  library: {
    name: 'the bookworm',
    behind: (body, feet) =>
      `<circle cx="232" cy="166" r="13" fill="${feet}"/><circle cx="210" cy="164" r="19" fill="${body}"/><circle cx="182" cy="160" r="26" fill="${feet}"/>`,
    outerBars: tip(85, 27) + tip(115, 7),
    middleBar: tip(100, 17),
    // An open book in Loop's lap.
    body:
      `<path d="M30 160 Q66 148 100 166 Q134 148 170 160 V198 Q134 186 100 200 Q66 186 30 198 Z" fill="${CORAL}"/>` +
      '<path d="M37 156 Q68 144 100 163 V192 Q68 178 37 190 Z M163 156 Q132 144 100 163 V192 Q132 178 163 190 Z" fill="#FFFFFF" stroke="#C9D4E3" stroke-width="2"/>' +
      '<path d="M48 165 Q68 159 88 169 M48 175 Q68 169 88 179 M112 169 Q132 159 152 165 M112 179 Q132 169 152 175" stroke="#A9D3F5" stroke-width="4" stroke-linecap="round" fill="none"/>',
    face: glasses('M49 90 L28 85 M151 90 L172 85', 6),
  },
};
