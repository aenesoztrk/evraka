import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { env } from "../src/config/env.js";
import { signToken } from "../src/services/authService.js";
import { requireAuth } from "../src/middleware/auth.js";
import { validateReviewNote } from "../src/controllers/adminController.js";

const user = { _id: "test", role: "admin", tokenVersion: 1 };
test("JWT bir saat geçerlidir ve tam süre sınırında reddedilir", () => {
  const token = signToken(user);
  const { iat, exp } = jwt.verify(token, env.jwtSecret);
  assert.equal(exp - iat, 3600);
  jwt.verify(token, env.jwtSecret, { clockTimestamp: exp - 1 });
  assert.throws(() => jwt.verify(token, env.jwtSecret, { clockTimestamp: exp }), jwt.TokenExpiredError);
});

test("eski süresiz ve süresi geçmiş oturumlar 401 döndürür", async () => {
  for (const options of [{}, { expiresIn: -1 }]) {
    const token = jwt.sign({ sub: "test" }, env.jwtSecret, options);
    const error = await new Promise(resolve => requireAuth({ get: () => "Bearer " + token }, {}, resolve));
    assert.equal(error.statusCode, 401);
  }
});

test("inceleme notu kırpıldıktan sonra 20–500 karakter olmalıdır", () => {
  for (const value of [null, {}, ["a".repeat(30)], "   ", "  " + "a".repeat(19), "a".repeat(501)]) {
    assert.throws(() => validateReviewNote(value), { statusCode: 422 });
  }
  for (const size of [20, 500]) assert.equal(validateReviewNote("  " + "ş".repeat(size) + " "), "ş".repeat(size));
});
