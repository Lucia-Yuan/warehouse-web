// Only the registered callback pages act as the MSAL bridge. A redirect login
// returns to the initiating v3 page with the same hash, which that page must
// pass to handleRedirectPromise() instead of broadcasting a second time.
const hash = new URLSearchParams(window.location.hash.slice(1));
const query = new URLSearchParams(window.location.search);
const isAuthResponse = [hash, query].some((params) => params.has("state") && (params.has("code") || params.has("error")));
const path = window.location.pathname;
const isCallbackPage = path.endsWith("/") || /\/(?:index|key-in)\.html$/.test(path);

let legacy = query.get("legacy") === "1";
try { legacy ||= sessionStorage.getItem("warehouse-legacy") === "1"; } catch {}
if (location.origin === "https://lucia-yuan.github.io" && !isAuthResponse && !legacy) {
  await import("./migration.js");
} else if (isAuthResponse && isCallbackPage) {
  const root = document.querySelector("#app");
  if (root) root.textContent = "正在完成 Microsoft 365 登录…";
  try {
    const { broadcastResponseToMainFrame } = await import("@azure/msal-browser/redirect-bridge");
    await broadcastResponseToMainFrame();
  } catch (error) {
    if (root) root.textContent = `登录返回失败：${error.message}。请返回仓库主页重试。`;
  }
} else if (/\/key-in(?:-v\d+)?\.html$/.test(path)) {
  await import("./key-in.js");
} else {
  await import("./main.js");
}
