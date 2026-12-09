import test from "node:test";
import assert from "node:assert/strict";
import { photoDownloadName, remarkWithRecorder, newestAssetsFirst } from "./asset-metadata.js";

test("photo downloads use the Chinese asset name and location safely", () => {
  assert.equal(photoDownloadName({ Title: "蓝色办公椅", Location: "A103" }, "image/png"), "蓝色办公椅_A103.png");
  assert.equal(photoDownloadName({ Title: "桌/椅", Location: "地下:仓库" }), "桌_椅_地下_仓库.jpg");
});

test("new records carry the login account once, preserving existing remarks", () => {
  const remark = remarkWithRecorder("待补全资产信息", "user@example.com");
  assert.equal(remark, "待补全资产信息\n录入账号：user@example.com");
  assert.equal(remarkWithRecorder(remark, "user@example.com"), remark);
});

test("asset ledger puts recently created records first, with ID as tie breaker", () => {
  const items = [
    { id: "1", createdDateTime: "2026-12-01T01:00:00Z" },
    { id: "3", createdDateTime: "2026-12-02T01:00:00Z" },
    { id: "2", createdDateTime: "2026-12-02T01:00:00Z" },
  ];
  assert.deepEqual(newestAssetsFirst(items).map((item) => item.id), ["3", "2", "1"]);
});
