import { authenticate, registerStudent, signToken } from "../services/authService.js";
import { writeAudit } from "../utils/audit.js";
import { AppError } from "../utils/AppError.js";
import { canonicalizePhone, isValidPhone } from "../utils/normalization.js";

export async function register(request, response) {
  const result = await registerStudent(request.body);
  await writeAudit(request, "AUTH_REGISTER", { actor: result.user._id, entityType: "User", entityId: result.user._id });
  response.status(201).json({ success: true, data: result });
}

export async function login(request, response) {
  try {
    const result = await authenticate(request.body.identifier, request.body.password);
    await writeAudit(request, "AUTH_LOGIN", { actor: result.user._id, entityType: "User", entityId: result.user._id });
    response.json({ success: true, data: result });
  } catch (error) {
    const { userId, ...details } = error.details || {};
    const justLocked = error.statusCode === 423 && /kilitlendi/.test(error.message);
    await writeAudit(request, justLocked ? "AUTH_ACCOUNT_LOCKED" : "AUTH_LOGIN_FAILED", {
      success: false,
      entityType: userId ? "User" : undefined,
      entityId: userId,
      metadata: { identifier: request.body.identifier, reason: error.message },
    });
    if (error.details) error.details = Object.keys(details).length ? details : undefined;
    throw error;
  }
}

export async function me(request, response) {
  response.json({ success: true, data: { user: request.user, token: signToken(request.user) } });
}

export async function logout(request, response) {
  request.user.tokenVersion += 1;
  await request.user.save();
  await writeAudit(request, "AUTH_LOGOUT", { entityType: "User", entityId: request.user._id });
  response.json({ success: true, message: "Oturum kapatıldı." });
}

export async function updatePhone(request, response) {
  const phone = canonicalizePhone(request.body.phone, request.body.phoneCountryCode);
  if (!isValidPhone(phone)) throw new AppError("Geçerli bir ülke kodu ve telefon numarası girin.", 422);
  request.user.phone = phone;
  await request.user.save();
  await writeAudit(request, "PROFILE_PHONE_UPDATED", { entityType: "User", entityId: request.user._id });
  response.json({ success: true, data: request.user });
}
