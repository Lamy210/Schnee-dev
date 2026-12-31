import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTemplate } from "../src/notifications.ts";

test("空の name を拒否する", () => {
  assert.equal(validateTemplate({ name: "", body: "x" }), "name");
});
