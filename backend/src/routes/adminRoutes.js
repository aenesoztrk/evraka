import { Router } from "express";
import {
  adminDeleteApplication, adminUpdateApplication, approveApplication, completeApplication, dashboardStats,
  datasetBatchRecords, datasetHistory, deleteDatasetBatch, downloadDatasetRecordFile, downloadApplicationReport, downloadEk17, exportApplications, generateEk17, listApplications, previewEk17, reportStats, uploadTestDataset,
} from "../controllers/adminController.js";
import {
  createDatasetRecord, deleteDatasetRecord, listAuditLogs, listDatasetRecords, listUsers, unlockUser, updateDatasetRecord,
} from "../controllers/adminManagementController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { uploadDataset } from "../middleware/upload.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));
adminRouter.get("/stats", asyncHandler(dashboardStats));
adminRouter.get("/reports", asyncHandler(reportStats));
adminRouter.get("/datasets", asyncHandler(datasetHistory));
adminRouter.get("/datasets/:batch/records", asyncHandler(datasetBatchRecords));
adminRouter.get("/dataset-records/:id/file", asyncHandler(downloadDatasetRecordFile));
adminRouter.delete("/datasets/:batch", asyncHandler(deleteDatasetBatch));
adminRouter.get("/dataset-records", asyncHandler(listDatasetRecords));
adminRouter.post("/dataset-records", asyncHandler(createDatasetRecord));
adminRouter.patch("/dataset-records/:id", asyncHandler(updateDatasetRecord));
adminRouter.delete("/dataset-records/:id", asyncHandler(deleteDatasetRecord));
adminRouter.get("/users", asyncHandler(listUsers));
adminRouter.post("/users/:id/unlock", asyncHandler(unlockUser));
adminRouter.get("/audit-logs", asyncHandler(listAuditLogs));
adminRouter.get("/applications/export.csv", asyncHandler(exportApplications));
adminRouter.get("/applications", asyncHandler(listApplications));
adminRouter.post("/dataset", uploadDataset, asyncHandler(uploadTestDataset));
adminRouter.patch("/applications/:id", asyncHandler(adminUpdateApplication));
adminRouter.delete("/applications/:id", asyncHandler(adminDeleteApplication));
adminRouter.post("/applications/:id/complete", asyncHandler(completeApplication));
adminRouter.post("/applications/:id/approve", asyncHandler(approveApplication));
adminRouter.get("/applications/:id/report", asyncHandler(downloadApplicationReport));
adminRouter.post("/ek17/preview", asyncHandler(previewEk17));
adminRouter.post("/ek17", asyncHandler(generateEk17));
adminRouter.get("/applications/:id/ek17", asyncHandler(downloadEk17));
