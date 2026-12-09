import assert from "node:assert/strict";
import test from "node:test";
import { validWorkEmail, summarizeFolderPermissions } from "./key-in-access.js";

test("work email requires a complete address", () => {
  assert.equal(validWorkEmail(" user@example.com "), true);
  assert.equal(validWorkEmail("user"), false);
  assert.equal(validWorkEmail("user @example.com"), false);
});

test("folder access lists direct people, combines roles, and flags sharing links", () => {
  const summary = summarizeFolderPermissions([
    { roles: ["read"], grantedToV2: { user: { id: "1", email: "user@example.com", displayName: "User" } } },
    { roles: ["write"], grantedToV2: { user: { id: "1", email: "user@example.com", displayName: "User" } } },
    { roles: ["write"], link: { type: "edit" } },
    { roles: ["read"], grantedToIdentitiesV2: [{ user: { id: "2", displayName: "Viewer" } }] },
  ]);
  assert.equal(summary.hasLinks, true);
  assert.deepEqual(summary.people, [
    { email: "user@example.com", name: "User", writable: true },
    { email: "", name: "Viewer", writable: false },
  ]);
});
