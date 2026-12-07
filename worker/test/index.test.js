import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../src/index.js";

globalThis.crypto ||= webcrypto;
const tenantId = "da4cf184-67b3-4ed5-bbf7-e8892a442f01";
const apiClientId = "11111111-1111-4111-8111-111111111111";
const spaClientId = "d2bd6021-22aa-4dd3-8576-2bd186650d0c";
const userId = "22222222-2222-4222-8222-222222222222";
const env = { TENANT_ID: tenantId, API_CLIENT_ID: apiClientId, SPA_CLIENT_ID: spaClientId,
  ALLOWED_OIDS: userId, OPENAI_API_KEY: "test-only-key" };
const keyPair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function makeToken(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = encode({ alg: "RS256", kid: "test-key" });
  const claims = encode({ ver: "2.0", tid: tenantId, iss: `https://login.microsoftonline.com/${tenantId}/v2.0`,
    aud: apiClientId, azp: spaClientId, scp: "Name.Assets", oid: userId, nbf: now - 10, exp: now + 600,
    ...overrides });
  const input = `${head}.${claims}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(input));
  return `${input}.${Buffer.from(signature).toString("base64url")}`;
}

function request(token) {
  return new Request("https://warehouse-ai-name.example.workers.dev/name", {
    method: "POST", headers: { Origin: "https://lucia-yuan.github.io", Authorization: `Bearer ${token}`,
      "Content-Type": "application/json" }, body: JSON.stringify({ image: "data:image/jpeg;base64,/9j/" }),
  });
}

let modelCalls = 0;
let modelOutput = { name: "办公椅", uncertain: false };
let modelStatus = 200;
globalThis.fetch = async (url) => {
  if (String(url).includes("discovery/v2.0/keys")) {
    return Response.json({ keys: [{ ...publicJwk, kid: "test-key" }] });
  }
  if (String(url).includes("api.openai.com")) {
    modelCalls++;
    if (modelStatus !== 200) return Response.json({ error: "test rate limit" }, { status: modelStatus });
    return Response.json({ status: "completed", output: [{ content: [{ type: "output_text",
      text: JSON.stringify(modelOutput) }] }] });
  }
  throw new Error(`Unexpected fetch ${url}`);
};

test("valid assigned user receives a Chinese asset name", async () => {
  const response = await worker.fetch(request(await makeToken()), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { name: "办公椅" });
  assert.equal(modelCalls, 1);
});

test("wrong API audience is rejected before model call", async () => {
  const response = await worker.fetch(request(await makeToken({ aud: "another-api" })), env);
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 1);
});

test("user outside allowlist is rejected before model call", async () => {
  const response = await worker.fetch(request(await makeToken({ oid: "33333333-3333-4333-8333-333333333333" })), env);
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 1);
});

test("altered signature is rejected before model call", async () => {
  const token = await makeToken();
  const signatureStart = token.lastIndexOf(".") + 1;
  const changed = token[signatureStart] === "A" ? "B" : "A";
  const response = await worker.fetch(request(`${token.slice(0, signatureStart)}${changed}${token.slice(signatureStart + 1)}`), env);
  assert.equal(response.status, 403);
  assert.equal(modelCalls, 1);
});

test("uncertain image is left for manual naming", async () => {
  modelOutput = { name: "", uncertain: true };
  const response = await worker.fetch(request(await makeToken()), env);
  assert.equal(response.status, 422);
  assert.equal(modelCalls, 2);
  modelOutput = { name: "办公椅", uncertain: false };
});

test("unconfigured worker does not call model", async () => {
  const response = await worker.fetch(request(await makeToken()), { ...env, OPENAI_API_KEY: "" });
  assert.equal(response.status, 503);
  assert.equal(modelCalls, 2);
});

test("model rate limit is returned as 429 so the batch can stop", async () => {
  modelStatus = 429;
  const response = await worker.fetch(request(await makeToken()), env);
  assert.equal(response.status, 429);
  assert.equal(modelCalls, 3);
  modelStatus = 200;
});
