import { readFileSync, writeFileSync } from "node:fs";
const assets = new URL("../public/lockin/",import.meta.url);
const read = path => readFileSync(new URL(path,assets),"utf8");
const output = process.argv[2] ?? "LockIn-Preview.html";
const mobile = process.argv.includes("--mobile");
const testDate = process.argv.includes("--test-date");
const style = read("app.css");
const favicon = "data:image/svg+xml;base64,"+Buffer.from(read("icon.svg")).toString("base64");
const exports = input => [...input.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(match=>match[1]).join(",");
function wrap(name,code) {
  const source = code.replace(/import\s*\{([\s\S]*?)\}\s*from "\.\/(\w+)\.mjs";/g,(_,names,module)=>"const {"+names+"}=bundle_"+module+";")
    .replace(/^export /gm,"").replaceAll("/lockin/icon.svg",favicon);
  return "const bundle_"+name+"=(()=>{\n"+source+"\nreturn {"+exports(code)+"};\n})();";
}
const scripts = ["domain","adapter","views","app"].map(module=>wrap(module,read(module+".mjs"))).join("\n");
const prefix = testDate ? "const OriginalDate=Date; Date=class extends OriginalDate { constructor(...args){ super(...(args.length?args:[Date.now()])); } static now(){return OriginalDate.now()+offset;} }; const offset=OriginalDate.parse('2026-12-23T15:00:00Z')-OriginalDate.now();\n" : "";
const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LockIn · Placement Planner</title><style>'+style+'</style></head><body><div id="app" data-preview="true"><div class="boot">Loading LockIn…</div></div><script>'+prefix+(testDate ? scripts.replaceAll("lockin.preview.v1","lockin.qa.v1").replaceAll("lockin.timer.v1:","lockin.qa.timer.v1:") : scripts).replaceAll("</script","<\\/script")+'</script></body></html>';
if (!mobile) writeFileSync(output,html);
else writeFileSync(output,'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>LockIn · Mobile viewport</title><style>body{margin:0;background:#111316}iframe{display:block;border:0;width:390px;height:1024px}</style></head><body><iframe aria-label="LockIn mobile viewport" src="./"></iframe></body></html>');

