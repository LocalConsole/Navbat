// quick syntax check of all app sources (JSX), without bundling: node tools/parse-check.js
const fs = require("fs"), path = require("path"), { parse } = require("@babel/parser");
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []);
let bad = 0;
for (const f of walk(path.join(__dirname, "../src"))) {
  try { parse(fs.readFileSync(f, "utf8"), { sourceType: "module", plugins: ["jsx"] }); } catch (e) { bad++; console.log("ERR", f, e.message); }
}
console.log(bad ? bad + " file(s) with errors" : "all sources parse");
process.exit(bad ? 1 : 0);
