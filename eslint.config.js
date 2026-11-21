// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    // Edge Functions are Deno code, checked by `deno test` (npm run test:functions).
    ignores: ['dist/*', 'coverage/*', 'artifacts/*', '.expo/*', 'supabase/functions/**'],
  },
]);
