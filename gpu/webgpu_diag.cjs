// 查无头 Chromium 里 WebGPU 静默退回、WebGL 2 回读失败的原因。每次都开新浏览器，两个后端交替。
// 用法: node webgpu_diag.cjs <参数组> <每后端次数> <输出json>   GPU=1 表示真实显卡。只统计不判对错，跑完即退出码 0
const {chromium}=require(require.resolve('playwright',{paths:[__dirname+'/../starter',process.cwd()]}));
const http=require('http'),fs=require('fs'),p=require('path'),os=require('os');
const [,,group,N,out]=process.argv,root=p.join(__dirname,'../starter');
const base=process.env.GPU?['--no-sandbox','--ignore-gpu-blocklist','--enable-gpu','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=vulkan','--disable-vulkan-surface']
 :['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--use-angle=swiftshader'];
const swap=(a,b)=>base.map(x=>x===a?b:x).filter(Boolean);
const G={base,                                                   // 现用参数，作对照
 nowatchdog:[...base,'--disable-gpu-watchdog'],                  // 猜测：显卡进程启动慢，被看门狗杀掉
 nosandbox:[...base,'--disable-gpu-sandbox'],                    // 猜测：显卡进程沙箱偶尔打不开 /dev/nvidia*
 inprocess:[...base,'--in-process-gpu'],                         // 猜测：显卡进程的启动与重启有竞争
 anglegl:swap('--use-angle=vulkan','--use-angle=gl-egl'),        // 猜测：ANGLE 与 Dawn 抢同一个 Vulkan 驱动
 nocomposite:[...base,'--disable-gpu-compositing']};             // 猜测：无窗口时合成器先丢了上下文
// bench.html 自己会先问一次适配器，恰好掩盖"首次为空"；vrm.html 不会。vrm 组复现故障，vrmwarm 组先等适配器就绪再开页面
G.vrm=G.vrmwarm=base;G.vrmnocomp=G.nocomposite;const pageName=group.startsWith('vrm')?'vrm.html':'bench.html';
if(!G[group])throw Error('未知参数组 '+group);
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html'};
const srv=http.createServer((q,s)=>fs.readFile(p.join(root,decodeURIComponent(q.url.split('?')[0])),(e,d)=>{if(/warm\.html/.test(q.url)){e=null;d='<!doctype html><title>warm</title>'}s.writeHead(e?404:200,{'content-type':types[p.extname(q.url.split('?')[0])]||'application/octet-stream'});s.end(d)}));
// 只留与显卡有关的浏览器日志
const keep=/gpu|vulkan|dawn|angle|egl|context|lost|crash|watchdog|sandbox/i;
async function once(want,port){
 const t=Date.now(),log=p.join(os.tmpdir(),`chrome-${process.pid}-${t}.log`),r={want,console:[]};let b;
 try{
  b=await chromium.launch({...(process.env.GPU?{channel:'chromium'}:{}),args:[...G[group],'--enable-logging','--log-file='+log,'--vmodule=*gpu*=1,*dawn*=1'],timeout:15000});
  const g=await b.newPage();
  g.on('console',m=>r.console.length<8&&r.console.push(m.text().slice(0,300)));g.on('pageerror',e=>r.console.push('PAGEERROR '+e.message.slice(0,300)));
  if(group==='vrmwarm'){await g.goto(`http://127.0.0.1:${port}/warm.html`);
   r.warm=await g.evaluate(async()=>{const t=performance.now();for(let n=1;n<=40;n++){if(await navigator.gpu.requestAdapter())return{tries:n,ms:Math.round(performance.now()-t)};await new Promise(f=>setTimeout(f,50))}return{tries:-1}})}
  await g.goto(`http://127.0.0.1:${port}/${pageName}${want==='webgl2'?'?gl':''}`);
  await g.waitForFunction('window.R',null,{timeout:12000});r.page=await g.evaluate('window.R');
  // 退回发生后再问一次适配器：现在有 → 时序问题；仍没有 → 显卡进程已放弃 WebGPU
  r.again=await g.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter();return a?(a.info.vendor+' '+a.info.architecture).trim():null});
  r.status=r.page.err?'error':r.page.be!==want?'fallback':r.page.colors!==undefined&&(r.page.colors<5||!r.page.jawDiffPx)?'blank':'ok';
 }catch(e){r.status='fail';r.err=String(e.message||e).slice(0,300)}
 if(b&&r.status!=='ok')try{const g=await b.newPage();await g.goto('chrome://gpu',{timeout:4000});await g.waitForTimeout(700);
  r.gpu=(await g.evaluate(()=>{const f=n=>(n.shadowRoot?[...n.shadowRoot.childNodes]:[...n.childNodes]).map(x=>x.nodeType===3?x.data:/STYLE|SCRIPT/.test(x.nodeName)?'':f(x)).join(' ');return f(document.body)})).replace(/\s+/g,' ').slice(0,4000)}catch(e){r.gpu='打不开: '+String(e.message).slice(0,100)}
 await b?.close().catch(()=>{});
 if(fs.existsSync(log)){if(r.status!=='ok')r.log=fs.readFileSync(log,'utf8').split('\n').filter(l=>keep.test(l)).slice(0,40).map(l=>l.slice(0,300));fs.unlinkSync(log)}
 r.s=+((Date.now()-t)/1000).toFixed(1);return r}
srv.listen(0,'127.0.0.1',async()=>{
 const runs=[],sum={};
 for(let i=0;i<2*N;i++){const r=await once(i%2?'webgl2':'webgpu',srv.address().port);runs.push(r);
  const k=r.want+':'+r.status;sum[k]=(sum[k]||0)+1;
  if(out){fs.mkdirSync(p.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({group,args:G[group],sum,runs},null,1))}}   // 每次都落盘，超时也留得下证据
 console.log('DIAG',group,JSON.stringify(sum),'平均每次',(runs.reduce((a,r)=>a+r.s,0)/runs.length).toFixed(1)+'s');srv.close()});
