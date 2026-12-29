const keyIn = /\/key-in(?:-v\d+)?\.html$/.test(location.pathname);
const home = ["仓库管理主页", "https://www.zhoushu.net:39002/", "查看台账、管理出入库"];
const entry = ["Key In 快速录入", "https://www.zhoushu.net:39002/key-in-v6.html", "拍照、填写数量和位置"];
const routes = keyIn ? [entry, home] : [home, entry];
document.title = "仓库系统迁移通知";
const style = document.createElement("style");
style.textContent = `
*{box-sizing:border-box}body{margin:0;background:#f3f7f4;color:#173b35;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif}
main{width:min(100%,590px);margin:clamp(18px,8vh,84px) auto;padding:0 18px}
header{display:flex;align-items:center;gap:10px;margin:0 0 18px;font-size:17px;font-weight:650}
header span{background:#134c43;color:white;border-radius:10px;padding:5px 10px}
section{background:white;padding:clamp(18px,5vw,34px);border:1px solid #dfe9e3;border-radius:19px;box-shadow:0 8px 35px #18463109}
h1{font-size:clamp(22px,6vw,28px);line-height:1.4;margin:0 0 10px}p{color:#506961;margin:0 0 22px;font-size:15px}
a{display:block;text-decoration:none;color:#124e40;border:1px solid #bfd9cb;padding:16px 18px;margin-top:12px;border-radius:12px}
a:first-child{color:white;background:#125448;border-color:#125448}a:hover{box-shadow:0 0 0 3px #1d816131}a:focus-visible,button:focus-visible{outline:3px solid #e2983a;outline-offset:3px}
b{font-size:18px}b:after{content:"↗";float:right}small{display:block;opacity:.9;overflow-wrap:anywhere;margin-top:4px;font-size:13px}
footer{margin-top:22px;border-top:1px solid #e6ede9;padding-top:18px;color:#556c62;font-size:14px}
button{font:inherit;color:#135c4d;background:none;border:0;padding:6px 0;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
`;
document.head.appendChild(style);
document.querySelector("#app").innerHTML = `
<main><header><span>仓</span>仓库管理</header>
<section><h1>仓库系统正在迁移</h1>
<p>请收藏下方新地址。资产台账和照片仍保存在 Microsoft 365，无需重新录入。</p>
<nav aria-label="新地址">${routes.map(([name,url,tip])=>`<a href="${url}" referrerpolicy="no-referrer"><b>${name}</b><small>${tip}</small><small>${url}</small></a>`).join("")}</nav>
<footer>新站正在配置统一登录。如需立即操作，请使用旧版。<br>
<button type="button" id="legacy">继续使用旧版${keyIn?"快速录入":"仓库主页"} →</button></footer></section></main>`;
document.getElementById("legacy").onclick=()=>{
  try {sessionStorage.setItem("warehouse-legacy","1");} catch {}
  location.replace(keyIn ? "./key-in-v6.html?legacy=1" : "./home-v6.html?legacy=1");
};
