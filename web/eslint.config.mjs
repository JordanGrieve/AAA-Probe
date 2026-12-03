import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

// eslint-config-next registers the jsx-a11y plugin already but turns on only six of its rules,
// as warnings. This turns on its strict set, as errors (STANDARDS.md, "Accessibility in code").
// The plugin is not registered a second time: only its rules are taken.
const a11yStrict = {
  files: ["src/**/*.tsx"],
  rules: {
    ...jsxA11y.flatConfigs.strict.rules,
    // As in the plugin's recommended set: a <canvas> may be an image (the colour swatches are,
    // with a label naming both colours).
    "jsx-a11y/no-interactive-element-to-noninteractive-role": [
      "error",
      { tr: ["none", "presentation"], canvas: ["img"] },
    ],
    // A region that scrolls takes focus so a keyboard can scroll it (2.1.1): a wide table, a
    // tall screenshot. Each is a named role="region".
    "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: [], roles: ["tabpanel", "region"] }],
    // As in the recommended set: only click and key handlers make an element interactive. Drag
    // and drop on the drop zone is extra; its buttons and file inputs do the same job.
    "jsx-a11y/no-static-element-interactions": [
      "error",
      {
        allowExpressionValues: true,
        handlers: ["onClick", "onMouseDown", "onMouseUp", "onKeyPress", "onKeyDown", "onKeyUp"],
      },
    ],
  },
};

// The classes the shared components draw (STANDARDS.md, "Components: reuse before writing"): a
// button, a card or a tag written by hand skips the component, so its props, its native element
// and its fixes stop reaching that copy. They are refused as a word of a className, in a string or
// a template, anywhere but the component that owns them. The old names (pill, state-tag,
// level-box, rule-tile) are refused too, so they don't come back.
const OWNED_CLASS =
  "/(^|\\s)(button|button-primary|button-small|button-large|card|tag|tag-[a-z-]+|state-tag|pill|level-box|rule-tile)(\\s|$)/";
// A colour written in markup (fill="#3730a3") skips tokens.css, where every colour of the site is
// (STANDARDS.md, "CSS: tokens only"): draw it from CSS on a token, or with currentColor.
const HEX_COLOUR = "/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i";
const noHexInMarkup = {
  selector: `JSXAttribute Literal[value=${HEX_COLOUR}]`,
  message: "Use a colour token from tokens.css, through CSS or currentColor, not a hex colour in markup.",
};

const ownedClasses = {
  files: ["src/**/*.tsx"],
  ignores: ["src/components/ui/Button.tsx", "src/components/ui/Card.tsx", "src/components/ui/Tag.tsx"],
  rules: {
    "no-restricted-syntax": [
      "error",
      noHexInMarkup,
      {
        selector: `JSXAttribute[name.name="className"] Literal[value=${OWNED_CLASS}]`,
        message:
          "Use the component that owns this class (Button, ButtonLink, Card, Tag, StateTag, LevelTag in src/components/ui/).",
      },
      {
        selector: `JSXAttribute[name.name="className"] TemplateElement[value.raw=${OWNED_CLASS}]`,
        message:
          "Use the component that owns this class (Button, ButtonLink, Card, Tag, StateTag, LevelTag in src/components/ui/).",
      },
    ],
  },
};

// The components that own those classes still take no hex colour in their markup.
const ownersNoHex = {
  files: ["src/components/ui/Button.tsx", "src/components/ui/Card.tsx", "src/components/ui/Tag.tsx"],
  rules: { "no-restricted-syntax": ["error", noHexInMarkup] },
};

// Links go through SiteLink (or ButtonLink, which is one): it chooses next/link for a page of this
// site and a plain <a> for a place on a page, so following a #link moves focus there
// (ENGINEERING.md §5). next/link imported anywhere else skips that choice; with a # it only scrolls.
const linksThroughSiteLink = {
  files: ["src/**/*.{ts,tsx}"],
  ignores: ["src/components/ui/SiteLink.tsx"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          {
            name: "next/link",
            message: "Use SiteLink or ButtonLink (src/components/ui/): a link with a # must be a plain <a>.",
          },
        ],
      },
    ],
  },
};

const config = [
  ...nextVitals,
  ...nextTs,
  a11yStrict,
  ownedClasses,
  ownersNoHex,
  linksThroughSiteLink,
  {
    rules: {
      // The site is a static export (next.config.ts, output: "export"): next/image's optimiser
      // doesn't run, and the screenshots it shows are blob: and API addresses. <img> is right.
      "@next/next/no-img-element": "off",
    },
  },
  {
    ignores: [
      ".next/**",
      "out/**",
      "out-scan/**",
      "src/generated/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
];

export default config;
