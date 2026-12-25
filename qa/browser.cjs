const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const host=process.env.YIJING_URL||'http://127.0.0.1:18766'
const out=path.resolve(__dirname,'out')
fs.mkdirSync(out,{recursive:true})
const errors=[]
async function browser(){
  return chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_BROWSER||undefined,
    args:['--disable-gpu','--no-first-run','--disable-background-networking','--disable-features=msEdgeFirstRunExperience']})
}
async function page(b,width=1440,height=900,options={}){
  const c=await b.newContext({viewport:{width,height},locale:'zh-CN',reducedMotion:'reduce',...options})
  const p=await c.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message)})
  p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text().slice(0,200))})
  await p.goto(host,{waitUntil:'networkidle'})
  await p.evaluate(()=>document.fonts.ready)
  return p
}
async function shot(p,name){
  await p.waitForTimeout(220)
  await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})
  console.log('Screenshot',name,'height',await p.evaluate(()=>document.documentElement.scrollHeight))
}
module.exports={browser,page,shot,host,out,errors,assert}
if(require.main===module)(async()=>{
 const b=await browser()
 try{
   const p=await page(b)
   await shot(p,'home')
   for(const [width,height] of [[1280,720],[1920,1080],[390,844]]){
     await p.setViewportSize({width,height});await shot(p,'home'+width)
   }
   assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
