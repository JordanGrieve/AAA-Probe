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

const config = [
  ...nextVitals,
  ...nextTs,
  a11yStrict,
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
