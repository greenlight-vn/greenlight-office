import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const dir = 'mobile/build/scan-test';
execFileSync('unzip',['-oq','mobile/assets/web.zip','ocr/*','-d',dir]);
const server = createServer((req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if(!/^\/ocr\/[a-zA-Z0-9_.-]+$/.test(path)) return res.writeHead(404).end();
  try {
    const bytes=readFileSync(dir+path);
    res.setHeader('Content-Type',path.endsWith('.js')?'application/javascript':path.endsWith('.html')?'text/html':'application/octet-stream');
    res.end(bytes);
  } catch {res.writeHead(404).end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  page.on('console',m=>console.log(m.text().slice(0,180)));
  page.on('pageerror',e=>console.error(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/ocr/scan.html');
  const result=await page.evaluate(async()=>{
    const c=document.createElement('canvas');c.width=960;c.height=160;
    const ctx=c.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,960,160);
    ctx.fillStyle='black';ctx.font='60px Arial';ctx.fillText('Tài liệu tiếng Việt 123',45,100);
    return new Promise(resolve=>{
      window.ScanText={postMessage:msg=>resolve(JSON.parse(msg))};
      setTimeout(()=>resolve({timeout:true}),45000);
      window.readScan(c.toDataURL('image/jpeg').split(',')[1]);
    });
  });
  console.log(result);
  assert.match(result.text,/tiếng Việt 123/i);
} finally {await browser?.close();server.close()}
