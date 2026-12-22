import mongoose from "mongoose";
import { Application } from "../models/Application.js";
import { DatasetRecord } from "../models/DatasetRecord.js";
import { User } from "../models/User.js";
import { importDataset } from "../services/datasetService.js";
import { createEk17Workbook, ek17Heading, ek17MimeType, ek17Row } from "../services/ek17Service.js";
import { createApplicationReport, reportMimeType } from "../services/reportService.js";
import { submitGoogleForm } from "../services/googleFormService.js";
import { AppError } from "../utils/AppError.js";
import { writeAudit } from "../utils/audit.js";
import { turkishSearchRegex } from "../utils/search.js";
import { sendStoredFile } from "../utils/sendStoredFile.js";
import { normalizeManualPhones } from "../utils/normalization.js";
import { refreshApplicationValidation } from "../services/documentService.js";

export async function dashboardStats(_request, response) {
  const [total, completed, reviewing, error, students, datasets] = await Promise.all([
    Application.countDocuments(), Application.countDocuments({ status: "completed" }),
    Application.countDocuments({ status: "reviewing" }), Application.countDocuments({ status: "error" }),
    User.countDocuments({ role: "student" }), DatasetRecord.countDocuments(),
  ]);
  response.json({ success: true, data: { total, completed, reviewing, error, students, datasets } });
}

function applicationFilter(query) {
  const filter = {};
  if (query.status) filter.status = String(query.status);
  if (query.department) filter["manualData.student.department"] = turkishSearchRegex(query.department);
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(`${query.from}T00:00:00.000+03:00`);
    if (query.to) filter.createdAt.$lte = new Date(`${query.to}T23:59:59.999+03:00`);
    if (Object.values(filter.createdAt).some((date) => Number.isNaN(date.getTime()))) throw new AppError("Tarih filtresi geçersiz.", 422);
  }
  if (query.search) {
    const search = turkishSearchRegex(query.search);
    filter.$or = [{ "manualData.student.name": search }, { "manualData.student.studentNo": search }];
  }
  if (query.academicYear) filter["manualData.student.academicYear"] = turkishSearchRegex(query.academicYear);
  if (query.readiness === "1") filter.readiness = true;
  if (query.readiness === "0") filter.readiness = { $ne: true };
  if (query.method === "vision") filter["extractionMeta.method"] = /vision-ocr$/;
  if (query.method === "tesseract") filter["extractionMeta.method"] = /tesseract-ocr$/;
  if (query.method === "text") filter["extractionMeta.method"] = { $in: ["pdf-text", "pdf-text-visual-approval", "docx-table-parser", "legacy-doc-parser"] };
  return filter;
}

export async function listApplications(request, response) {
  const limit = Math.min(100, Math.max(1, Number(request.query.limit) || 20));
  const filter = applicationFilter(request.query);
  const total = await Application.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(pages, Math.max(1, Number(request.query.page) || 1));
  const items = await Application.find(filter).populate("student", "name email studentNo department").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
  response.json({ success: true, data: { items, pagination: { page, limit, total, pages } } });
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function exportApplications(request, response) {
  const items = await Application.find(applicationFilter(request.query)).populate("student", "name email studentNo department").sort({ createdAt: -1 }).lean();
  const rows = [["Öğrenci", "Öğrenci No", "Bölüm", "Durum", "Aşama", "Oluşturma Tarihi", "Hazır"]];
  for (const item of items) rows.push([
    item.manualData?.student?.name || item.student?.name,
    item.manualData?.student?.studentNo || item.student?.studentNo,
    item.manualData?.student?.department || item.student?.department,
    item.status, item.stage, item.createdAt?.toISOString(), item.readiness ? "Evet" : "Hayır",
  ]);
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", "attachment; filename=basvurular.csv");
  response.send(`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\n")}`);
}

export async function reportStats(_request, response) {
  const applications = await Application.find().select("status readiness validationReport extractionMeta createdAt").lean();
  const rules = new Map();
  let confidenceTotal = 0;
  let confidenceCount = 0;
  for (const application of applications) {
    const confidence = Number(application.extractionMeta?.confidence);
    if (Number.isFinite(confidence)) { confidenceTotal += confidence; confidenceCount += 1; }
    for (const result of application.validationReport || []) {
      const current = rules.get(result.code) || { code: result.code, title: result.title, success: 0, warning: 0, error: 0 };
      current[result.status] = (current[result.status] || 0) + 1;
      rules.set(result.code, current);
    }
  }
  const statusCounts = applications.reduce((output, item) => ({ ...output, [item.status]: (output[item.status] || 0) + 1 }), {});
  const daily = Array.from({ length: 7 }, (_value, offset) => {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - (6 - offset));
    const next = new Date(day); next.setUTCDate(next.getUTCDate() + 1);
    const items = applications.filter((item) => new Date(item.createdAt) >= day && new Date(item.createdAt) < next);
    return { date: day.toISOString().slice(0, 10), total: items.length, ready: items.filter((item) => item.readiness).length };
  });
  response.json({ success: true, data: {
    total: applications.length,
    ready: applications.filter((item) => item.readiness).length,
    averageConfidence: confidenceCount ? Math.round(confidenceTotal / confidenceCount) : null,
    statusCounts,
    rules: [...rules.values()].sort((a, b) => (b.error + b.warning) - (a.error + a.warning)),
    daily,
  } });
}

