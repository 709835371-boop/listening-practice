const repo="https://api.github.com/repos/709835371-boop/listening-practice-progress";
const file=repo+"/contents/progress.json";
const prefix="private-listening:";
const eligible=k=>k==="sx-store"||k.startsWith("sx3-draft-voa-grass")||k.startsWith("sx3-today-");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const read=k=>JSON.parse(localStorage.getItem(k)||"null");
const status=msg=>document.querySelector("#progress-status").textContent=msg;
function snapshot(){
  const result={};
  for(const k of Object.keys(localStorage))if(eligible(k))result[k]=read(k);
  return result;
}
function merge(base,local,remote,path=[]){
  if(same(base,local))return remote;
  if(same(base,remote)||same(local,remote))return local;
  const k=path.at(-1);
  if(k==="round")return local;
  if(k==="history"&&Array.isArray(local)&&Array.isArray(remote))return remote.concat(local.slice(base?.length||0));
  if(local&&remote&&typeof local==="object"&&typeof remote==="object"&&!Array.isArray(local)&&!Array.isArray(remote)){
    const result={};
    for(const name of new Set([...Object.keys(base||{}),...Object.keys(local),...Object.keys(remote)])){
      if(["__proto__","constructor","prototype"].includes(name))continue;
      const v=merge(base?.[name],local[name],remote[name],[...path,name]);if(v!==undefined)result[name]=v;
    }
    return result;
  }
  if(typeof local==="number"&&typeof remote==="number"){
    if(k==="best")return Math.max(local,remote);
    if(k==="tries"||["miss","sub","spell","sent"].includes(path.at(-2))||String(k).startsWith("sx3-today-"))return remote+Math.max(0,local-(base||0));
  }
  return local;
}
async function request(url,token,data){
  const res=await fetch(url,{cache:"no-store",method:data?"PUT":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json"},body:data?JSON.stringify(data):undefined});
  if(!res.ok)throw Object.assign(new Error("GitHub "+res.status),{status:res.status});
  return res.json();
}
function encode(value){
  let s="";const bytes=new TextEncoder().encode(JSON.stringify(value));
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
let busy=false,reschedule=false,timer,lastAccess=0;
function later(){clearTimeout(timer);timer=setTimeout(()=>sync(),700)}
async function sync(connect=false,force=false){
  const field=document.querySelector("#progress-code");
  const token=(connect?field.value:localStorage.getItem(prefix+"key"))?.trim();
  if(!token){status("尚未连接个人存档");return}
  if(connect&&!token.startsWith("github_pat_")){status("请使用只对进度仓库有效的细粒度授权码");return}
  if(busy){reschedule=true;return}
  busy=true;
  try{
    if(connect||Date.now()-lastAccess>300000){
      const meta=await request(repo,token);
      if(!meta.private||meta.owner.login!=="709835371-boop"||meta.permissions?.push!==true)throw Error("请检查私有仓库和写入权限");
      lastAccess=Date.now();
    }
    for(let attempt=0;attempt<3;attempt++){
      const f=await request(file,token);
      const remote=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content),c=>c.charCodeAt(0))));
      if(!remote["sx-store"]?.lessons)throw Error("存档格式异常");
      const base=read(prefix+"base"),before=snapshot();
      const next=base?merge(base,before,remote):remote;
      if(!base&&!same(before,remote))localStorage.setItem(prefix+"guest-backup",JSON.stringify(before));
      if(base&&!force&&!same(before,next)&&(document.activeElement?.matches("input,textarea")||window.practiceInUse?.())){
        status("另一台设备有更新，结束输入或播放后同步");return;
      }
      if(!same(next,remote)){
        try{await request(file,token,{message:"同步英语练习进度",sha:f.sha,content:encode(next)})}
        catch(e){if([409,422].includes(e.status)&&attempt<2)continue;throw e}
      }
      if(connect){localStorage.setItem(prefix+"key",token);field.value=""}
      const after=snapshot(),final=merge(before,after,next);
      localStorage.setItem(prefix+"base",JSON.stringify(next));
      if(!same(final,next))reschedule=true;
      if(!same(after,final)){
        for(const k of Object.keys(after))if(!(k in final))localStorage.removeItem(k);
        for(const [k,v] of Object.entries(final))if(eligible(k))localStorage.setItem(k,JSON.stringify(v));
        location.reload();return;
      }
      status("已同步 · "+new Date().toLocaleTimeString("zh-CN"));return;
    }
  }catch(e){status("未同步，本机记录已保留。"+({401:"授权已过期或无效",403:"请检查仓库权限或稍后重试",404:"授权码没有选中进度仓库"}[e.status]||e.message))}
  finally{busy=false;if(reschedule){reschedule=false;later()}}
}
document.querySelector("#progress-connect").onclick=()=>sync(true,true);
document.querySelector("#progress-now").onclick=()=>sync(false,true);
window.addEventListener("practice-save",later);
window.addEventListener("focus",()=>sync());
window.addEventListener("online",()=>sync());
document.addEventListener("visibilitychange",()=>sync());
setInterval(()=>{if(!document.hidden)sync()},25000);
sync();
