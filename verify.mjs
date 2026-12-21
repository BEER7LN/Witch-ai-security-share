// Run with Node.js 22+ from the repository. Browser tests are optional.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { createRequire } from 'node:module';

const root = new URL('./', import.meta.url);
const allowed = ['.gitattributes', '.gitignore', 'README.md', 'WORKFLOW.md', 'index.html', 'verify.mjs'];
const sha = data => createHash('sha256').update(data).digest('hex');
const list = readdirSync(root, {withFileTypes:true}).filter(d => d.name!=='.git');
assert.deepEqual(list.map(d=>d.name).sort(), allowed, 'Unexpected repository files');
assert(list.every(d=>d.isFile()), 'Expected regular files only');
const page = new URL('index.html', root);
const html = readFileSync(page, 'utf8');
const images = [];
const plain = html.replace(/data:image\/webp;base64,([\w+/=]+)/g, (_,b64)=>{
  const data=Buffer.from(b64,'base64');
  assert.equal(data.toString('base64'),b64);
  assert.equal(data.toString('ascii',8,16),'WEBPVP8 ');
  assert.equal(data.readUInt32LE(4)+8,data.length);
  images.push(sha(data));
  return 'APPROVED_IMAGE';
});
// Only the three reviewed illustrations are included.
assert.deepEqual(images, [
  "07b47cf646b0fd281d911e8f7b6dfc9afd7ba1ad7af806e08fd193a3dd656b67",
  "98faa7583dd1e58fc0d6a00a53f750a0059458da27e07e400405fec3298e60a0",
  "c053b6a98ffdd5adea7289d6e7fa681f7b3365cc12230689fafcaaa3858925a1"
]);
const scripts=[...plain.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
assert.equal(scripts.length,2);
assert.match(scripts[0][1],/id="reviewSeed"/);
assert.deepEqual(JSON.parse(scripts[0][2]),{book:"ai-security-public-202612",rows:[]});
assert.equal(scripts[1][1].trim(),'id="logic"');
new Script(scripts[1][2],{filename:'index.html'});
const prohibited = [
  /;base64,|UEsDB|data:application\/|<iframe\b|<object\b|<embed\b/i,
  /\b[A-Z]:[\\/]|file:\/\/|codex:\/\/|chatgpt\.com\/c\/|libfile_|(?:localhost|127\.0\.0\.1)[:/]/i,
  /\b(?:github_pat_|gh[pousr]_|sk-)[A-Za-z0-9_-]{18,}|AKIA[A-Z0-9]{16}|BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(?:fetch|WebSocket|XMLHttpRequest|sendBeacon|EventSource)\s*\(/,
  /<script[^>]+src\s*=|(?:src|poster)=["']https?:|url\(\s*['"]?https?:/i,
];
for (const pattern of prohibited) assert(!pattern.test(plain),'Review required: '+pattern);
const urls = [...new Set(plain.match(/https:\/\/[^"\s]+/g))];
for(const raw of urls){
  const u = new URL(raw);
  assert(!u.username && !u.password && ![...u.searchParams.keys()].some(k=>/token|secret|api_key|signature|password/i.test(k)));
}
console.log('Public file checks passed. Illustrations:',images.length,'HTTPS references:',urls.length);
console.log('SHA-256',sha(html));
if (!process.argv.includes('--browser')) process.exit(0);

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
try {
  const ctx=await browser.newContext({viewport:{width:1158,height:863},offline:true});
  const errors=[];
  ctx.on('request',r=>{ if(/^https?:/.test(r.url())) errors.push('External request: '+r.url()) });
  ctx.on('page',q=>q.on('pageerror',e=>errors.push(e.message)));
  const p=await ctx.newPage();
  p.setDefaultTimeout(4500);
  const action = k => p.evaluate(k=>doAction(k),k);
  const click = k => p.locator('[data-act="'+k+'"]:visible').first().click();
  await p.goto(page.href+'#brief');
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.evaluate(()=>labs.length),6);
  for(let i=0;i<6;i++) await action('lab:'+i);
  await action('report:company');
  assert.equal(await p.locator('.spoken').count(),31);
  assert.equal(await p.locator('.cgUnit').count(),13);
  assert.equal(await p.locator('.cgReportImgs .cgPic').count(),16);
  assert.equal(await p.locator('a[href*="undefined"]').count(),0);
  assert.equal(await p.locator('.entry[id^=paper]').count(),10);
  assert.deepEqual(await p.evaluate(()=>folios.map((f,i)=>
    f.num===i+1 && f.parts.length===f.cues.length && f.parts.length===f.targets.length &&
    document.getElementById("script"+i)?.innerText.includes(f.title) &&
    !!document.getElementById(f.ref)
  )),Array(31).fill(true));
  await action('slide:0');
  for (const withNotes of [false,true]) {
    if(withNotes) await click('speaker');
    const issues=await p.evaluate(async()=>{
      const issues=[];
      for(let i=0;i<folios.length;i++){
        setRoute('slides:'+i,true);
        if(i===1)revealCase(true);
        await new Promise(r=>requestAnimationFrame(r));
        const s=document.querySelector('#stage>.canvas');
        const r=sel=>s.querySelector(sel)?.getBoundingClientRect();
        const gap=r('.verdictB')?.top-r('.stagebody > :last-child')?.bottom;
        for(const a of s.querySelectorAll('img'))await a.decode();
        for(const t of folios[i].targets)if(t&&!s.querySelector(t))issues.push([i+1,t]);
        if(gap < -1 || [s,...s.querySelectorAll('.cgPic,.path-guide')].some(el=>
          el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2))issues.push([i+1,'overflow']);
      }
      return issues;
    });
    assert.deepEqual(issues,[]);
  }
  await click('speaker');
  await action('slide:1');
  await action('case:reveal');
  assert.equal(await p.locator('#stage .caseLog').count(),1);
  await action('slide:15'); await click('zoomPic:ct');
  assert.equal(await p.locator('dialog.cgZoom[open] a').count(),1);
  await p.keyboard.press('Escape');
  await action('slide:21'); await click('vote:1');
  assert.equal(await p.evaluate(()=>page),22);
  await click('next');await click('policy:fixed');
  assert.deepEqual(await p.evaluate(()=>[page,mode]),[23,'fixed']);
  await action('slide:30');await click('speaker');
  await p.waitForTimeout(300);
  const before=await p.locator('#stage').boundingBox();
  await click('pencil');await p.waitForTimeout(250);
  assert.deepEqual(await p.locator('#stage').boundingBox(),before);
  assert((await p.locator('body').innerText()).includes('第 31 / 31 页逐字稿'));
  const mobile=await ctx.newPage();
  await mobile.setViewportSize({width:390,height:844});
  await mobile.goto(page.href+'#slides:30');
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log('Offline browser checks passed: 31 slides, 31 scripts, 16 guides, 6 labs, 10 readings.');
} finally { await browser.close(); }
