const { defineConfig, globalIgnores } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['android', 'dist', 'worker', 'modules/*/core-tests', '.expo']),
  expo,
]);
