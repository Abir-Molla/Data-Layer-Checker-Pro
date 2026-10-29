import {spawn} from 'node:child_process'; import fs from 'node:fs';
const CH=process.env.HOME+"/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const jobs=JSON.parse(process.argv[2]);
const p=spawn(CH,['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port=9444','--user-data-dir=/tmp/sn'+Date.now(),'about:blank'],{stdio:'ignore'});
await new Promise(r=>setTimeout(r,2500));
const list=await (await fetch('http://127.0.0.1:9444/json/list')).json();
const ws=new WebSocket(list.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
for (const [url,w,h,out] of jobs){ await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false}); await send('Page.navigate',{url}); await new Promise(r=>setTimeout(r,900)); const s=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out,Buffer.from(s.result.data,'base64')); }
p.kill(); process.exit(0);
