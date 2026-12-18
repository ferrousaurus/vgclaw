import reactYouMightNotNeedAnEffect from "eslint-plugin-react-you-might-not-need-an-effect";
import { defineConfig } from "oxlint";

export default defineConfig({
  jsPlugins: ["eslint-plugin-react-you-might-not-need-an-effect"],

  plugins: ["react", "react-perf", "promise", "vitest", "typescript", "oxc"],
  rules: {
    "react/rules-of-hooks": "error",
    ...reactYouMightNotNeedAnEffect.configs.strict.rules,
  },
});
