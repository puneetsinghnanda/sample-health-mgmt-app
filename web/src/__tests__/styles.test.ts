import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * HMS-48: checks on the shared stylesheet. jsdom has no layout, so the rules are read as text.
 * Read from disk: Vitest empties CSS imports (even `?raw`) unless CSS processing is turned on,
 * and under jsdom `import.meta.url` is not a file: URL, so the path is taken from the working
 * directory (the web workspace, or the repository root).
 */
const CSS_PATH = ['src/styles.css', 'web/src/styles.css']
  .map((p) => `${process.cwd()}/${p}`)
  .find((p) => existsSync(p));
const css = CSS_PATH ? readFileSync(CSS_PATH, 'utf8') : '';

it('HMS-48 edge: the stylesheet was read, not an empty CSS stub', () => {
  expect(css.length).toBeGreaterThan(1000);
  expect(css).toContain(':root');
});

const rootMatch = /:root\s*\{([^}]*)\}/.exec(css);
const ROOT = rootMatch ? rootMatch[1]! : '';
const OUTSIDE_ROOT = css.replace(rootMatch ? rootMatch[0] : '', '');
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

function tokens(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of ROOT.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

/** The declarations of the first rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(OUTSIDE_ROOT);
  if (!m) throw new Error(`no rule for ${selector}`);
  return m[1]!;
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

function hue(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function hueGap(a: string, b: string): number {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
}

describe('HMS-48 design tokens', () => {
  it('REQ-1 (AC-1): :root holds a system font stack, 4 to 5 sizes, 4/8 px spacing and an 8 to 10 px radius', () => {
    const t = tokens();
    expect(t['--font']).toContain('system-ui');
    const sizes = Object.keys(t).filter((k) => k.startsWith('--fs-'));
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    expect(sizes.length).toBeLessThanOrEqual(5);
    const spacing = Object.keys(t).filter((k) => k.startsWith('--sp-')).map((k) => parseInt(t[k]!, 10));
    expect(spacing.length).toBeGreaterThan(0);
    for (const px of spacing) expect(px % 4).toBe(0);
    const radius = parseInt(t['--radius']!, 10);
    expect(radius).toBeGreaterThanOrEqual(8);
    expect(radius).toBeLessThanOrEqual(10);
  });

  it('REQ-1 edge (AC-1): every border-radius, padding and gap outside :root uses a token, not a raw rem value', () => {
    for (const m of OUTSIDE_ROOT.matchAll(/(border-radius|padding|gap)\s*:\s*([^;]+);/g)) {
      expect(m[2]!, `${m[1]}: ${m[2]}`).not.toMatch(/\d*\.?\d+rem/);
    }
    for (const m of OUTSIDE_ROOT.matchAll(/border-radius\s*:\s*([^;]+);/g)) {
      expect(m[1]!).toMatch(/var\(--radius(-pill)?\)|50%/);
    }
  });

  it('REQ-2 (AC-2): the accent stays teal #0b6e6e; focus stays blue, danger red and warning amber', () => {
    const t = tokens();
    expect(t['--accent']).toBe('#0b6e6e');
    expect(t['--focus']).toBe('#1a73e8');
    expect(t['--danger']).toBe('#b42318');
    expect(t['--warning-border']).toBe('#f0b35b');
    expect(rule('a')).toContain('var(--accent)');
    expect(rule('.nav a.active')).toContain('var(--accent)');
    expect(rule('button.danger')).toContain('var(--danger)');
  });

  it('REQ-2 edge (AC-2): page and surface tokens are neutral grey or white, not tinted', () => {
    const t = tokens();
    for (const key of ['--bg', '--surface', '--surface-muted', '--border']) {
      const [r, g, b] = rgb(t[key]!);
      expect(Math.max(r, g, b) - Math.min(r, g, b), key).toBeLessThanOrEqual(12);
    }
  });

  it('REQ-3 (AC-3): no rule sets a shadow, and tables, tiles, panels and the sidebar use the border token', () => {
    for (const m of css.matchAll(/box-shadow\s*:\s*([^;]+);/g)) expect(m[1]!.trim()).toBe('none');
    expect(rule('table')).toContain('1px solid var(--border)');
    expect(rule('.tile')).toContain('1px solid var(--border)');
    expect(rule('.details')).toContain('1px solid var(--border)');
    expect(rule('.nav')).toContain('1px solid var(--border)');
  });

  it('REQ-4 (AC-4): no colour literal appears outside the :root block', () => {
    const offenders = OUTSIDE_ROOT.split('\n').filter((line) => COLOUR_LITERAL.test(line));
    expect(offenders).toEqual([]);
    expect(ROOT).toMatch(COLOUR_LITERAL);
  });

  it('REQ-4 (AC-4): no component sets an inline colour', () => {
    const files = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const sources = Object.entries(files).filter(([path]) => !path.includes('__tests__'));
    expect(sources.length).toBeGreaterThan(5);
    for (const [path, src] of sources) {
      expect(src, path).not.toMatch(/style=\{\{[^}]*(color|background)/);
      expect(src, path).not.toMatch(COLOUR_LITERAL);
    }
  });
});

describe('HMS-48 sidebar', () => {
  it('REQ-6 (AC-6): the current link has a tinted background instead of an underline', () => {
    const active = rule('.nav a.active');
    expect(active).toContain('background: var(--accent-tint)');
    expect(active).not.toContain('underline');
    expect(rule('.nav a')).toContain('text-decoration: none');
  });

  it('REQ-7 (AC-7): two columns from 768 px; below 768 px the sidebar stacks above the content', () => {
    expect(rule('.shell')).toContain('grid-template-columns: var(--sidebar-w) 1fr');
    const media = /@media \(max-width: 767px\)\s*\{([\s\S]*?)\n\}/.exec(css);
    expect(media).not.toBeNull();
    expect(media![1]).toMatch(/\.shell\s*\{[^}]*grid-template-columns: 1fr/);
  });
});

describe('HMS-48 tables', () => {
  it('REQ-9 (AC-9): muted header labels, a border-token row divider and a hover background', () => {
    expect(rule('th')).toContain('color: var(--muted)');
    expect(rule('th, td')).toContain('border-bottom: 1px solid var(--border)');
    expect(rule('tbody tr:hover td')).toContain('background: var(--surface-muted)');
  });

  // `tbody tr:hover td` (0,1,3) outranks `tr.flagged td` (0,1,2), so a hovered flagged row needs its
  // own rule (0,2,3) to keep the warning colour.
  it('REQ-9 edge (AC-9): a hovered flagged row keeps its warning colour', () => {
    expect(rule('tbody tr.flagged:hover td')).toContain('background: var(--warning-bg)');
  });

  it('REQ-9 edge (AC-9): a flagged row (not hovered) still uses the warning background token', () => {
    expect(rule('tr.flagged td')).toContain('background: var(--warning-bg)');
    expect(rule('tbody tr:hover td')).not.toContain('--warning-bg');
  });

  it('REQ-10 (AC-10): numeric cells are right-aligned with tabular digits', () => {
    const num = rule('.num');
    expect(num).toContain('text-align: right');
    expect(num).toContain('font-variant-numeric: tabular-nums');
  });
});

describe('HMS-48 badges', () => {
  const t = tokens();
  const pairs: Record<string, string> = {
    '.badge-scheduled': 'Scheduled',
    '.badge-active': 'Active',
    '.badge-completed': 'Completed',
    '.badge-cancelled': 'Cancelled',
    '.badge-no_show': 'No-show',
  };
  function colours(sel: string): [string, string] {
    const body = /background:\s*var\((--[\w-]+)\);\s*color:\s*var\((--[\w-]+)\)/.exec(rule(sel))!;
    return [t[body[1]!]!, t[body[2]!]!];
  }

  it('REQ-12 (AC-13): every badge has a dot drawn before the label', () => {
    const dot = rule('.badge::before');
    expect(dot).toContain("content: ''");
    expect(dot).toContain('border-radius: 50%');
    expect(dot).toContain('background: currentColor');
  });

  it.each([...Object.entries(pairs), ['.badge-inactive, .badge-warning', 'Inactive']])(
    'REQ-12 (AC-13): %s (%s) has same-hue text with contrast of at least 4.5:1',
    (sel) => {
      const [bg, fg] = colours(sel);
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      expect(hueGap(fg, bg)).toBeLessThanOrEqual(20);
    },
  );

  it('REQ-12 edge (AC-13): the contrast check fails a pale text colour', () => {
    expect(contrast('#9aa3ad', '#eceff3')).toBeLessThan(4.5);
  });

  it('REQ-13 (AC-14): Active is neutral grey and differs from teal Scheduled; Inactive uses the amber warning hue', () => {
    expect(rule('.badge-active')).toContain('var(--neutral-tint)');
    expect(rule('.badge-scheduled')).toContain('var(--accent-tint)');
    expect(colours('.badge-active')).not.toEqual(colours('.badge-scheduled'));
    expect(rule('.badge-inactive, .badge-warning')).toContain('var(--warning-bg)');
    expect(css).not.toMatch(/\.badge-active,\s*\.badge-scheduled/);
  });
});

describe('HMS-49 polish', () => {
  const t = tokens();

  it('HMS-49 REQ-4 (AC-4): from 1280 px the two groups sit side by side with 3 and 4 tile columns (one row of seven)', () => {
    const media = /@media \(min-width: 1280px\)\s*\{([\s\S]*?)\n\}/.exec(css);
    expect(media).not.toBeNull();
    expect(media![1]).toMatch(/\.tile-groups\s*\{[^}]*grid-template-columns: 3fr 4fr/);
    expect(media![1]).toMatch(/\.tile-group-3 \.tiles\s*\{[^}]*repeat\(3, 1fr\)/);
    expect(media![1]).toMatch(/\.tile-group-4 \.tiles\s*\{[^}]*repeat\(4, 1fr\)/);
  });

  it('HMS-49 REQ-4 edge: below 1280 px the groups stack (no fixed columns outside the media query)', () => {
    expect(rule('.tile-groups')).not.toContain('grid-template-columns');
  });

  it('HMS-49 REQ-5, REQ-18 (AC-5): a zero tile value uses the muted token, which meets AA on the surface', () => {
    expect(rule('.tile-value.tile-zero')).toContain('color: var(--muted)');
    expect(contrast(t['--muted']!, t['--surface']!)).toBeGreaterThanOrEqual(4.5);
  });

  it('HMS-49 REQ-18 (AC-22): slot and summary text meets AA; past slots no longer use the faint token', () => {
    const past = rule('.slot.slot-past');
    expect(past).toContain('color: var(--muted)');
    expect(past).not.toContain('--faint');
    expect(contrast(t['--muted']!, t['--bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['--muted']!, t['--neutral-tint']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['--accent-text']!, t['--accent']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['--danger']!, t['--surface']!)).toBeGreaterThanOrEqual(4.5);
    // disabled slots carry their state in text, so they are not faded below AA
    expect(rule('.slot:disabled')).toContain('opacity: 1');
  });

  it('HMS-49 REQ-18 edge (AC-22): the old faint past-slot colour would have failed AA', () => {
    expect(contrast(t['--faint']!, t['--bg']!)).toBeLessThan(4.5);
  });

  it('HMS-49 REQ-19 (AC-23): every focusable element keeps the visible focus ring and nothing removes it', () => {
    expect(rule(':focus-visible')).toContain('outline: 3px solid var(--focus)');
    expect(css).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('HMS-49 REQ-20 (AC-24): text buttons, table links and picker options give at least a 24 px target', () => {
    const small = rule('button.link, td a');
    expect(small).toContain('min-height: 24px');
    expect(small).toContain('min-width: 24px');
    expect(rule('.picker-option')).toContain('min-height: var(--control-h)');
    // the scrolling option list clips an outside ring, so the option's ring is drawn inside
    expect(rule('.picker-option:focus-visible')).toContain('outline-offset: -3px');
    expect(parseInt(t['--control-h']!, 10)).toBeGreaterThanOrEqual(24);
    // sidebar links and buttons are padded by at least the 8 px token on each side of the text
    expect(rule('.nav a')).toContain('padding: var(--sp-2) var(--sp-3)');
    expect(parseInt(t['--sp-2']!, 10)).toBeGreaterThanOrEqual(8);
  });
});

describe('HMS-48 filter controls', () => {
  it('REQ-14 (AC-15): filter inputs and selects, and the dashboard Period select, are 40 px tall', () => {
    expect(tokens()['--control-h']).toBe('40px');
    expect(rule('.filters input, .filters select, .page-head select')).toContain('height: var(--control-h)');
  });

  it('REQ-15 (AC-16): selects and date inputs drop the browser look for a CSS-drawn chevron', () => {
    const body = rule(".filters select, .page-head select, .filters input[type='date']");
    expect(body).toContain('appearance: none');
    expect(body).toContain('linear-gradient');
    expect(body).toContain('padding-right');
    expect(rule('input, select, textarea')).toContain('border-radius: var(--radius)');
    expect(rule(".filters input[type='date']::-webkit-calendar-picker-indicator")).toContain('opacity: 0');
  });

  it('REQ-15 (AC-16): the search input is wide enough for its full placeholder', () => {
    expect(rule(".filters input[type='search'], .filters input:not([type])")).toContain('width: 20rem');
  });
});
