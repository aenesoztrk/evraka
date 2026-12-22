import mongoose from "mongoose";
import { Application } from "../models/Application.js";
import { AuditLog } from "../models/AuditLog.js";
import { DatasetRecord } from "../models/DatasetRecord.js";
import { User } from "../models/User.js";
import { normalizeRecord, studentFields } from "../services/datasetService.js";
import { refreshApplicationValidation } from "../services/documentService.js";
import { AppError } from "../utils/AppError.js";
import { writeAudit } from "../utils/audit.js";
import { turkishSearchRegex } from "../utils/search.js";

export const manualDatasetBatch = "elle-eklenen";

function paging(query, fallback = 20) {
  const limit = Math.min(100, Math.max(1, Number(query.limit) || fallback));
  const page = Math.max(1, Number(query.page) || 1);
  return { limit, page, skip: (page - 1) * limit };
}

const pagination = (page, limit, total) => ({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });

function assertObjectId(id, label) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(`${label} bulunamadı.`, 404);
}

export function datasetRecordInput(body = {}) {
  const picked = Object.fromEntries(studentFields.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]));
  const record = normalizeRecord(picked);
  if (!record.studentNo || !record.name) throw new AppError("Öğrenci no ve ad soyad zorunludur.", 422);
  if (record.identityNo && !/^\d{11}$/.test(record.identityNo)) throw new AppError("Kimlik numarası 11 haneli olmalıdır.", 422);
  if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) throw new AppError("E-posta biçimi geçersiz.", 422);
  if (record.healthStatus !== undefined && !(record.healthStatus >= 1 && record.healthStatus <= 6)) throw new AppError("Sağlık statüsü 1 ile 6 arasında olmalıdır.", 422);
  for (const field of studentFields) if (record[field] === "" || record[field] === undefined) delete record[field];
  return record;
}

async function revalidateApplications(studentNos) {
  const numbers = [...new Set(studentNos.filter(Boolean).map(String))];
  if (!numbers.length) return 0;
  const applications = await Application.find({ stage: "final", status: { $ne: "completed" }, "manualData.student.studentNo": { $in: numbers } });
  for (const application of applications) {
    await refreshApplicationValidation(application);
    await application.save();
  }
  return applications.length;
}

export async function listDatasetRecords(request, response) {
  const { limit, page, skip } = paging(request.query);
  const filter = {};
  if (request.query.search) {
    const search = turkishSearchRegex(request.query.search);
    filter.$or = [{ name: search }, { studentNo: search }];
  }
  const [total, items] = await Promise.all([
    DatasetRecord.countDocuments(filter),
    DatasetRecord.find(filter).select("-sourceFile.data").sort({ updatedAt: -1 }).skip(skip).limit(limit),
  ]);
  response.json({ success: true, data: { items, pagination: pagination(page, limit, total) } });
}

export async function createDatasetRecord(request, response) {
  const input = datasetRecordInput(request.body);
  if (await DatasetRecord.exists({ studentNo: input.studentNo, importBatch: manualDatasetBatch })) {
    throw new AppError("Bu öğrenci numarası elle eklenen kayıtlarda zaten var. Mevcut kaydı düzenleyin.", 409);
  }
  const record = await DatasetRecord.create({
    ...input,
    importBatch: manualDatasetBatch,
    importedBy: request.user._id,
    sourceFile: { originalName: "Yönetici tarafından elle girildi", stored: false },
  });
  const revalidated = await revalidateApplications([record.studentNo]);
  await writeAudit(request, "DATASET_RECORD_CREATED", { entityType: "DatasetRecord", entityId: record._id, metadata: { studentNo: record.studentNo } });
  response.status(201).json({ success: true, data: record, revalidated });
}

export async function updateDatasetRecord(request, response) {
  assertObjectId(request.params.id, "Veri seti kaydı");
  const record = await DatasetRecord.findById(request.params.id);
  if (!record) throw new AppError("Veri seti kaydı bulunamadı.", 404);
  const previousStudentNo = record.studentNo;
  const input = datasetRecordInput({ ...record.toObject(), ...request.body });
  for (const field of studentFields) record.set(field, input[field] ?? undefined);
  await record.save();
  const revalidated = await revalidateApplications([previousStudentNo, record.studentNo]);
  await writeAudit(request, "DATASET_RECORD_UPDATED", { entityType: "DatasetRecord", entityId: record._id, metadata: { studentNo: record.studentNo } });
  const data = record.toObject();
  delete data.sourceFile?.data;
  response.json({ success: true, data, revalidated });
}

export async function deleteDatasetRecord(request, response) {
  assertObjectId(request.params.id, "Veri seti kaydı");
  const record = await DatasetRecord.findByIdAndDelete(request.params.id);
  if (!record) throw new AppError("Veri seti kaydı bulunamadı.", 404);
  await revalidateApplications([record.studentNo]);
  await writeAudit(request, "DATASET_RECORD_DELETED", { entityType: "DatasetRecord", entityId: record._id, metadata: { studentNo: record.studentNo } });
  response.status(204).end();
}

export async function listUsers(request, response) {
  const { limit, page, skip } = paging(request.query);
  const filter = {};
  if (request.query.role) filter.role = String(request.query.role);
  if (request.query.locked === "1") filter.lockUntil = { $gt: new Date() };
  if (request.query.search) {
    const search = turkishSearchRegex(request.query.search);
    filter.$or = [{ name: search }, { email: search }, { studentNo: search }];
  }
  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).select("role name email studentNo department loginAttempts lockUntil isActive createdAt").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
  ]);
  const counts = await Application.aggregate([
    { $match: { student: { $in: users.map((user) => user._id) } } },
    { $group: { _id: "$student", total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } } } },
  ]);
  const byUser = new Map(counts.map((item) => [String(item._id), item]));
  const items = users.map((user) => ({
    ...user,
    isLocked: Boolean(user.lockUntil && new Date(user.lockUntil) > new Date()),
    applications: byUser.get(String(user._id))?.total || 0,
    completedApplications: byUser.get(String(user._id))?.completed || 0,
  }));
  response.json({ success: true, data: { items, pagination: pagination(page, limit, total) } });
}

export async function unlockUser(request, response) {
  assertObjectId(request.params.id, "Kullanıcı");
  const user = await User.findById(request.params.id);
  if (!user) throw new AppError("Kullanıcı bulunamadı.", 404);
  user.lockUntil = undefined;
  user.loginAttempts = 0;
  await user.save();
  await writeAudit(request, "ADMIN_USER_UNLOCKED", { entityType: "User", entityId: user._id, metadata: { email: user.email } });
  response.json({ success: true, data: { id: user._id, isLocked: false, loginAttempts: 0 } });
}

export async function listAuditLogs(request, response) {
  const { limit, page, skip } = paging(request.query, 25);
  const filter = {};
  if (request.query.action) filter.action = String(request.query.action);
  if (request.query.success === "0") filter.success = false;
  if (request.query.success === "1") filter.success = true;
  const [total, items, actions] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter).populate("actor", "name email role").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.distinct("action"),
  ]);
  response.json({ success: true, data: { items, actions: actions.sort(), pagination: pagination(page, limit, total) } });
}
