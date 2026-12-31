import {PublicClientApplication} from "@azure/msal-browser";
import {TEAM_CONFIG as team} from "./team-config.js";

const text=document.querySelector("p"),button=document.querySelector("button");
const scopes=["User.Read","Sites.ReadWrite.All","Files.ReadWrite.All"];
const key="warehouse-connect-v1";
function error(){
  button.hidden=true;
  text.textContent="未能连接。请从仓库重新登录，或在系统浏览器中打开仓库。";
}
function action(label,handler){
  button.textContent=label;
  button.hidden=false;
  button.disabled=false;
  button.onclick=async()=>{button.disabled=true;try{await handler();}catch{error();}};
}
function submit(state,result){
  if(result.account?.tenantId!==team.tenantId || !result.accessToken || !result.idToken ||
    !(result.expiresOn?.getTime()>Date.now()+70000)) return error();
  const form=document.createElement("form");
  form.action="https://www.zhoushu.net:39002/m365/proof";
  form.method="POST";
  form.autocomplete="off";
  for (const [name,value] of Object.entries({state,access:result.accessToken,proof:result.idToken,
    ttl:Math.floor((result.expiresOn.getTime()-Date.now())/1000)})){
    const input=document.createElement("input");
    input.type="hidden";input.name=name;input.value=value;form.append(input);
  }
  sessionStorage.removeItem(key);
  text.textContent="正在返回仓库…";
  document.body.append(form);
  form.submit();
  form.remove();
}
const warehouse="https://www.zhoushu.net:39002";
async function freshTokens(client,oid){
  const account=client.getAllAccounts().find(a=>a.tenantId===team.tenantId && a.localAccountId===oid);
  if(!account)return null;
  const result=await client.acquireTokenSilent({account,scopes,forceRefresh:true});
  if(result.account?.localAccountId!==oid || result.account?.tenantId!==team.tenantId ||
    !result.accessToken || !result.idToken || !(result.expiresOn?.getTime()>Date.now()+660000) ||
    !(result.idTokenClaims?.exp*1000>Date.now()+60000))return null;
  return result;
}
async function init(){
  if(location.origin!=="https://lucia-yuan.github.io")return error();
  const fragment=location.hash.slice(1);
  const embedded=window.top!==window;
  if(embedded && fragment!=="renew")return error();
  const renew=/^renew:([\w-]{32,128}):([0-9a-f-]{36})$/i.exec(fragment);
  if(renew && !embedded){
    history.replaceState(null,"",location.pathname);
    sessionStorage.setItem(key,JSON.stringify({state:renew[1],expires:Date.now()+600000}));
  }
  const fresh=/^[\w-]{32,128}$/.test(fragment);
  if(fresh){
    history.replaceState(null,"",location.pathname);
    sessionStorage.setItem(key,JSON.stringify({state:fragment,expires:Date.now()+600000}));
  }
  const tx=embedded?{state:"x".repeat(32),expires:Date.now()+60000}:JSON.parse(sessionStorage.getItem(key)||"null");
  if(!tx || tx.expires<=Date.now() || !/^[\w-]{32,128}$/.test(tx.state)) return error();
  const client=new PublicClientApplication({auth:{clientId:team.clientId,
    authority:"https://login.microsoftonline.com/"+team.tenantId,
    redirectUri:"https://lucia-yuan.github.io/warehouse-web/"},
    cache:{cacheLocation:"localStorage"}});
  await client.initialize();
  if(embedded){
    window.addEventListener("message",async event=>{
      if(event.origin!==warehouse || event.source!==window.parent || event.data?.type!=="warehouse-renew")return;
      const result=await freshTokens(client,event.data.oid).catch(()=>null);
      window.parent.postMessage({type:"warehouse-result",nonce:event.data.nonce,
        tokens:result?{access:result.accessToken,proof:result.idToken,
          ttl:Math.floor((result.expiresOn.getTime()-Date.now())/1000)}:null},warehouse);
    });
    window.parent.postMessage({type:"warehouse-ready"},warehouse);
    return;
  }
  if(renew){
    text.textContent="正在续期仓库登录…";
    const renewed=await freshTokens(client,renew[2]).catch(()=>null);
    if(renewed)return submit(tx.state,renewed);
  }
  const result=await client.handleRedirectPromise();
  if(result && result.state!==tx.state) return error();
  const account=result?.account || (renew ? client.getAllAccounts().find(a=>a.localAccountId===renew[2]) : client.getActiveAccount());
  const login=()=>client.loginRedirect({scopes,state:tx.state,prompt:"select_account",
    redirectStartPage:"https://lucia-yuan.github.io/warehouse-web/connect.html"});
  if(!account || account.tenantId!==team.tenantId){
    text.textContent="请使用本组织的微软工作账号登录。";
    return action("选择工作账号",login);
  }
  text.textContent="当前工作账号 "+account.username;
  action("确认并返回仓库",async()=>{
    let tokens=result;
    if(!tokens){
      try{tokens=await client.acquireTokenSilent({account,scopes,forceRefresh:true});}
      catch{return login();}
      if((tokens.idTokenClaims?.exp||0)*1000<Date.now()+60000)return login();
    }
    submit(tx.state,tokens);
  });
  const change=document.createElement("button");
  change.textContent="更换账号";change.onclick=()=>login().catch(error);
  button.after(change);
}
init().catch(error);
