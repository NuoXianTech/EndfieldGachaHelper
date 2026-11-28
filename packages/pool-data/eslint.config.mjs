import config from '../shared/eslint.config.js';
import tseslint from 'typescript-eslint';
export default [
  ...config,
  { languageOptions: { parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: import.meta.dirname } } },
  { ...tseslint.configs.disableTypeChecked, files: ['tools/**/*.mjs', 'test/**/*.mjs', 'test/**/*.cjs'] },
  { files: ['test/**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
];
