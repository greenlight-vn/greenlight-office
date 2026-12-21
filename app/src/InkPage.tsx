import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pdfPageJpeg } from './viewers';

type Point = {x:number;y:number};
type Props = {base:ArrayBuffer;index:number;vi:boolean;close:()=>void;save:(data:ArrayBuffer)=>void};
export default function InkPage({base,index,vi,close,save}:Props) {
  const [src,setSrc] = useState('');
  const [lines,setLines] = useState<Point[][]>([]);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const pen = useRef<number|null>(null);
  useEffect(()=>{
    let active=true, url='';
    pdfPageJpeg(base,index,120).then(({jpeg})=>{
      if(active) { url=URL.createObjectURL(new Blob([new Uint8Array(jpeg)],{type:'image/jpeg'})); setSrc(url); }
    }).catch(()=>{if(active)setError(true)});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url)};
  },[base,index]);
  async function apply(){
    setBusy(true);
    try {
      const {PDFDocument,rgb}=await import('pdf-lib');
      const doc=await PDFDocument.load(base);
      const page=doc.getPage(index);
      const {x,y,width:w,height:h}=page.getCropBox();
      const angle=(page.getRotation().angle%360+360)%360;
      function convert({x:u,y:v}:Point){
        const [a,b]=angle===90?[v,u]:angle===180?[1-u,v]:angle===270?[1-v,1-u]:[u,1-v];
        return {x:x+a*w,y:y+b*h};
      }
      for(const path of lines) for(let i=1;i<path.length;i++){
        page.drawLine({start:convert(path[i-1]),end:convert(path[i]),thickness:1.6,color:rgb(.06,.18,.55)});
      }
      save((await doc.save()).buffer as ArrayBuffer);
    } catch {setError(true);setBusy(false)}
  }
  function point(e:React.PointerEvent<SVGSVGElement>){
    const box=e.currentTarget.getBoundingClientRect();
    const limit=(v:number)=>Math.max(0,Math.min(1,v));
    return {x:limit((e.clientX-box.left)/box.width),y:limit((e.clientY-box.top)/box.height)};
  }
  return createPortal(<div role="dialog" aria-modal="true" style={{position:'fixed',inset:0,zIndex:99999,background:'#e1e6eb',display:'flex',flexDirection:'column',color:'#132f26'}}>
    <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',padding:12,background:'white'}}>
      <button disabled={busy} onClick={close}>{vi?'Hủy':'Cancel'}</button>
      <strong style={{flex:1}}>{vi?'Ký tay · Trang':'Sign · Page'} {index+1}</strong>
      <button disabled={busy||!lines.length} onClick={()=>setLines(lines.slice(0,-1))}>{vi?'Hoàn tác':'Undo'}</button>
      <button disabled={busy||!lines.some(l=>l.length>1)} onClick={apply}>{vi?'Áp dụng':'Apply'}</button>
    </div>
    {error && <p role="alert">{vi?'Không thể xử lý trang PDF này.':'Could not process this page.'}</p>}
    <div style={{overflow:'auto',flex:1,paddingRight:30}}>
      {src ? <div style={{position:'relative',margin:'8px auto',width:'100%',maxWidth:960}}>
        <img src={src} alt="" style={{width:'100%',display:'block'}}/>
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none',cursor:'crosshair'}}
          onPointerDown={e=>{if(pen.current!==null||busy)return;pen.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);setLines(old=>[...old,[p]])}}
          onPointerMove={e=>{if(pen.current!==e.pointerId)return;const p=point(e);setLines(old=>[...old.slice(0,-1),[...old[old.length-1],p]])}}
          onLostPointerCapture={e=>{if(pen.current===e.pointerId)pen.current=null}}>
          {lines.map((l,i)=><polyline key={i} points={l.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke="#102e8c" vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinecap="round"/>)}
        </svg>
      </div> : !error && <p>…</p>}
    </div>
    <div style={{padding:10,textAlign:'center'}}>{vi?'Viết lên trang để ký. Dùng thanh cuộn bên phải để di chuyển.':'Draw on the page to sign. Scroll using the right edge.'}</div>
  </div>,document.body);
}
