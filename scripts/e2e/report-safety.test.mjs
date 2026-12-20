import assert from "node:assert/strict";
import { test } from "node:test";
import { containsCredential } from "./report-safety.mjs";

test("detects literal and JSON-escaped configured passwords", () => {
  assert.equal(
    containsCredential("failure secret-value", ["secret-value"]),
    true,
  );
  assert.equal(
    containsCredential(JSON.stringify({ value: 'quote"password' }), [
      'quote"password',
    ]),
    true,
  );
});

test("detects JWT and refresh cookies without known password", () => {
  assert.equal(
    containsCredential("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature", []),
    true,
  );
  assert.equal(
    containsCredential(
      "refreshToken=0123456789abcdef0123456789abcdef; Path=/",
      [],
    ),
    true,
  );
  assert.equal(
    containsCredential(
      JSON.stringify({ refreshToken: "0123456789abcdef0123456789abcdef" }),
      [],
    ),
    true,
  );
});

test("allows ordinary result metadata and empty credentials", () => {
  assert.equal(
    containsCredential(
      JSON.stringify({ name: "login", status: "passed", duration: 100 }),
      ["", undefined],
    ),
    false,
  );
});
