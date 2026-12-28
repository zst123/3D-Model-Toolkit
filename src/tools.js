export function flipTextFallbackSVG() {
  return `
  <svg class="art-fallback" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#14120f"/>
    <ellipse cx="160" cy="146" rx="118" ry="26" fill="#0d0b09" opacity="0.7"/>
    <path d="M36 124 L154 78 L286 124 L168 172 Z" fill="#c9b18a"/>
    <path d="M36 124 L168 172 L168 182 L36 134 Z" fill="#9e875f"/>
    <path d="M168 172 L286 124 L286 134 L168 182 Z" fill="#7d6a4b"/>
    <g>
      <path d="M72 112 L106 98 L132 108 L98 122 Z" fill="#f2c468"/>
      <path d="M72 112 L98 122 L98 70 L72 60 Z" fill="#e8b04b"/>
      <path d="M98 122 L132 108 L132 56 L98 70 Z" fill="#b9842b"/>
      <text x="78" y="101" font-family="sans-serif" font-weight="800" font-size="24" fill="#14120f">A</text>
      <text x="108" y="96" font-family="sans-serif" font-weight="800" font-size="22" fill="#2b1d08">1</text>
    </g>
    <g>
      <path d="M118 96 L152 82 L178 92 L144 106 Z" fill="#f2c468"/>
      <path d="M118 96 L144 106 L144 54 L118 44 Z" fill="#e8b04b"/>
      <path d="M144 106 L178 92 L178 40 L144 54 Z" fill="#b9842b"/>
      <text x="123" y="86" font-family="sans-serif" font-weight="800" font-size="24" fill="#14120f">B</text>
      <text x="153" y="81" font-family="sans-serif" font-weight="800" font-size="22" fill="#2b1d08">2</text>
    </g>
    <g>
      <path d="M164 80 L198 66 L224 76 L190 90 Z" fill="#f2c468"/>
      <path d="M164 80 L190 90 L190 38 L164 28 Z" fill="#e8b04b"/>
      <path d="M190 90 L224 76 L224 24 L190 38 Z" fill="#b9842b"/>
      <text x="168" y="71" font-family="sans-serif" font-weight="800" font-size="24" fill="#14120f">C</text>
      <text x="198" y="66" font-family="sans-serif" font-weight="800" font-size="22" fill="#2b1d08">3</text>
    </g>
  </svg>`;
}

// Registry of toolkit apps. To add a new tool:
// 1. Add an HTML <template id="tpl-..."> in index.html (or create DOM in mount()).
// 2. Export a mount() function that returns a cleanup callback.
// 3. Append an entry below.
export const TOOLS = [
  {
    id: 'flip-text',
    title: 'Flip Text 3D',
    description: 'Dual-view flip-text blocks on a rounded base. Read one word from the front and another from the side — export STL, STEP, or an animated GIF.',
    tags: ['3D Text', 'Keychain', 'STL & STEP'],
    artSVG: flipTextFallbackSVG(),
    artBadge: 'Live 3D preview',
    hasThemes: true,
    mount: () => import('./flip-text.js').then((m) => m.mountFlipText()),
    mountArt: (el, signal) => import('./home-art.js').then((m) => m.mountFlipTextArt(el, signal)),
  },
];
