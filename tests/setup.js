const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Load config.js and utils.js into global scope using vm.runInThisContext
// This makes all const/function declarations globally accessible
const files = ['config.js', 'utils.js', 'render.js'];
for (const file of files) {
  const code = fs.readFileSync(path.resolve(__dirname, '..', 'assets', file), 'utf8');
  vm.runInThisContext(code, { filename: `assets/${file}` });
}
