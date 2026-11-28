// Stylelint keeps the stylesheets on the design tokens in src/app/tokens.css.
//
// - tokens.css is the one file where a colour, font size, weight, family, radius or layer is
//   written as a raw value.
// - Everywhere else a colour of any kind (hex, a name, rgb(), hsl()...) is refused, and the
//   single-value properties below must use var(--…).
//
// See STANDARDS.md, "CSS: tokens only".

/** Keywords that are not design decisions: resets, and the system colours of forced-colours mode. */
const KEYWORDS =
  /^(0|inherit|initial|unset|revert|none|currentcolor|transparent|auto|normal|Canvas|CanvasText|Highlight|HighlightText|LinkText|VisitedText|ActiveText|ButtonText|ButtonFace|ButtonBorder|GrayText|Field|FieldText|Mark|MarkText|AccentColor|AccentColorText|SelectedItem|SelectedItemText)$/i;

/** A value that uses a token: `var(--text-sm)`. */
const USES_A_TOKEN = /var\(--/;

/** @type {import("stylelint").Config} */
const config = {
  plugins: ["stylelint-declaration-strict-value"],
  ignoreFiles: ["out/**", "out-scan/**", ".next/**", "node_modules/**"],
  rules: {
    // No raw colours outside tokens.css: not in a rule, not inside a border or shadow shorthand.
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color"],
    // Single-value properties take a token. (The plugin splits shorthands such as
    // `border: 1px solid var(--…)` word by word, so shorthands are covered by the colour rules
    // above instead.) The plugin takes patterns as "/…/flags" strings: String() of a RegExp is that.
    "scale-unlimited/declaration-strict-value": [
      ["font-size", "font-weight", "font-family", "z-index", /radius$/].map(String),
      {
        ignoreValues: [USES_A_TOKEN, KEYWORDS].map(String),
        ignoreFunctions: false,
        disableFix: true,
        message: 'Use a design token from tokens.css, var(--…), for "${property}", not "${value}".',
      },
    ],
  },
  overrides: [
    {
      // The tokens themselves.
      files: ["src/app/tokens.css"],
      rules: {
        "color-no-hex": null,
        "color-named": null,
        "function-disallowed-list": null,
      },
    },
  ],
  reportNeedlessDisables: true,
  reportInvalidScopeDisables: true,
  reportDescriptionlessDisables: true,
};

export default config;