export async function datasetHistory(_request, response) {
  const items = await DatasetRecord.aggregate([
    { $project: { "sourceFile.data": 0 } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$importBatch", rowCount: { $sum: 1 }, importedAt: { $first: "$createdAt" }, importedBy: { $first: "$importedBy" } } },
    { $sort: { importedAt: -1 } }, { $limit: 20 },
  ]);
  response.json({ success: true, data: items });
}

export async function datasetBatchRecords(request, response) {
  const records = await DatasetRecord.find({ importBatch: request.params.batch })
    .select("-sourceFile.data")
    .sort({ studentNo: 1 });
  if (!records.length) throw new AppError("Veri seti aktarımı bulunamadı.", 404);
  response.json({ success: true, data: records });
}

export async function downloadDatasetRecordFile(request, response) {
  const record = await DatasetRecord.findById(request.params.id).select("+sourceFile.data");
  if (!record?.sourceFile?.data?.length) throw new AppError("Bu kayıt için saklanan belge bulunamadı.", 404);
  await writeAudit(request, "DATASET_FILE_VIEWED", { entityType: "DatasetRecord", entityId: record._id, metadata: { fileName: record.sourceFile.originalName } });
  sendStoredFile(request, response, record.sourceFile);
}

export async function deleteDatasetBatch(request, response) {
  const result = await DatasetRecord.deleteMany({ importBatch: request.params.batch });
  if (!result.deletedCount) throw new AppError("Veri seti aktarımı bulunamadı.", 404);
  await writeAudit(request, "DATASET_BATCH_DELETED", { entityType: "DatasetRecord", metadata: { importBatch: request.params.batch, deletedCount: result.deletedCount } });
  response.json({ success: true, data: { deletedCount: result.deletedCount } });
}

export async function uploadTestDataset(request, response) {
  if (!request.files?.length) throw new AppError("Veri seti dosyası zorunludur.", 400);
  const result = await importDataset(request.files, request.user._id);
  await writeAudit(request, "DATASET_IMPORTED", {
    entityType: "DatasetRecord",
    metadata: {
      importBatch: result.importBatch,
      rowCount: result.rowCount,
      insertedCount: result.insertedCount,
      files: result.files.map(({ fileName, type, status }) => ({ fileName, type, status })),
    },
  });
  response.status(201).json({ success: true, data: result });
}

export async function completeApplication(request, response) {
  const application = await Application.findById(request.params.id);
  if (!application) throw new AppError("Başvuru bulunamadı.", 404);
  if (application.status === "completed") throw new AppError("Başvuru zaten tamamlanmış.", 409);
  if (application.stage !== "final") throw new AppError("Başvuru tamamlanmadan önce final OCR ve doğrulama aşamasından geçirilmelidir.", 409);
  if (!application.readiness) throw new AppError("Başvuru doğrulama kontrollerini geçmeden tamamlanamaz.", 409);
  if (!application.googleForm?.url || !application.googleForm?.mapping?.length) throw new AppError("Başvuru tamamlanmadan önce öğrenci Google Form bağlantısını ve alan eşlemesini kaydetmelidir.", 409);
  if (!application.googleForm.submittedAt) {
    try {
      const result = await submitGoogleForm(application.googleForm, application);
      application.googleForm.submittedAt = result.submittedAt;
      application.googleForm.lastError = undefined;
      await application.save();
    } catch (error) {
      application.googleForm.lastError = error.message;
      await application.save();
      throw new AppError(`Google Form gönderimi tamamlanamadı: ${error.message}`, 409);
    }
  }
  application.status = "completed";
  application.completedAt = new Date();
  application.completedBy = request.user._id;
  await application.save();
  await writeAudit(request, "APPLICATION_COMPLETED", { entityType: "Application", entityId: application._id });
  response.json({ success: true, data: application });
}

export function validateReviewNote(value) {
  const note = typeof value === "string" ? value.trim() : "";
  const length = Array.from(note).length;
  if (length < 20 || length > 500) throw new AppError("İnceleme notu 20–500 karakter olmalıdır.", 422);
  return note;
}

export async function approveApplication(request, response) {
  const application = await Application.findById(request.params.id);
  if (!application) throw new AppError("Başvuru bulunamadı.", 404);
  if (application.status === "completed") throw new AppError("Tamamlanan başvuru yeniden onaylanamaz.", 409);
  if (!application.document?.originalName || application.stage !== "final") throw new AppError("Yalnızca final analizinden geçen belgeler onaylanabilir.", 409);
  const note = validateReviewNote(request.body?.note);
  application.adminReview = { approved: true, note, reviewedAt: new Date(), reviewedBy: request.user._id };
  await refreshApplicationValidation(application);
  await application.save();
  await writeAudit(request, "APPLICATION_MANUALLY_APPROVED", { entityType: "Application", entityId: application._id, metadata: { note: application.adminReview.note } });
  response.json({ success: true, data: application });
}

export async function adminUpdateApplication(request, response) {
  const application = await Application.findById(request.params.id);
  if (!application) throw new AppError("Başvuru bulunamadı.", 404);
  const { manualData, status } = request.body || {};
  if (status === "completed" && application.status !== "completed") throw new AppError("Başvuru yalnızca tamamlama işlemiyle “Tamamlandı” durumuna geçirilebilir.", 409);
  if (manualData) {
    application.manualData = normalizeManualPhones(manualData);
    application.internshipStart = application.manualData?.company?.startDate || application.internshipStart;
    application.internshipEnd = application.manualData?.company?.endDate || application.internshipEnd;
    if (application.document?.originalName) await refreshApplicationValidation(application);
  }
  if (status) application.status = status;
  await application.save();
  await writeAudit(request, "ADMIN_APPLICATION_UPDATED", { entityType: "Application", entityId: application._id });
  response.json({ success: true, data: application });
}

export async function adminDeleteApplication(request, response) {
  const application = await Application.findByIdAndDelete(request.params.id);
  if (!application) throw new AppError("Başvuru bulunamadı.", 404);
  await writeAudit(request, "ADMIN_APPLICATION_DELETED", { entityType: "Application", entityId: application._id });
  response.status(204).end();
}

async function findCompletedApplications(ids) {
  const uniqueIds = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!uniqueIds.length || uniqueIds.length > 200 || uniqueIds.some((id) => !mongoose.isValidObjectId(id))) throw new AppError("Ek-17 için geçerli başvurular seçin.", 422);
  const found = await Application.find({ _id: { $in: uniqueIds } });
  if (found.length !== uniqueIds.length) throw new AppError("Seçilen başvurulardan bazıları bulunamadı.", 404);
  if (found.some((item) => item.status !== "completed")) throw new AppError("Ek-17 yalnızca tamamlanan başvurulardan oluşturulabilir.", 409);
  const byId = new Map(found.map((item) => [String(item._id), item]));
  return uniqueIds.map((id) => byId.get(id));
}

