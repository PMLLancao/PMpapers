// Dependency-free regression checks for the browser logic and service worker.
// Actual device/browser installability still requires an end-to-end browser check.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const date = new Date().toISOString();
const paper = {pmid:"12345", title:"Synthetic axonal transport paper", journal:"Fixture", date:date.slice(0,10), abstract:"Test", decision:"Must read", journal_tier:"Primary / trusted", why_shown:"Fixture", targets:[], models:[], methods:[]};
function feed(items) {
  return {generated_at_utc:date, top10_weekly:items, sections:{focus:{best:items,primary:items,secondary:[]}},reviews:{primary:[],secondary:[]},preprints:{papers:[]},meta:{total_unique_papers:items.length}};
}
function jsonResponse(x,headers={}) { return new Response(JSON.stringify(x),{headers}); }
const origin = "https://example.test/PMpapers/paperscope/";
async function tests() {
  const storage = new Map(), elements = new Map();
  function node(selector) {
    if (!elements.has(selector)) elements.set(selector,{textContent:"",innerHTML:"",value:"",style:{},classList:{toggle(){},add(){},remove(){}},insertAdjacentHTML(){}});
    return elements.get(selector);
  }
  let briefing = feed([paper]), offline = false;
  const context = vm.createContext({console,URL,Response,Headers,Map,Date,Set,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    document:{querySelector:node,querySelectorAll:()=>[]},navigator:{userAgent:"test"},
    window:{addEventListener(){}},location:{href:origin},setTimeout:()=>0,
    fetch:async url=> {
      if (offline) throw Error("offline");
      return jsonResponse(url.endsWith("meta.json")?{last_updated_utc:date}:briefing);
    }});
  const html = fs.readFileSync(path.join(ROOT,"paperscope/index.html"),"utf8");
  const script = html.split("<script>")[1].split("</script>")[0]
    .replace(/\nload\(\);\s*$/, "\n");
  vm.runInContext(script,context);
  await vm.runInContext("load()",context);
  assert.match(node("#content").innerHTML,/Synthetic axonal transport paper/);
  vm.runInContext('handleAction({currentTarget:{dataset:{a:"save",id:"12345"}}})',context);
  assert.equal(JSON.parse(storage.get("paperscope-hosted-v2")).savedPapers["12345"].title,paper.title);
  briefing = feed([]);
  await vm.runInContext("load()",context);
  assert.equal(vm.runInContext('savedList().length',context),1);
  vm.runInContext('state.tab="saved"; render()',context);
  assert.match(node("#content").innerHTML,/Synthetic axonal transport paper/);
  offline = true;
  await vm.runInContext("load(true)",context);
  assert.match(node("#notice").textContent,/previous briefing/);
  assert.match(node("#content").innerHTML,/Synthetic axonal transport paper/);
  vm.runInContext('handleAction({currentTarget:{dataset:{a:"save",id:"12345"}}})',context);
  assert.equal(vm.runInContext('savedList().length',context),0);
  assert.equal(JSON.parse(storage.get("paperscope-hosted-v2")).savedPapers["12345"],undefined);

  const cached = new Map(), listeners = {};
  const cache = {put:async (req,res)=>cached.set(req.url,res.clone()),
    match:async req=>cached.get(req.url)?.clone(),addAll:async()=>{}};
  let response = jsonResponse(feed([paper]));
  const sw = vm.createContext({URL,Response,Headers,Set,console,
    caches:{open:async()=>cache,keys:async()=>["unrelated","paperscope-v8"],delete:async key=>{assert.equal(key,"paperscope-v8");}},
    self:{registration:{scope:origin},addEventListener:(name,fn)=>listeners[name]=fn,clients:{claim:async()=>{}},skipWaiting:async()=>{}},
    fetch:async()=>{if(!response)throw Error("offline");return response.clone();}
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT,"paperscope/sw.js"),"utf8"),sw);
  const request={url:new URL("../data/briefing.json",origin).href,method:"GET"};
  const run = () => new Promise(resolve => listeners.fetch({request,respondWith:resolve}));
  assert.equal((await (await run()).json()).top10_weekly.length,1);
  response = jsonResponse({error:"malformed 200"});
  let saved = await run();
  assert.equal(saved.headers.get("X-PaperScope-Cache"),"offline");
  assert.equal((await saved.json()).top10_weekly[0].pmid,"12345");
  response = null;
  saved = await run();
  assert.equal(saved.headers.get("X-PaperScope-Cache"),"offline");
  assert.equal((await saved.json()).top10_weekly[0].pmid,"12345");
  let activation;
  listeners.activate({waitUntil:p=>activation=p});
  await activation;
  console.log("Frontend regression checks passed: save persistence, rollover, refresh failure, remove, invalid-response cache safety, offline fallback, scoped cache cleanup.");
}
tests().catch(e=>{console.error(e);process.exitCode=1;});
