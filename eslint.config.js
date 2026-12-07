import {defineConfig} from "eslint/config"
import tseslint from "typescript-eslint"
import stylistic from "@stylistic/eslint-plugin"

export default defineConfig(
  {ignores: ["dist", "node_modules", "src-tauri", "apo"]},
  {
    files: ["**/*.{js,ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {ecmaFeatures: {jsx: true}},
    },
    plugins: {"@stylistic": stylistic},
    rules: {
      "@stylistic/semi": ["warn", "never"],
      "@stylistic/indent": ["warn", 2],
      "@stylistic/jsx-indent-props": ["warn", 2],
      "@stylistic/list-style": ["warn", {overrides: {"{}": "off", "[]": "off", "()": "off", "<>": "off", ImportDeclaration: {singleLine: {spacing: "never"}}}}],
    },
  },
)
