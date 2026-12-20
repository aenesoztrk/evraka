import mongoose from "mongoose";

const fileSchema = new mongoose.Schema({
  originalName: String,
  mimeType: String,
  size: Number,
  sha256: String,
  data: { type: Buffer, select: false },
}, { _id: false });

const applicationSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  status: {
    type: String,
    enum: ["draft", "uploaded", "reviewing", "error", "approved", "completed"],
    default: "draft",
    index: true,
  },
  stage: { type: String, enum: ["midterm", "final"], default: "midterm" },
  manualData: { type: mongoose.Schema.Types.Mixed, default: {} },
  extractedData: { type: mongoose.Schema.Types.Mixed, default: {} },
  extractionMeta: { type: mongoose.Schema.Types.Mixed, default: {} },
  comparisonReport: { type: [mongoose.Schema.Types.Mixed], default: [] },
  validationReport: { type: [mongoose.Schema.Types.Mixed], default: [] },
  readiness: { type: Boolean, default: false },
  selectedWeekdays: { type: [Number], default: [] },
  internshipStart: Date,
  internshipEnd: Date,
  calculatedInternshipDays: Number,
  document: fileSchema,
  googleForm: {
    url: String,
    title: String,
    // Alan yolları nokta içerdiği için (student.name) Map yerine dizi olarak saklanır.
    mapping: { type: [new mongoose.Schema({ entryId: String, path: String, title: String }, { _id: false })], default: undefined },
    submittedAt: Date,
    lastError: String,
  },
  // OCR'ın okuyamadığı (ör. el yazısı) belgelerde yöneticinin gözle kontrol ederek verdiği onay.
  adminReview: {
    approved: { type: Boolean, default: false },
    note: String,
    reviewedAt: Date,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  absentDays: { type: Number, min: 0, default: 0 },
  completedAt: Date,
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true, minimize: false });

applicationSchema.index({ student: 1, createdAt: -1 });

applicationSchema.methods.assertStudentMutable = function assertStudentMutable() {
  if (this.status === "completed") {
    const error = new Error("Tamamlanan başvuru öğrenci tarafından değiştirilemez.");
    error.statusCode = 409;
    throw error;
  }
};

applicationSchema.set("toJSON", {
  transform(_doc, ret) {
    if (ret.document) delete ret.document.data;
    return ret;
  },
});

export const Application = mongoose.model("Application", applicationSchema);
