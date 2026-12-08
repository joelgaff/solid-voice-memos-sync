import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import obsidianmd from "eslint-plugin-obsidianmd"

export default defineConfig([
  globalIgnores(["node_modules", "main.js", "build.mjs", "e2e", "tests", "eslint.config.mjs"]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: { allowDefaultProject: ["eslint.config.*"] } },
    },
    // the community directory also checks API use against manifest.json's minAppVersion
    rules: { "obsidianmd/no-unsupported-api": "error" },
  },
])
