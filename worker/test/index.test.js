import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const userId = "22222222-2222-4222-8222-222222222222";
const env = { ALLOWED_OIDS: userId, OPENAI_API_KEY: "test-only-key" };
const graphToken = "graph-user-read-token";
let graphCalls;
let modelCalls;
let graphStatus;
let graphUserId;
let modelStatus;
let modelErrorCode;
let modelOutput;

beforeEach(() => {
  graphCalls = 0;
  modelCalls = 0;
  graphStatus = 200;
  graphUserId = userId;
  modelStatus = 200;
  modelErrorCode = "";
  modelOutput = { name: "办公椅", uncertain: false };
});

globalThis.fetch = async (url, options) => {
  if (String(url) === "https://graph.microsoft.com/v1.0/me?$select=id") {
    graphCalls++;
    assert.equal(options.headers.Authorization, `Bearer ${graphToken}`);
    if (graphStatus !== 200) return Response.json({ error: "Graph error" }, { status: graphStatus });
    return Response.json({ id: graphUserId });
  }
  if (String(url) === "https://api.openai.com/v1/responses") {
    modelCalls++;
    assert.equal(options.headers.Authorization, `Bearer ${env.OPENAI_API_KEY}`);
    if (modelStatus !== 200) return Response.json({ error: { code: modelErrorCode, type: "invalid_request_error" } }, { status: modelStatus });
    return Response.json({ status: "completed", output: [{ content: [{ type: "output_text",
      text: JSON.stringify(modelOutput) }] }] });
  }
  throw new Error(`Unexpected fetch ${url}`);
};

function request(token = graphToken, origin = "https://lucia-yuan.github.io") {
  return new Request("https://warehouse-ai-name.example.workers.dev/name", {
    method: "POST", headers: { Origin: origin, Authorization: `Bearer ${token}`,
      "Content-Type": "application/json" }, body: JSON.stringify({ image: "data:image/jpeg;base64,/9j/" }),
  });
}

test("allowed Microsoft Graph user receives a Chinese asset name", async () => {
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { name: "办公椅" });
  assert.equal(graphCalls, 1);
  assert.equal(modelCalls, 1);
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

test("Graph error fails closed", async () => {
  graphStatus = 429;
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 503);
  assert.equal(modelCalls, 0);
});

test("uncertain image is left for manual naming", async () => {
  modelOutput = { name: "", uncertain: true };
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 422);
  assert.equal(modelCalls, 1);
});

test("unconfigured worker does not call Graph or model", async () => {
  const response = await worker.fetch(request(), { ...env, OPENAI_API_KEY: "" });
  assert.equal(response.status, 503);
  assert.equal(graphCalls, 0);
  assert.equal(modelCalls, 0);
});

test("model rate limit is returned as 429 so the batch can stop", async () => {
  modelStatus = 429;
  modelErrorCode = "credit_balance_exhausted";
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /credit_balance_exhausted/);
  assert.equal(modelCalls, 1);
});

test("model HTTP status is reported without exposing upstream response", async () => {
  modelStatus = 401;
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "AI 服务返回 HTTP 401（invalid_request_error），请检查 OpenAI 配置。" });
});

test("untrusted web origin cannot reach Graph or model", async () => {
  const response = await worker.fetch(request(graphToken, "https://other.example"), env);
  assert.equal(response.status, 403);
  assert.equal(graphCalls, 0);
  assert.equal(modelCalls, 0);
});
