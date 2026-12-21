import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch({channel:'chrome'});
try {
 const page = await browser.newPage();
 await page.setContent(`<!DOCTYPE html><html class="gl-mobile gl-tablet gl-android"><body><div class="app" style="height:100vh;display:flex;flex-direction:column"><div class="docwin m-edit kind-writer"><header class=m-top><button class=m-icon></button><div class=m-title><b>E6-U5.docx</b><span>Chưa lưu</span></div><button class=m-icon>+</button><button class=m-icon>+</button><button class=m-icon>+</button><button class=m-icon>+</button></header><div class=ribbon><div class=ribbon-tabs><button class="rtab on">Trang chủ</button><button class=rtab>Chèn</button><span class=rtab-right>AI</span></div></div><div class="doc-area edit-area"><div class="writer view-print"><div class=ribbon-body><div class=rgroup><div class=rgroup-items><div class=rcol><div class=rrow><button class=rb>ABC</button></div><div class=rrow><button class=rb>ABC</button></div><div class=rrow><button class=rb>ABC</button></div></div></div></div></div><div class=writer-main><div class=writer-canvas><div class=ruler-h-wrap><div class=ruler-h style="width:794px;height:22px"><span class=rt-num>10</span></div></div><div class=writer-page style="width:794px;min-height:3200px"><div style="position:relative;z-index:999;height:1000px">abc</div></div></div></div></div></div></div></div></body></html>`);
 for (const file of ['index','App','modern','mobile']) await page.addStyleTag({path:'app/src/'+file+'.css'});
 for(const [width,height] of [[1280,800],[800,600],[600,400],[800,1280]]) {
  await page.setViewportSize({width,height});
  for(const zoom of [width/794,2,3,4]){
    const result=await page.evaluate(z=>{const el=x=>document.querySelector('.'+x),box=x=>el(x).getBoundingClientRect(),c=el('writer-canvas');for(const k of ['ruler-h-wrap','writer-page'])el(k).style.setProperty('--z',z);
    c.scrollTop=300;let ok=true;
    for(let left of [0,c.scrollWidth/2,1e6]){c.scrollLeft=left; const r=box('ruler-h-wrap'),page=box('writer-page');ok&&=r.left<=1&&r.right>=c.clientWidth-1&&Math.abs(page.left-box('ruler-h').left)<2&&[5,c.clientWidth-6].every(x=>document.elementFromPoint(x,r.top+10)?.closest('.ruler-h-wrap')!=null)}
    return [box('ruler-h-wrap').bottom,ok,box('ruler-h').height,box('ribbon-body').height,box('ruler-h-wrap').width,box('writer-page').width]},zoom);
    console.log(width,height,zoom,result);
    assert.ok(result[1],'ruler covers both edges at each scroll offset');
    assert.ok(Math.abs(result[2]-22)<1);
    if(width>height) assert.ok(result[0]<=110);
    else assert.equal(result[3],90);
  }
 }

 // Only the viewer footer should shrink. Keep the same viewport and loaded app styles.
 for (const os of ['android', 'ios']) {
  for (const [width, height] of [[320,568],[390,844],[844,390],[768,1024],[1280,800]]) {
   await page.setViewportSize({width,height});
   for (const editable of [true,false]) {
    const result = await page.evaluate(({os,editable}) => {
      const html = document.documentElement;
      html.className = 'gl-mobile ' + (Math.min(innerWidth,innerHeight) >= 600 ? 'gl-tablet' : 'gl-phone');
      const labels = ['Vừa màn hình','Xoay',...(editable ? ['Chỉnh sửa'] : []),'Chia sẻ'];
      document.querySelector('.app').innerHTML = '<div class="docwin m-view"><div class="doc-area"></div><nav class="m-bottom"></nav></div>';
      const bar = document.querySelector('.m-bottom');
      bar.innerHTML = labels.map(label => '<button class="' + (label === 'Chia sẻ' ? 'primary' : '') + '"><svg width="18" height="18"></svg><span>' + label + '</span></button>').join('');
      const area = document.querySelector('.doc-area');
      const before = area.clientHeight;
      const oldHeight = bar.offsetHeight;
      html.classList.add('gl-' + os);
      return {oldHeight, height:bar.offsetHeight, gain:area.clientHeight-before,
        sizes:[...bar.querySelectorAll('span')].map(s=>[s.scrollWidth,s.clientWidth,s.parentElement.clientHeight,s.parentElement.scrollHeight]),
        fits:[...bar.querySelectorAll('span')].every(s => s.scrollWidth <= s.clientWidth && s.parentElement.clientHeight >= 24 && s.parentElement.scrollHeight <= s.parentElement.clientHeight)};
    }, {os,editable});
    console.log(os,width,height,editable,result);
    assert.equal(result.height,26);
    assert.equal(result.gain,result.oldHeight-26);
    assert.ok(result.gain >= 20 && result.fits);
   }
  }
 }
} finally { await browser.close(); }
