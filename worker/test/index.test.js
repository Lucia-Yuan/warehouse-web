import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const userId = "22222222-2222-4222-8222-222222222222";
let modelOutput;
let modelError;
let modelInput;
const env = { ALLOWED_OIDS: userId, AI: { run: async (_model, input) => {
  modelCalls++;
  modelInput = input;
  assert.equal(_model, "@cf/qwen/qwen3.8-27b");
  assert.equal(input.max_completion_tokens, 2048);
  assert.equal(input.messages[0].content[1].image_url.url, "data:image/jpeg;base64,/9j/");
  if (modelError) throw modelError;
  return { choices: [{ message: { content: modelOutput } }] };
} } };
const graphToken = "graph-user-read-token";
let graphCalls;
let modelCalls;
let graphStatus;
let graphUserId;
let graphMail;
let graphUserPrincipalName;

beforeEach(() => {
  graphCalls = 0;
  modelCalls = 0;
  graphStatus = 200;
  graphUserId = userId;
  graphMail = "owner@example.com";
  graphUserPrincipalName = "owner@example.com";
  modelError = null;
  modelInput = null;
  modelOutput = "蓝色椅面黑色靠背高脚办公椅|办公椅";
});

globalThis.fetch = async (url, options) => {
  if (String(url) === "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName") {
    graphCalls++;
    assert.equal(options.headers.Authorization, `Bearer ${graphToken}`);
    if (graphStatus !== 200) return Response.json({ error: "Graph error" }, { status: graphStatus });
    return Response.json({ id: graphUserId, mail: graphMail, userPrincipalName: graphUserPrincipalName });
  }
  throw new Error(`Unexpected fetch ${url}`);
};

function request(token = graphToken, origin = "https://lucia-yuan.github.io", previousName = "") {
  return new Request("https://warehouse-ai-name.example.workers.dev/name", {
    method: "POST", headers: { Origin: origin, Authorization: `Bearer ${token}`,
      "Content-Type": "application/json" }, body: JSON.stringify({ image: "data:image/jpeg;base64,/9j/", previousName }),
  });
}

test("allowed Microsoft Graph user receives a Chinese asset name", async () => {
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { name: "蓝色椅面黑色靠背高脚办公椅", typeHint: "办公椅" });
  assert.equal(graphCalls, 1);
  assert.equal(modelCalls, 1);
});

test("renaming uses the existing name as comparison and refuses the same result", async () => {
  const oldName = "蓝色椅面黑色靠背高脚办公椅";
  const response = await worker.fetch(request(graphToken, "https://lucia-yuan.github.io", oldName), env);
  assert.equal(response.status, 422);
  assert.match(modelInput.messages[0].content[0].text, /重新起名/);
  assert.ok(modelInput.messages[0].content[0].text.includes(oldName));
});

test("expired Graph token is rejected before model call", async () => {
  graphStatus = 401;
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 401);
  assert.equal(graphCalls, 1);
  assert.equal(modelCalls, 0);
});

test("user outside allowlist is rejected before model call", async () => {
  graphUserId = "33333333-3333-4333-8333-333333333333";
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 0);
});

test("listed work email is allowed without knowing the user's object ID", async () => {
  graphUserId = "33333333-3333-4333-8333-333333333333";
  graphMail = "JENNA@EXAMPLE.COM";
  const response = await worker.fetch(request(), { ...env, ALLOWED_EMAILS: "jenna@example.com" });
  assert.equal(response.status, 200);
  assert.equal(modelCalls, 1);
});

test("user principal name is accepted when the mail field is empty", async () => {
  graphUserId = "33333333-3333-4333-8333-333333333333";
  graphMail = null;
  graphUserPrincipalName = "jenna@example.com";
  const response = await worker.fetch(request(), { ...env, ALLOWED_EMAILS: "jenna@example.com" });
  assert.equal(response.status, 200);
});

test("unlisted work email remains blocked", async () => {
  graphUserId = "33333333-3333-4333-8333-333333333333";
  graphMail = "stranger@example.com";
  graphUserPrincipalName = "stranger@example.com";
  const response = await worker.fetch(request(), { ...env, ALLOWED_EMAILS: "jenna@example.com" });
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 0);
});

test("Graph error fails closed", async () => {
  graphStatus = 429;
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 503);
  assert.equal(modelCalls, 0);
});

test("uncertain image is left for manual naming", async () => {
  modelOutput = "无法识别";
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 422);
  assert.equal(modelCalls, 1);
});

test("unconfigured worker does not call Graph or model", async () => {
  const response = await worker.fetch(request(), { ...env, AI: null });
  assert.equal(response.status, 503);
  assert.equal(graphCalls, 0);
  assert.equal(modelCalls, 0);
});

test("model error is reported without exposing its message", async () => {
  modelError = Object.assign(new Error("private model response"), { code: 3040 });
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "AI 模型调用失败（3040），请稍后再试。" });
  assert.equal(modelCalls, 1);
});

test("model output cannot insert a sentence as an asset name", async () => {
  modelOutput = "这是一张办公椅，请记录在仓库里。";
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 422);
});

test("untrusted web origin cannot reach Graph or model", async () => {
  const response = await worker.fetch(request(graphToken, "https://other.example"), env);
  assert.equal(response.status, 403);
  assert.equal(graphCalls, 0);
  assert.equal(modelCalls, 0);
});
