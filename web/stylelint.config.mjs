// Stylelint keeps the stylesheets on the design tokens in src/app/tokens.css.
//
// - tokens.css is the one file where a colour, font size, weight, family, line height, letter
//   spacing, radius, border width, space, layer or motion timing is written as a raw value.
// - Everywhere else a colour of any kind (hex, a name, rgb(), hsl()...) is refused, the
//   properties below must use var(--…), and media queries use only the five breakpoints.
//
// See STANDARDS.md, "CSS: tokens only".

/** Keywords that are not design decisions: resets, and the system colours of forced-colours mode. */
const KEYWORDS =
  /^(0|inherit|initial|unset|revert|none|currentcolor|transparent|auto|normal|thin|medium|thick|Canvas|CanvasText|Highlight|HighlightText|LinkText|VisitedText|ActiveText|ButtonText|ButtonFace|ButtonBorder|GrayText|Field|FieldText|Mark|MarkText|AccentColor|AccentColorText|SelectedItem|SelectedItemText)$/i;

/** A value that uses a token: `var(--text-sm)`, `calc(-1 * var(--space-2))`. */
const USES_A_TOKEN = /var\(--/;

/**
 * Spacing that scales with the text it sits in, under 1em: the padding inside a badge or a
 * piece of inline code, which a rem token can't do.
 */
const TEXT_RELATIVE = /^-?0?\.\d+em$/;

/** A one-pixel nudge: lining an element's border up with its neighbour's. */
const HAIRLINE = /^-?1px$/;

/** A printed page's margin, in millimetres (only @page uses mm). */
const PRINT_MARGIN = /^\d+(\.\d+)?mm$/;

/** Margins and paddings, shorthand and every side. */
const SPACING_MARGIN_PADDING = /^(margin|padding)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/;

/** Gaps between grid and flex items. */
const SPACING_GAP = /^(row-|column-)?gap$/;

/** How long a transition or animation takes, waits and eases: tokens too (--lift-*, --fold-*). */
const MOTION = /^(transition|animation)-(duration|delay|timing-function)$/;

/** No time at all, and CSS's own named easings, which are words rather than tuned numbers. */
const MOTION_KEYWORDS = /^(0m?s|linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end)$/;

/** The breakpoints, as tokens.css lists them. */
const BREAKPOINTS = ["30rem", "48rem", "56rem", "64rem", "80rem"];

/** @type {import("stylelint").Config} */
const config = {
  plugins: ["stylelint-declaration-strict-value"],
  ignoreFiles: ["out/**", "out-scan/**", ".next/**", "node_modules/**"],
  rules: {
    // No raw colours outside tokens.css: not in a rule, not inside a border or shadow shorthand.
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color"],
    // Type, shape, layers, and the width of every border and outline take a token. Shorthands
    // (border: 1px solid …, padding: a b) are expanded and each part checked. The plugin takes
    // patterns as "/…/flags" strings: String() of a RegExp is exactly that.
    "scale-unlimited/declaration-strict-value": [
      [
        "font-size",
        "font-weight",
        "font-family",
        "line-height",
        "letter-spacing",
        "z-index",
        /radius$/,
        /^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-width$/,
        "outline-width",
        "outline-offset",
        SPACING_MARGIN_PADDING,
        SPACING_GAP,
        MOTION,
      ].map(String),
      {
        // The allowances for text-relative, hairline and print values are for spacing only:
        // "" is every other property.
        ignoreValues: {
          "": [USES_A_TOKEN, KEYWORDS].map(String),
          [String(SPACING_MARGIN_PADDING)]: [USES_A_TOKEN, KEYWORDS, TEXT_RELATIVE, HAIRLINE, PRINT_MARGIN].map(String),
          [String(SPACING_GAP)]: [USES_A_TOKEN, KEYWORDS, TEXT_RELATIVE].map(String),
          [String(MOTION)]: [USES_A_TOKEN, KEYWORDS, MOTION_KEYWORDS].map(String),
        },
        ignoreFunctions: false,
        expandShorthand: true,
        disableFix: true,
        message: 'Use a design token from tokens.css, var(--…), for "${property}", not "${value}".',
      },
    ],
    // And every length, wherever it is: no raw px, rem, ch or print unit in any declaration but a
    // hairline (1px) and a printed page's mm. What is sized by its own text (em), its box (%, fr)
    // or the window (vh, vw) isn't a design value.
    "declaration-property-value-disallowed-list": {
      "/.*/": [/(?<![\w.-])(?!-?1px\b)-?\d*\.?\d+(px|rem|ch|pt|cm|in)\b/],
    },
    // Only the five breakpoints, written as ranges: (width < 48rem), (width >= 48rem).
    "media-feature-name-value-allowed-list": {
      width: BREAKPOINTS,
      height: ["25rem"],
    },
    "media-feature-name-disallowed-list": ["min-width", "max-width", "min-height", "max-height"],
  },
  overrides: [
    {
      // The tokens themselves.
      files: ["src/app/tokens.css"],
      rules: {
        "color-no-hex": null,
        "color-named": null,
        "function-disallowed-list": null,
        "declaration-property-value-disallowed-list": null,
      },
    },
  ],
  reportNeedlessDisables: true,
  reportInvalidScopeDisables: true,
  reportDescriptionlessDisables: true,
};

export default config;