function sendFile(response, buffer, mimeType, fileName) {
  response.setHeader("Content-Type", mimeType);
  response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  response.setHeader("Cache-Control", "private, no-store");
  response.send(buffer);
}

export async function previewEk17(request, response) {
  const applications = await findCompletedApplications(request.body?.applicationIds);
  response.json({ success: true, data: { heading: ek17Heading(applications), rows: applications.map(ek17Row) } });
}

export async function generateEk17(request, response) {
  const { applicationIds, absentDays = {}, preparer = {} } = request.body || {};
  const applications = await findCompletedApplications(applicationIds);
  const heading = ek17Heading(applications);
  for (const application of applications) {
    const value = absentDays[String(application._id)];
    if (value === undefined || value === "") continue;
    const days = Number(value);
    if (!Number.isInteger(days) || days < 0 || days > 366) throw new AppError("Devam edilmeyen gün sayısı 0 veya daha büyük bir tam sayı olmalıdır.", 422);
    if (application.absentDays !== days) { application.absentDays = days; await application.save(); }
  }
  const buffer = await createEk17Workbook(applications, {
    preparer: { name: String(preparer.name ?? "").trim().slice(0, 120), phone: String(preparer.phone ?? "").trim().slice(0, 40) },
  });
  await writeAudit(request, "EK17_GENERATED", { entityType: "Application", metadata: { applicationIds: applications.map((item) => String(item._id)) } });
  sendFile(response, buffer, ek17MimeType, `EK-17 ${heading.department} ${heading.academicYear}.xlsx`);
}

export async function downloadEk17(request, response) {
  const applications = await findCompletedApplications([request.params.id]);
  const buffer = await createEk17Workbook(applications, { preparer: { name: request.user.name, phone: request.user.phone } });
  await writeAudit(request, "EK17_GENERATED", { entityType: "Application", entityId: applications[0]._id });
  sendFile(response, buffer, ek17MimeType, `EK-17-${applications[0]._id}.xlsx`);
}

export async function downloadApplicationReport(request, response) {
  const application = await Application.findById(request.params.id).populate("student", "name email studentNo department");
  if (!application) throw new AppError("Başvuru bulunamadı.", 404);
  const buffer = await createApplicationReport(application);
  sendFile(response, buffer, reportMimeType, `Kontrol-Raporu-${application._id}.docx`);
}
