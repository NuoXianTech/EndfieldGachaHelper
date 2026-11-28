import config from '../shared/eslint.config.js';
export default [...config, { languageOptions: { parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: import.meta.dirname } } }];
