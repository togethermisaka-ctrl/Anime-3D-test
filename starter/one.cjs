// 用法: node one.cjs <页面> <期望后端|any> [像素输出文件]   环境变量 GPU=1 表示真实显卡
// 退出码: 0 通过; 3 后端不符(静默退回); 4 页面报错或超时; 5 画面空白/表情没变化
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),p=require('path');
const [,,page,want,out]=process.argv,gl=want==='webgl2';
const A=process.env.GPU?'--no-sandbox --ignore-gpu-blocklist --enable-gpu --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan --disable-vulkan-surface --disable-gpu-compositing' // 最后一项必需：不加时上下文启动后会丢一次，见 docs/webgpu-colab.md
 :gl?'--use-angle=swiftshader':want==='webgpu'?'--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader'
 :'--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-video-capture='+__dirname+'/out/cam.y4m';
const srv=http.createServer((q,s)=>{const f=p.join(__dirname,decodeURIComponent(q.url.split('?')[0]));fs.readFile(f,(e,d)=>{s.writeHead(e?404:200,{'content-type':/\.m?js$/.test(f)?'text/javascript':f.endsWith('.wasm')?'application/wasm':'text/html'});s.end(d)})}).listen(0,'127.0.0.1',async()=>{
 let code=0,b;try{b=await chromium.launch({...(process.env.GPU?{channel:'chromium'}:{}),args:A.split(' ')});const g=await b.newPage();
 g.on('pageerror',e=>console.log('PAGEERROR',e.message.slice(0,200)));
 await g.goto(`http://127.0.0.1:${srv.address().port}/${page}${gl?'?gl':''}`);await g.waitForFunction('window.R',null,{timeout:40000});
 const r=await g.evaluate('window.R');console.log(page,want,JSON.stringify(r));
 if(r.err)code=4;else if(want!=='any'&&r.be!==want)code=3;else if(r.colors!==undefined&&(r.colors<5||!r.jawDiffPx))code=5;else if(r.faces===0)code=5;
 const P=await g.evaluate('window.P');if(P&&out&&!code){fs.mkdirSync(p.dirname(out),{recursive:true});fs.writeFileSync(out,Buffer.from(P))}
 }catch(e){console.log('FAIL',String(e.message||e).slice(0,300));code=4}finally{await b?.close();srv.close();process.exitCode=code}});
