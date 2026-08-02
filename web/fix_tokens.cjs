const fs = require('fs');
const path = require('path');
function walk(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    file = path.join(dir, file);
    const stat = fs.statSync(file);
    if (stat && stat.isDirectory()) {
      results = results.concat(walk(file));
    } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
      results.push(file);
    }
  });
  return results;
}
const files = walk('c:/Users/sarth/Desktop/SU INDUCTION APP/SiliconInduction/web/src');
files.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  if (content.includes("localStorage.getItem('token')") && !content.includes("sessionStorage.getItem('token')")) {
    content = content.replace(/localStorage\.getItem\('token'\)/g, "(localStorage.getItem('token') || sessionStorage.getItem('token'))");
    fs.writeFileSync(file, content);
    console.log('Updated', file);
  }
});
