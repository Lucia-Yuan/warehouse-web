// Both registered SPA redirect URLs enter here. MSAL 5 requires the redirect
// bridge to handle authorization responses before the application starts.
const hash = new URLSearchParams(window.location.hash.slice(1));
const query = new URLSearchParams(window.location.search);
const isAuthResponse = [hash, query].some((params) => params.has("state") && (params.has("code") || params.has("error")));

if (isAuthResponse) {
  const { broadcastResponseToMainFrame } = await import("@azure/msal-browser/redirect-bridge");
  await broadcastResponseToMainFrame();
} else if (/\/key-in(?:-v2)?\.html$/.test(window.location.pathname)) {
  await import("./key-in.js");
} else {
  await import("./main.js");
}
