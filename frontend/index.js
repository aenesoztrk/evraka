const state = {
  recordCache: new Map(),
  role: "student",
  page: "overview",
  selectedFile: null,
  scheduleDays: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"],
  session: window.EvraqaApi.getSession(),
  application: null,
  adminApplications: [],
  ek17: { selected: [], absentDays: {}, preparer: null },
  applicationPage: 1,
  formInspection: null,
  datasetImport: null,
  datasetUploading: false,
  datasetRecords: null,
};

const userProfiles = {
  student: {
    name: "Öğrenci",
    shortName: "Öğrenci",
    initials: "Ö",
    number: "—",
    roleLabel: "Öğrenci",
    panelLabel: "öğrenci paneli",
  },
  admin: {
    name: "Sistem Yöneticisi",
    shortName: "Yönetici",
    initials: "SY",
    number: "Sistem Yöneticisi",
    roleLabel: "Yönetici",
    panelLabel: "yönetici paneli",
  },
};

const navItems = {
  student: [
    { type: "title", label: "Ana Menü" },
    { id: "overview", label: "Genel Bakış", icon: "⌂" },
    { id: "manual", label: "Ek-16 Bilgi Formu", icon: "✎" },
    { id: "upload", label: "Evrak Yükle", icon: "⇧" },
    { id: "report", label: "Kontrol Raporu", icon: "✓" },
    { id: "schedule", label: "Staj Takvimi", icon: "□" },
    { type: "title", label: "Bağlantılar" },
    { id: "form", label: "Google Form", icon: "↗" },
    { id: "profile", label: "Profil Bilgileri", icon: "○" },
  ],
  admin: [
    { type: "title", label: "Yönetim" },
    { id: "overview", label: "Genel Bakış", icon: "⌂" },
    { id: "applications", label: "Tüm Başvurular", icon: "▤" },
    { id: "completed", label: "Tamamlananlar", icon: "✓" },
    { id: "dataset", label: "Veri Seti", icon: "⇧" },
    { id: "users", label: "Öğrenciler", icon: "☺" },
    { type: "title", label: "Belgeler" },
    { id: "reports", label: "Raporlar", icon: "▥" },
    { id: "ek17", label: "Ek-17 Oluştur", icon: "+" },
    { type: "title", label: "Güvenlik" },
    { id: "audit", label: "Giriş Kayıtları", icon: "⚑" },
    { id: "profile", label: "Yönetici Profili", icon: "○" },
  ],
};

const pageTitles = {
  overview: "Genel Bakış",
  users: "Öğrenciler",
  audit: "Giriş Kayıtları",
  manual: "Ek-16 Bilgi Formu",
  upload: "Evrak Yükle",
  report: "Kontrol Raporu",
  schedule: "Staj Takvimi",
  form: "Google Form Bağlantısı",
  profile: "Profil Bilgileri",
  applications: "Tüm Başvurular",
  completed: "Tamamlanan Başvurular",
  dataset: "Test Veri Seti",
  reports: "Başvuru Raporları",
  ek17: "Ek-17 Oluştur",
};

const marketingSite = document.querySelector("#marketing-site");
const appShell = document.querySelector("#app-shell");
const loginModal = document.querySelector("#login-modal");
const uploadModal = document.querySelector("#upload-modal");
const registerModal = document.querySelector("#register-modal");
const uploadModalOriginal = uploadModal.querySelector(".upload-action-modal").innerHTML;

const studentOverviewTemplate = () => {
  const application = state.application;
  const validation = application?.validationReport || [];
  const comparison = application?.comparisonReport || [];
  const successful = validation.filter(item => item.status === "success").length + comparison.filter(item => item.status === "match").length;
  const pending = validation.filter(item => item.status !== "success").length + comparison.filter(item => !["match", "missing-both"].includes(item.status)).length;
  const statusLabels = { draft: "Bilgi formu bekleniyor", uploaded: "Belge yüklendi", reviewing: "İnceleniyor", error: "Düzeltme gerekli", approved: "Onaylandı", completed: "Tamamlandı" };
  const documentName = application?.document?.originalName || "Henüz belge yüklenmedi";
  const documentDate = application?.updatedAt ? new Date(application.updatedAt).toLocaleDateString("tr-TR") : "—";
  const fileSize = application?.document?.size ? `${(application.document.size / 1024 / 1024).toFixed(1)} MB` : "—";
  const deadlineResult = validation.find(item => item.code === "ACADEMIC_DATE");
  const suggestedDeadline = deadlineResult?.details?.suggestedSubmissionDate ? new Date(deadlineResult.details.suggestedSubmissionDate).toLocaleDateString("tr-TR") : "Takvim bilgisi bekleniyor";
  return `
  <div class="dashboard-page-head">
    <div><h2>Merhaba, ${escapeHtml(userProfiles.student.shortName)} 👋</h2><p>Ek-16 başvurundaki son durumu ve yapman gerekenleri burada görebilirsin.</p></div>
    <div class="page-head-actions"><button class="dash-secondary" data-nav="report">Raporu görüntüle</button><button class="dash-primary" data-open-upload>＋ Yeni evrak yükle</button></div>
  </div>
  <div class="stats-row">
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">▤</span><span class="stat-change neutral">${application ? "Aktif" : "Yeni"}</span></div><strong>${application ? 1 : 0}</strong><span>Toplam başvuru</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">✓</span><span class="stat-change">Kontrol</span></div><strong>${successful}</strong><span>Başarılı kontrol</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">!</span><span class="stat-change neutral">Aksiyon</span></div><strong>${pending}</strong><span>Bekleyen düzeltme</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">□</span><span class="stat-change neutral">Durum</span></div><strong>${application?.readiness ? "Hazır" : "—"}</strong><span>Teslim uygunluğu</span></article>
  </div>
  <div class="dashboard-grid">
    <div class="dashboard-main-column">
      <article class="panel-card welcome-card">
        <span class="welcome-kicker">${escapeHtml(application?.manualData?.student?.academicYear || "2026–2027 GÜZ DÖNEMİ")}</span>
        <h3>${application?.readiness ? "Belgen teslime hazır." : application ? "Başvurunu tamamlamaya devam et." : "Ek-16 başvurunu oluştur."}</h3>
        <p>${application ? `${statusLabels[application.status] || application.status}. ${pending ? `${pending} alan veya kural için işlem gerekiyor.` : "Mevcut kontrollerde bekleyen hata bulunmuyor."}` : "Önce Ek-16 bilgi formunu doldur, ardından belgeni yükleyerek doğrulama sürecini başlat."}</p>
        <button data-nav="${application ? "report" : "manual"}">${application ? "Kontrol sonuçlarını incele" : "Bilgi formunu doldur"} →</button>
        <div class="welcome-visual" aria-hidden="true"><div class="welcome-check">✓</div><div class="welcome-doc"><span></span><span></span><span></span><span></span></div></div>
      </article>
      <article class="panel-card" style="margin-top:18px">
        <div class="panel-card-head"><div><h3>Başvuru durumu</h3><p>Ek-16 belgenin süreçteki güncel konumu</p></div><button class="panel-link" data-nav="report">Tüm ayrıntılar →</button></div>
        <div class="status-flow">
          <div class="status-step ${application?.document ? "done" : "active"}"><i>${application?.document ? "✓" : "1"}</i><b>Yüklendi</b><span>${application?.document ? documentDate : "Belge bekleniyor"}</span></div>
          <div class="status-step ${application?.validationReport?.length ? "done" : ""}"><i>${application?.validationReport?.length ? "✓" : "2"}</i><b>İncelendi</b><span>${application?.validationReport?.length ? "Kontroller tamamlandı" : "Analiz bekleniyor"}</span></div>
          <div class="status-step ${application?.status === "error" ? "active" : application?.readiness ? "done" : ""}"><i>${application?.status === "error" ? "!" : application?.readiness ? "✓" : "3"}</i><b>${application?.status === "error" ? "Düzeltme gerekli" : "Onaylandı"}</b><span>${pending ? `${pending} sonuç bekliyor` : "Kontrol sonrası"}</span></div>
          <div class="status-step ${application?.status === "completed" ? "done" : ""}"><i>${application?.status === "completed" ? "✓" : "4"}</i><b>Tamamlandı</b><span>${application?.completedAt ? new Date(application.completedAt).toLocaleDateString("tr-TR") : "Admin onayı sonrası"}</span></div>
        </div>
      </article>
      <article class="panel-card" style="margin-top:18px">
        <div class="panel-card-head"><div><h3>Hızlı işlemler</h3><p>Sık kullanılan araçlar</p></div></div>
        <div class="quick-actions">
          <button class="quick-card" data-open-upload><i>⇧</i><b>Belgeyi yeniden yükle</b><span>Düzeltilmiş Ek-16 dosyanı gönder</span></button>
          <button class="quick-card" data-nav="schedule"><i>□</i><b>Staj günlerini düzenle</b><span>Haftalık programını güncelle</span></button>
          <button class="quick-card" data-nav="form"><i>↗</i><b>Form bağlantısı ekle</b><span>Google Form URL’sini doğrula</span></button>
          <button class="quick-card" data-nav="profile"><i>○</i><b>Bilgilerini kontrol et</b><span>Veri setindeki profilini görüntüle</span></button>
        </div>
      </article>
    </div>
    <div class="dashboard-side-column">
      <article class="panel-card">
        <div class="panel-card-head"><div><h3>Son yüklenen</h3><p>${documentDate}</p></div><button class="panel-link" data-nav="upload">Belge işlemleri</button></div>
        <div class="recent-file"><div class="file-icon">${escapeHtml(documentName.split(".").pop()?.toUpperCase() || "—")}</div><div><strong>${escapeHtml(documentName)}</strong><span>${fileSize}</span></div><span class="file-status">${escapeHtml(statusLabels[application?.status] || "Bekliyor")}</span></div>
      </article>
      <article class="panel-card" style="margin-top:18px">
        <div class="panel-card-head"><div><h3>Staj teslim takvimi</h3><p>Başlangıçtan en az 30 gün önce</p></div><button class="panel-link" data-nav="schedule">Takvim →</button></div>
        <div class="info-list"><div class="info-item"><i>1</i><div><b>Staj başlangıcı</b><span>${application?.internshipStart ? new Date(application.internshipStart).toLocaleDateString("tr-TR") : "Tarih seçilmedi"}</span></div></div><div class="info-item"><i>2</i><div><b>Hesaplanan çalışma günü</b><span>${application?.calculatedInternshipDays ?? "Takvim bekleniyor"}</span></div></div></div>
        <div class="deadline-summary"><i></i><div><b>Önerilen son teslim: ${suggestedDeadline}</b><span>Doğrulama raporundan hesaplanır</span></div></div>
      </article>
    </div>
  </div>`;
};

const studentUploadTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Ek-16 belgeni yükle</h2><p>Dosyanı yüklemeden önce kabul edilen biçimleri ve kontrolleri inceleyebilirsin.</p></div><div class="page-head-actions"><button class="dash-secondary" data-nav="report">Yükleme geçmişi</button></div></div>
  <div class="upload-page-grid">
    <article class="panel-card upload-panel">
      <div class="panel-card-head"><div><h3>Belge seçimi</h3><p>Tek seferde bir Ek-16 belgesi yüklenebilir.</p></div></div>
      <button class="upload-page-zone" data-open-upload>
        <div><div class="big-upload-icon">⇧</div><h3>Dosyayı sürükleyip bırak</h3><p>veya bilgisayarından dosya seç</p><span>Dosya seç</span></div>
      </button>
    </article>
    <div>
      <article class="panel-card">
        <div class="panel-card-head"><div><h3>Yükleme koşulları</h3><p>Analiz öncesi hızlı kontrol listesi</p></div></div>
        <div class="info-list">
          <div class="info-item"><i>1</i><div><b>Desteklenen formatlar</b><span>PDF, DOC, DOCX, JPEG ve PNG.</span></div></div>
          <div class="info-item"><i>2</i><div><b>Dosya boyutu</b><span>En fazla 10 MB olmalıdır.</span></div></div>
          <div class="info-item"><i>3</i><div><b>Okunabilirlik</b><span>Belgenin tüm köşeleri görünür ve net olmalıdır.</span></div></div>
          <div class="info-item"><i>4</i><div><b>Yalnızca Ek-16</b><span>Diğer evrak türleri kapsam dışıdır.</span></div></div>
        </div>
      </article>
      <article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Son dosya</h3><p>${state.application?.updatedAt ? new Date(state.application.updatedAt).toLocaleString("tr-TR") : "Henüz yükleme yok"}</p></div></div><div class="recent-file"><div class="file-icon">${escapeHtml(state.application?.document?.originalName?.split(".").pop()?.toUpperCase() || "—")}</div><div><strong>${escapeHtml(state.application?.document?.originalName || "Belge yüklenmedi")}</strong><span>${state.application?.document?.size ? `${(state.application.document.size / 1024 / 1024).toFixed(1)} MB` : "Bilgi formunu kaydedip belgenizi yükleyin"}</span></div><span class="file-status">${escapeHtml(state.application?.status || "Bekliyor")}</span></div></article>
    </div>
  </div>`;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
}

function nestedValue(path, fallback = "") {
  const value = nestedRawValue(path, fallback);
  return escapeHtml(value ?? fallback);
}

function nestedRawValue(path, fallback = "") {
  return path.split(".").reduce((current, key) => current?.[key], state.application?.manualData || {}) ?? fallback;
}

const phoneCountries = [
  ["90", "TR +90"], ["49", "DE +49"], ["44", "UK +44"], ["1", "US/CA +1"],
  ["33", "FR +33"], ["31", "NL +31"], ["32", "BE +32"],
];

function splitPhone(value = "", fallbackCode = "90") {
  const digits = String(value || "").replace(/\D/g, "").replace(/^00/, "");
  const matchedCode = [...phoneCountries].sort((a, b) => b[0].length - a[0].length).find(([code]) => digits.startsWith(code));
  const countryCode = matchedCode?.[0] || fallbackCode;
  const localNumber = matchedCode ? digits.slice(countryCode.length) : digits.replace(/^0+/, "");
  return { countryCode, localNumber };
}

function countryOptions(selectedCode = "90") {
  return phoneCountries.map(([code, label]) => `<option value="${code}" ${code === selectedCode ? "selected" : ""}>${label}</option>`).join("");
}

function phoneControl(path, value, label = "Telefon") {
  const { countryCode, localNumber } = splitPhone(value);
  return `<label class="phone-field">${label}<div class="phone-input-group"><select class="form-control country-code" name="${path}CountryCode" aria-label="${label} ülke kodu">${countryOptions(countryCode)}</select><input class="form-control" name="${path}" inputmode="tel" placeholder="532 123 45 67" value="${escapeHtml(localNumber)}" required></div></label>`;
}

function booleanOptions(path, fallback = false) {
  const value = Boolean(nestedRawValue(path, fallback));
  return `<option value="false" ${!value ? "selected" : ""}>Hayır</option><option value="true" ${value ? "selected" : ""}>Evet</option>`;
}

function manualFormHead() {
  if (state.role !== "admin" || !state.application?._id) return `<div class="dashboard-page-head"><div><h2>Ek-16 bilgi formu</h2><p>Belgedeki bilgilerle karşılaştırılacak alanları eksiksiz gir. Bilgilerin başvuru kaydında güvenle saklanır.</p></div><div class="page-head-actions"><span class="api-state">Veri kaydı aktif</span>`;
  const application = state.application;
  const name = application.manualData?.student?.name || application.student?.name || "Öğrenci";
  const note = application.status === "completed" ? "Tamamlanmış başvuru: öğrenci değiştiremez, yönetici olarak güncelliyorsun. Durum “Tamamlandı” olarak kalır." : "Kaydettiğinde başvuru yeniden doğrulanır.";
  return `<div class="dashboard-page-head"><div><h2>Başvuruyu düzenle</h2><p>${escapeHtml(name)} · ${escapeHtml(note)} Değişiklik denetim kaydına yazılır.</p></div><div class="page-head-actions"><button class="dash-secondary" type="button" data-admin-open="${escapeHtml(application._id)}">← Rapora dön</button>`;
}

const manualFormTemplate = () => `
  ${manualFormHead()}<button class="dash-primary" form="manual-form" type="submit">Bilgileri kaydet</button></div></div>
  <form id="manual-form" class="manual-form">
    <section class="manual-section"><div class="manual-section-head"><i>01</i><div><h3>Öğrenci bilgileri</h3><p>Ek-16 belgesinin “Öğrencinin” bölümü</p></div></div><div class="manual-fields">
      <label>Ad soyad<input class="form-control" name="student.name" value="${nestedValue("student.name", state.session?.user?.name)}" required></label>
      <label>Öğrenci numarası<input class="form-control" name="student.studentNo" value="${nestedValue("student.studentNo", state.session?.user?.studentNo)}" required></label>
      <label>T.C. / yabancı kimlik no<input class="form-control" name="student.identityNo" value="${nestedValue("student.identityNo")}" minlength="11" maxlength="11" required></label>
      <label>Uyruk<input class="form-control" name="student.nationality" value="${nestedValue("student.nationality", "T.C.")}" required></label>
      <label>Bölüm<input class="form-control" name="student.department" value="${nestedValue("student.department", state.session?.user?.department)}" required></label>
      <label>Önceki staj gün sayısı<input class="form-control" name="student.previousInternshipDays" type="number" min="0" value="${nestedValue("student.previousInternshipDays", 0)}" required></label>
      <label>Doğum tarihi<input class="form-control" name="student.birthDate" type="date" value="${nestedValue("student.birthDate")}" required></label>
      <label>Öğretim yılı<input class="form-control" name="student.academicYear" placeholder="2026-2027 Güz" pattern="20\\d{2}\\s*-\\s*20\\d{2}\\s+(Güz|Bahar|Yaz)" title="Öğretim yılını yarıyılla birlikte yazın. Örnek: 2026-2027 Bahar" value="${nestedValue("student.academicYear", "2026-2027 Güz")}" required></label>
      <label>Sağlık yardım statüsü<select class="form-control" name="student.healthStatus" required>${[1,2,3,4,5,6].map(n=>`<option value="${n}" ${String(n)===nestedValue("student.healthStatus")?"selected":""}>${n}. seçenek</option>`).join("")}</select></label>
      <label>E-posta<input class="form-control" name="student.email" type="email" value="${nestedValue("student.email", state.session?.user?.email)}" required></label>
      ${phoneControl("student.phone", nestedRawValue("student.phone", state.session?.user?.phone))}
      <label class="span-3">İkametgâh adresi<textarea class="form-control" name="student.address" rows="3" required>${nestedValue("student.address")}</textarea></label>
    </div></section>
    <section class="manual-section"><div class="manual-section-head"><i>02</i><div><h3>Staj yapılan yer</h3><p>Kurum, takvim ve çalışma bilgileri</p></div></div><div class="manual-fields">
      <label class="span-2">Kurum / işletme adı<input class="form-control" name="company.name" value="${nestedValue("company.name")}" required></label>
      <label>Yurtdışı stajı mı?<select class="form-control" name="company.abroad">${booleanOptions("company.abroad")}</select></label>
      <label>Hizmet alanı<input class="form-control" name="company.serviceArea" value="${nestedValue("company.serviceArea")}" required></label>
      <label>Başlangıç tarihi<input class="form-control" name="company.startDate" type="date" value="${nestedValue("company.startDate")}" required></label>
      <label>Bitiş tarihi<input class="form-control" name="company.endDate" type="date" value="${nestedValue("company.endDate")}" required></label>
      ${phoneControl("company.phone", nestedRawValue("company.phone"))}
      <label>Faks<input class="form-control" name="company.fax" value="${nestedValue("company.fax")}"></label>
      <label>Staj gün sayısı<input class="form-control" name="company.internshipDays" type="number" min="1" value="${nestedValue("company.internshipDays", 30)}" required></label>
      <label>E-posta<input class="form-control" name="company.email" type="email" value="${nestedValue("company.email")}" required></label>
      <label>Web adresi<input class="form-control" name="company.website" value="${nestedValue("company.website")}"></label>
      <label>Çalışan sayısı<input class="form-control" name="company.employeeCount" type="number" min="1" value="${nestedValue("company.employeeCount")}" required></label>
      <label>Mühendis sayısı<input class="form-control" name="company.engineerCount" type="number" min="1" value="${nestedValue("company.engineerCount")}" required></label>
      <label data-engineer-department>Mühendis mezuniyet bölümü<small>Mühendis sayısı 5’in altındaysa zorunludur.</small><input class="form-control" name="company.engineerDepartment" value="${nestedValue("company.engineerDepartment")}"></label>
      <label>Hafta sonu çalışılıyor mu?<select class="form-control" name="company.weekendWork">${booleanOptions("company.weekendWork")}</select></label>
      <label>Ücret alıyor mu?<select class="form-control" name="company.paid">${booleanOptions("company.paid")}</select></label>
      <label class="span-3">Kurum adresi<textarea class="form-control" name="company.address" rows="3" required>${nestedValue("company.address")}</textarea></label>
    </div></section>
    <section class="manual-section"><div class="manual-section-head"><i>03</i><div><h3>İşveren veya yetkili</h3><p>Yetkili kişi ve onay alanları</p></div></div><div class="manual-fields">
      <label>Ad soyad<input class="form-control" name="employer.name" value="${nestedValue("employer.name")}" required></label>
      <label>Görev / unvan<input class="form-control" name="employer.title" value="${nestedValue("employer.title")}" required></label>
      <label>E-posta<input class="form-control" name="employer.email" type="email" value="${nestedValue("employer.email")}" required></label>
      ${phoneControl("employer.phone", nestedRawValue("employer.phone"))}
      <div class="span-2 switch-row"><label><input type="checkbox" name="employer.signaturePresent" ${nestedValue("employer.signaturePresent") === "true" ? "checked" : ""}> İşveren imzası var</label><label><input type="checkbox" name="employer.stampPresent" ${nestedValue("employer.stampPresent") === "true" ? "checked" : ""}> İşveren kaşesi var</label></div>
      <div class="span-3 switch-row"><label><input type="checkbox" name="approvals.studentSigned" ${nestedValue("approvals.studentSigned") === "true" ? "checked" : ""}> Öğrenci onay kısmı dolu</label><label><input type="checkbox" name="approvals.advisorSigned" ${nestedValue("approvals.advisorSigned") === "true" ? "checked" : ""}> Danışman onay kısmı dolu</label></div>
    </div></section>
  </form>`;

const reportTemplate = () => {
  const application = state.application;
  const isFinal = application?.stage === "final";
  const validation = application?.validationReport || [];
  const comparison = application?.comparisonReport || [];
  const combined = [
    ...validation.map(item => ({ title: item.code === "MIDTERM_FILE" ? "Dosya kontrolü" : item.title, message: item.message, status: item.status })),
    ...comparison.filter(item => item.status !== "match" && item.status !== "missing-both").map(item => ({ title: `${item.label} karşılaştırması`, message: `Form: ${displayValue(item.manual)} · Belge: ${displayValue(item.extracted)}${item.status === "similar" ? " · OCR yakın eşleşme buldu" : ""}`, status: isFinal && ["mismatch", "missing-document", "missing-manual"].includes(item.status) ? "error" : "warning" })),
  ];
  const review = application?.adminReview?.approved ? application.adminReview : null;
  const isAdmin = state.role === "admin";
  const fileAccepted = !isFinal && validation.length > 0 && validation.every(item => item.status === "success");
  const badge = isFinal ? (application?.readiness ? "Teslime hazır" : "Düzeltme gerekli") : fileAccepted ? "Dosya uygun" : "Analiz bekleniyor";
  const success = validation.filter(item => item.status === "success").length + comparison.filter(item => item.status === "match").length;
  const warning = combined.filter(item => item.status === "warning").length;
  const error = combined.filter(item => item.status === "error").length;
  const total = success + warning + error;
  const analyzed = Boolean(application?.document?.originalName) && total > 0;
  const score = analyzed ? Math.round((success / total) * 100) : null;
  const scoreTone = score === null ? "empty" : score >= 80 ? "good" : score >= 50 ? "mid" : "low";
  const scoreCaption = analyzed ? `${total} kontrolün ${success} tanesi başarılı.` : "Belge yüklendiğinde skor hesaplanır.";
  const rows = combined.length ? combined : [{ title: "Henüz analiz yapılmadı", message: "Önce bilgi formunu kaydet ve Ek-16 belgesini yükle.", status: "warning" }];
  return `
  <div class="dashboard-page-head"><div><h2>Kontrol raporu</h2><p>${escapeHtml(application?.document?.originalName || "Belge yüklenmedi")} · ${isFinal ? "Final doğrulamaları" : "Dosya kontrolü ve alan karşılaştırması"}</p></div><div class="page-head-actions">${application?.document?.originalName ? `<button class="dash-secondary" data-view-document="${escapeHtml(application._id)}">▤ Belgeyi görüntüle</button>` : ""}${isAdmin && application?._id ? `<button class="dash-secondary" data-edit-application="${escapeHtml(application._id)}">✎ Bilgileri düzenle</button>` : ""}${isAdmin && application?.document?.originalName ? `<button class="dash-secondary" data-download-report="${escapeHtml(application._id)}">↓ Raporu indir</button>` : ""}${isAdmin ? "" : `<button class="dash-secondary" data-nav="manual">Bilgileri düzenle</button>`}${isAdmin ? reviewActionsTemplate(application) : `<button class="dash-primary" data-open-upload>⇧ ${application?.document ? "Yeniden yükle" : "Belge yükle"}</button>`}</div></div>
  ${review ? `<div class="locked-note review-note"><span>✓</span> Yönetici belgeyi gözle inceleyip onayladı (${new Date(review.reviewedAt).toLocaleString("tr-TR")}): ${escapeHtml(review.note)}</div>` : ""}
  <article class="panel-card"><div class="validation-summary"><div class="score-large ${scoreTone}" style="--score:${score ?? 0}%" role="img" aria-label="${score === null ? "Skor henüz hesaplanmadı" : `Skor yüzde ${score}`}"><span><strong>${score ?? "—"}</strong>${score === null ? "" : "<small>%</small>"}</span></div><div><div class="panel-card-head"><div><h3>${isFinal ? "Belge hazırlık skoru" : "Dosya uygunluğu"}</h3><p>${escapeHtml(scoreCaption)} ${isFinal ? (application?.readiness ? "Belge teslime hazır." : "Eksik ve uyuşmayan alanları düzelttikten sonra yeniden analiz et.") : "Dosya kontrolleri sonucu belirler; alan farkları bilgi amaçlı raporlanır."}</p></div></div><div class="summary-counts"><div class="summary-count ok"><b>${success}</b><span>Başarılı</span></div><div class="summary-count warn"><b>${warning}</b><span>Uyarı</span></div><div class="summary-count error"><b>${error}</b><span>Hata</span></div></div></div></div></article>
  <article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Kontrol sonuçları</h3><p>Manuel bilgiler, belge alanları ve doğrulama kuralları</p></div><span class="status-badge ${application?.readiness || fileAccepted ? "complete" : "error"}">${badge}</span></div><div class="results-list">${rows.map(item => { const css = item.status === "success" ? "ok" : item.status === "warning" ? "warn" : "error"; return `<div class="result-row ${css}"><i>${css === "ok" ? "✓" : "!"}</i><div><b>${escapeHtml(item.title)}</b><span>${escapeHtml(item.message)}</span></div><em>${css === "ok" ? "Başarılı" : css === "warn" ? "Bilgi" : "Düzelt"}</em></div>`; }).join("")}</div></article>
  ${comparisonTableTemplate(application)}
  ${uploadedDocumentCardTemplate(application)}`;
};

const comparisonStatusView = {
  match: ["complete", "Eşleşiyor"], similar: ["review", "Yakın eşleşme"], mismatch: ["error", "Uyuşmuyor"],
  "missing-document": ["error", "Belgede okunamadı"], "missing-manual": ["error", "Formda boş"], "missing-both": ["uploaded", "İkisi de boş"],
};

function comparisonTableTemplate(application) {
  const items = application?.comparisonReport || [];
  if (!items.length) return "";
  const counts = items.reduce((output, item) => ({ ...output, [item.status]: (output[item.status] || 0) + 1 }), {});
  const summary = [["match", "eşleşen"], ["similar", "yakın"], ["mismatch", "uyuşmayan"], ["missing-document", "belgede okunamayan"]].filter(([key]) => counts[key]).map(([key, label]) => `${counts[key]} ${label}`).join(" · ");
  const rows = items.map(item => {
    const [css, label] = comparisonStatusView[item.status] || ["uploaded", item.status];
    return `<tr><td><b>${escapeHtml(item.label)}</b></td><td>${escapeHtml(displayValue(comparisonText(item.manual)))}</td><td>${escapeHtml(displayValue(comparisonText(item.extracted)))}</td><td><span class="status-badge ${css}">${label}</span></td></tr>`;
  }).join("");
  return `<article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Alan alan OCR sonuçları</h3><p>Bilgi formuna girilen değer ile belgeden okunan değer · ${escapeHtml(summary)}</p></div></div><div class="data-table-wrap"><table class="data-table comparison-table"><thead><tr><th>Alan</th><th>Bilgi formu</th><th>Belgeden okunan</th><th>Durum</th></tr></thead><tbody>${rows}</tbody></table></div></article>`;
}

function comparisonText(value) {
  if (value && typeof value === "object") return value.fullText || Object.values(value).filter(Boolean).join(" ");
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return value.slice(0, 10).split("-").reverse().join(".");
  return value;
}

function googleFormStatusText(form) {
  if (!form?.url) return "Bağlantı girilmedi";
  if (form.submittedAt) return `Yanıt gönderildi · ${new Date(form.submittedAt).toLocaleString("tr-TR")}`;
  if (form.lastError) return `Gönderilemedi: ${form.lastError}`;
  return `Kayıtlı · ${form.mapping?.length || 0} soru eşleşti · tamamlanınca gönderilecek`;
}

function displayValue(value) {
  if (typeof value === "boolean") return value ? "Evet" : "Hayır";
  return value === "" || value === undefined || value === null ? "boş" : value;
}

function reviewActionsTemplate(application) {
  if (!application?._id || application.status === "completed") return "";
  const id = escapeHtml(application._id);
  const canApprove = application.stage === "final" && application.document?.originalName && !application.readiness;
  return `${canApprove ? `<button class="dash-secondary" data-approve-application="${id}">İnceledim, onayla</button>` : ""}<button class="dash-primary" data-complete="${id}" ${application.readiness ? "" : "disabled title=\"Önce doğrulama hataları giderilmeli veya belge yönetici tarafından onaylanmalı\""}>✓ Tamamla</button>`;
}

function formatFileSize(bytes) {
  if (!bytes) return "—";
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function uploadedDocumentCardTemplate(application) {
  const file = application?.document;
  if (!file?.originalName) return "";
  const meta = application.extractionMeta || {};
  const methods = { "pdf-text": "PDF metni", "pdf-text-visual-approval": "PDF metni + görsel onay analizi", "pdf-tesseract-ocr": "PDF OCR (Tesseract)", "tesseract-ocr": "Görsel OCR (Tesseract)", "pdf-vision-ocr": "PDF OCR (Google Cloud Vision)", "vision-ocr": "Görsel OCR (Google Cloud Vision)", "docx-table-parser": "Word belgesi", "legacy-doc-parser": "Eski Word belgesi" };
  const details = [
    ["Dosya", file.originalName],
    ["Tür / boyut", `${file.mimeType || "—"} · ${formatFileSize(file.size)}`],
    ["Yüklenme", application.updatedAt ? new Date(application.updatedAt).toLocaleString("tr-TR") : "—"],
    ["Okuma yöntemi", `${methods[meta.method] || meta.method || "—"}${Number.isFinite(meta.confidence) ? ` · OCR güveni %${Math.round(meta.confidence)}` : ""}`],
    ["SHA-256", file.sha256 ? `${file.sha256.slice(0, 16)}…` : "—"],
    ["Google Form", googleFormStatusText(application.googleForm)],
    ...(meta.referenceCorrections?.length ? [["Liste düzeltmeleri", meta.referenceCorrections.map(item => `${item.original} → ${item.corrected} (%${Math.round(item.score * 100)})`).join("; ")]] : []),
  ];
  return `<article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Yüklenen belge</h3><p>Sisteme yüklenen orijinal dosya</p></div><div class="page-head-actions"><button class="dash-secondary" data-download-document="${escapeHtml(application._id)}">↓ İndir</button><button class="dash-primary" data-view-document="${escapeHtml(application._id)}">▤ Görüntüle</button></div></div><div class="info-list">${details.map(([label, value]) => `<div class="info-item"><i>•</i><div><b>${escapeHtml(label)}</b><span>${escapeHtml(value)}</span></div></div>`).join("")}</div></article>`;
}

const scheduleTemplate = () => {
  const application = state.application;
  const dayNumberMap = { Pazar: 0, Pazartesi: 1, Salı: 2, Çarşamba: 3, Perşembe: 4, Cuma: 5, Cumartesi: 6 };
  const selected = application?.selectedWeekdays?.length ? application.selectedWeekdays : state.scheduleDays.map(day => dayNumberMap[day]);
  const startValue = application?.internshipStart || application?.manualData?.company?.startDate;
  const endValue = application?.internshipEnd || application?.manualData?.company?.endDate;
  const start = startValue ? new Date(startValue).toISOString().slice(0, 10) : "";
  const end = endValue ? new Date(endValue).toISOString().slice(0, 10) : "";
  const dateRule = application?.validationReport?.find(item => item.code === "ACADEMIC_DATE");
  const internshipRule = application?.validationReport?.find(item => item.code === "INTERNSHIP_DAYS");
  return `
  <div class="dashboard-page-head"><div><h2>Staj takvimi</h2><p>Staj tarih aralığını ve haftalık çalışma günlerini seç; sistem gün sayısını hesaplasın.</p></div><div class="page-head-actions"><button class="dash-primary" data-save-schedule>Değişiklikleri kaydet</button></div></div>
  <div class="schedule-grid">
    <article class="panel-card">
      <div class="panel-card-head"><div><h3>Tarih aralığı</h3><p>Öğretim yılı: ${escapeHtml(application?.manualData?.student?.academicYear || "—")}</p></div></div>
      <div class="schedule-grid"><div class="form-group"><label for="start-date">Başlangıç tarihi</label><input class="form-control" id="start-date" type="date" value="${start}"></div><div class="form-group"><label for="end-date">Bitiş tarihi</label><input class="form-control" id="end-date" type="date" value="${end}"></div></div>
      <div class="form-group" style="margin-top:18px"><label>Haftalık staj günleri</label><div class="day-selector">${[[1,"Pazartesi"],[2,"Salı"],[3,"Çarşamba"],[4,"Perşembe"],[5,"Cuma"],[6,"Cumartesi"],[0,"Pazar"]].map(([number,day])=>`<button class="${selected.includes(number)?"selected":""}" data-day="${day}">${day.slice(0,3)}</button>`).join("")}</div></div>
      <div class="calculation-box"><div><b>${application?.calculatedInternshipDays ?? 0}</b><span>Hesaplanan staj günü</span></div><div><b>${selected.length}</b><span>Haftalık gün</span></div><div><b>${application?.manualData?.company?.internshipDays ?? "—"}</b><span>Belgede beyan edilen</span></div></div>
    </article>
    <article class="panel-card">
      <div class="panel-card-head"><div><h3>Takvim kontrolü</h3><p>Belgedeki tarihlerle karşılaştırma</p></div></div>
      <div class="results-list">
        <div class="result-row ${dateRule?.status === "success" ? "ok" : "warn"}"><i>${dateRule?.status === "success" ? "✓" : "!"}</i><div><b>Öğretim yılı ve teslim tarihi</b><span>${escapeHtml(dateRule?.message || "Final analizi sonrasında değerlendirilir.")}</span></div><em>${dateRule?.status === "success" ? "Uygun" : "Kontrol et"}</em></div>
        <div class="result-row ${internshipRule?.status === "success" ? "ok" : "warn"}"><i>${internshipRule?.status === "success" ? "✓" : "!"}</i><div><b>Staj gün sayısı</b><span>${escapeHtml(internshipRule?.message || "Takvimi kaydedip belgeyi analiz edin.")}</span></div><em>${internshipRule?.status === "success" ? "Eşleşti" : "Bekliyor"}</em></div>
      </div>
    </article>
  </div>`;
};

const questionTypeLabels = { short: "Kısa yanıt", paragraph: "Paragraf", choice: "Çoktan seçmeli", dropdown: "Açılır liste", checkbox: "Onay kutusu", scale: "Ölçek", grid: "Tablo", date: "Tarih", time: "Saat", file: "Dosya yükleme", other: "Diğer" };

function formMappingTemplate() {
  const form = state.formInspection;
  if (!form) {
    const saved = state.application?.googleForm;
    if (!saved?.mapping?.length) return `<div class="locked-note"><span>i</span> Bağlantıyı yapıştırıp soruları getir. Sistem form sorularını Ek-16 alanlarıyla kendisi eşleştirir; sen yalnızca kontrol edersin.</div>`;
    const sent = saved.submittedAt ? `Yanıt ${new Date(saved.submittedAt).toLocaleString("tr-TR")} tarihinde forma kaydedildi.` : "Başvuru tamamlandığında yanıt otomatik gönderilecek.";
    return `<div class="locked-note"><span>✓</span> <b>${escapeHtml(saved.title || "Google Form")}</b> kayıtlı, ${saved.mapping.length} soru eşleştirildi. ${sent}</div>${saved.lastError ? `<div class="locked-note form-error"><span>!</span> Son gönderim hatası: ${escapeHtml(saved.lastError)}</div>` : ""}`;
  }
  const savedPaths = Object.fromEntries((state.application?.googleForm?.mapping || []).map(item => [item.entryId, item.path]));
  const rows = form.questions.map(question => {
    const unsupported = ["file", "grid", "time"].includes(question.type);
    const current = savedPaths[question.entryId] || question.suggestion;
    const options = form.fields.map(field => `<option value="${escapeHtml(field.path)}" ${field.path === current ? "selected" : ""}>${escapeHtml(field.label)}</option>`).join("");
    return `<div class="mapping-row ${question.required && !current ? "missing" : ""}"><div><b>${escapeHtml(question.title)}${question.required ? " <em>*</em>" : ""}</b><span>${questionTypeLabels[question.type] || "Diğer"}${question.required ? " · zorunlu" : ""}</span></div>${unsupported ? `<span class="mapping-unsupported">Otomatik doldurulamaz</span>` : `<select class="form-control" data-mapping-entry="${escapeHtml(question.entryId)}" data-mapping-title="${escapeHtml(question.title)}" aria-label="${escapeHtml(question.title)} için Ek-16 alanı"><option value="">Boş bırak</option>${options}</select>`}</div>`;
  }).join("");
  return `<div class="panel-card-head mapping-head"><div><h3>${escapeHtml(form.title)}</h3><p>${form.questions.length} soru bulundu. Eşleşmeleri kontrol edip kaydet.</p></div><button class="dash-primary" data-save-mapping>Eşleştirmeyi kaydet</button></div><div class="mapping-list">${rows}</div>`;
}

const formTemplate = () => {
  const locked = state.application?.status === "completed";
  return `
  <div class="dashboard-page-head"><div><h2>Google Form bağlantısı</h2><p>Belgen tamamlandığında bilgilerin aktarılacağı staj evrakı teslim formunu ekle.</p></div></div>
  <article class="panel-card url-card">
    <div class="panel-card-head"><div><h3>Form bağlantısı</h3><p>docs.google.com/forms veya forms.gle bağlantısı</p></div></div>
    <div class="form-group"><label for="form-url">Google Form URL’si</label><div class="url-field"><input class="form-control" id="form-url" type="url" placeholder="https://docs.google.com/forms/d/e/.../viewform" value="${escapeHtml(state.formInspection?.url || state.application?.googleForm?.url || "")}" ${locked ? "disabled" : ""}><button class="dash-primary" data-inspect-form ${locked ? "disabled" : ""}>Soruları getir</button></div></div>
    <div id="form-mapping" style="margin-top:20px">${formMappingTemplate()}</div>
  </article>`;
};

const profileTemplate = (role = state.role) => {
  const profile = userProfiles[role];
  const user = state.session?.user || {};
  const studentFields = [
    ["Öğrenci numarası",user.studentNo || "—"],["Uyruk",user.nationality || "—"],["Doğum tarihi",user.birthDate ? new Date(user.birthDate).toLocaleDateString("tr-TR") : "—"],["Bölüm",user.department || "—"],["Öğretim yılı",user.academicYear || "—"],["E-posta",user.email || "—"],["Telefon",user.phone || "—"],["Önceki staj günü",`${user.previousInternshipDays || 0} gün`],["Sağlık yardımı",user.healthStatus || "—"]
  ];
  const adminFields = [["Yetki rolü","ROLE_ADMIN"],["E-posta",user.email || "—"],["Hesap oluşturma",user.createdAt ? new Date(user.createdAt).toLocaleDateString("tr-TR") : "—"],["Hesap durumu",user.isActive === false ? "Pasif" : "Aktif"]];
  const fields = role === "student" ? studentFields : adminFields;
  const phone = splitPhone(user.phone);
  const phoneEditor = role === "student" ? `<form id="profile-phone-form" class="profile-phone-editor"><div><strong>Telefon numarasını güncelle</strong><p>Numara ülke koduyla birlikte tek biçimde kaydedilir.</p></div><div class="phone-input-group"><select class="form-control country-code" name="phoneCountryCode" aria-label="Ülke kodu">${countryOptions(phone.countryCode)}</select><input class="form-control" name="phone" inputmode="tel" value="${escapeHtml(phone.localNumber)}" placeholder="532 123 45 67" required><button class="dash-primary" type="submit">Güncelle</button></div></form>` : "";
  return `<div class="dashboard-page-head"><div><h2>${role === "student" ? "Profil bilgilerim" : "Yönetici profili"}</h2><p>${role === "student" ? "Hesap oluştururken kaydettiğin bilgiler." : "Yönetici hesap ve yetki bilgilerinin özeti."}</p></div></div>
  <div class="profile-grid"><article class="panel-card profile-card"><div class="profile-big-avatar">${profile.initials}</div><h3>${escapeHtml(profile.name)}</h3><p>${escapeHtml(profile.number)}</p><span class="status-badge complete">Aktif hesap</span></article><article class="panel-card"><div class="panel-card-head"><div><h3>Kayıtlı bilgiler</h3><p>Hesap oluşturma: ${user.createdAt ? new Date(user.createdAt).toLocaleDateString("tr-TR") : "—"}</p></div></div><div class="profile-data">${fields.map(([label,value])=>`<div class="data-field"><span>${label}</span><b>${escapeHtml(value)}</b></div>`).join("")}</div>${phoneEditor}</article></div>`;
};

const adminOverviewTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Yönetim özeti</h2><p>Başvuruların, analizlerin ve dönem yoğunluğunun güncel görünümü.</p></div><div class="page-head-actions"><button class="dash-secondary" data-nav="dataset">⇧ Veri seti yükle</button><button class="dash-primary" data-nav="applications">Tüm başvurular</button></div></div>
  <div class="stats-row admin-stats">
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">▤</span><span class="stat-change neutral">Güncel</span></div><strong>—</strong><span>Toplam başvuru</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">✓</span><span class="stat-change neutral">Güncel</span></div><strong>—</strong><span>Tamamlanan</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">⌁</span><span class="stat-change neutral">Aktif</span></div><strong>—</strong><span>İncelenen</span></article>
    <article class="stat-card"><div class="stat-top"><span class="stat-icon">!</span><span class="stat-change neutral">Aksiyon</span></div><strong>—</strong><span>Eksik / hatalı</span></article>
  </div>
  <div class="dashboard-grid">
    <div>
      <article class="panel-card chart-card"><div class="panel-card-head"><div><h3>Haftalık başvuru yoğunluğu</h3><p>Son yedi gün</p></div><button class="panel-link" data-nav="reports">Raporlar →</button></div><div class="chart-bars">${[[42,"Pzt"],[65,"Sal"],[51,"Çar"],[82,"Per"],[95,"Cum"],[38,"Cmt"],[24,"Paz"]].map(([height,day],i)=>`<div class="bar-group"><div class="bar ${i===4?"active":""}" style="height:${height}%"></div><span>${day}</span></div>`).join("")}</div></article>
      <article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Son başvurular</h3><p>En son güncellenen kayıtlar</p></div><button class="panel-link" data-nav="applications">Tümünü gör →</button></div>${applicationsTable(true)}</article>
    </div>
    <div>
      <article class="panel-card"><div class="panel-card-head"><div><h3>Durum dağılımı</h3><p>Sistemdeki güncel başvurular</p></div></div><div class="donut-wrap"><div class="donut"><strong>—</strong><small>kayıt</small></div><div class="chart-legend"><span><i></i>Veriler yükleniyor</span></div></div></article>
      <article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Yönetim akışı</h3><p>Başvuruyu güvenle tamamlama adımları</p></div></div><div class="info-list"><div class="info-item"><i>1</i><div><b>Doğrulama raporunu inceleyin</b><span>Belge, kullanıcı profili ve test veri seti sonuçlarını karşılaştırın.</span></div></div><div class="info-item"><i>2</i><div><b>Google Form aktarımını doğrulayın</b><span>Form gönderimi başarılı olmadan kayıt tamamlanmaz.</span></div></div><div class="info-item"><i>3</i><div><b>Ek-17 belgesini oluşturun</b><span>Yalnızca tamamlanan başvurular belge üretimine açılır.</span></div></div></div></article>
    </div>
  </div>`;

function applicationsTable(compact = false, onlyCompleted = false) {
  const rows = state.adminApplications.filter(application => !onlyCompleted || application.status === "completed").slice(0, compact ? 4 : undefined);
  return `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>Öğrenci</th><th>Bölüm</th><th>Yükleme</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${rows.map(adminApplicationRow).join("") || `<tr><td colspan="5">Kayıtlar yükleniyor...</td></tr>`}</tbody></table></div>`;
}

const applicationsTemplate = (completed = false) => `
  <div class="dashboard-page-head"><div><h2>${completed ? "Tamamlanan başvurular" : "Tüm başvurular"}</h2><p>${completed ? "Onaylanan ve öğrenci düzenlemesine kapatılan Ek-16 kayıtları." : "Başvuruları gerçek zamanlı filtreleyin; evrak ve doğrulama sonuçlarını inceleyin."}</p></div><div class="page-head-actions">${completed ? `<button class="dash-primary" data-nav="ek17">＋ Ek-17 oluştur</button>` : `<button class="dash-secondary" data-export-applications>↓ Listeyi dışa aktar</button>`}</div></div>
  <article class="panel-card">
    ${completed ? `<div class="locked-note"><span>▣</span> Tamamlanan belgeler öğrenci tarafından değiştirilemez; yönetim işlemleri bu panelden yürütülür.</div>` : ""}
    <div class="table-toolbar"><div class="filter-row"><select class="filter-select" data-application-filter="status" ${completed ? "disabled" : ""}><option value="">Tüm durumlar</option><option value="completed" ${completed ? "selected" : ""}>Tamamlandı</option><option value="approved">Onaylandı</option><option value="reviewing">İnceleniyor</option><option value="error">Eksik / hatalı</option><option value="uploaded">Yüklendi</option><option value="draft">Taslak</option></select><input class="filter-select" data-application-filter="department" placeholder="Bölüm"><input class="filter-select" data-application-filter="from" type="date" aria-label="Başlangıç tarihi"><input class="filter-select" data-application-filter="to" type="date" aria-label="Bitiş tarihi"><input class="filter-select" data-application-filter="academicYear" placeholder="Öğretim yılı"><select class="filter-select" data-application-filter="readiness"><option value="">Hazırlık durumu</option><option value="1">Teslime hazır</option><option value="0">Hazır değil</option></select><select class="filter-select" data-application-filter="method"><option value="">Tüm okuma yöntemleri</option><option value="vision">Google Cloud Vision</option><option value="tesseract">Tesseract</option><option value="text">Belge metni</option></select></div><input class="table-search" data-application-filter="search" type="search" placeholder="Ad veya öğrenci no ara..."></div>
    ${applicationsTable(false, completed)}
    <div class="pagination" id="applications-pagination"></div>
  </article>`;

const datasetStatusView = {
  imported: { icon: "✓", className: "", label: "Aktarıldı" },
  partial: { icon: "!", className: "warn", label: "Eksik alanlarla aktarıldı" },
  skipped: { icon: "–", className: "warn", label: "Atlandı" },
  failed: { icon: "×", className: "fail", label: "Okunamadı" },
};

function datasetImportResultTemplate() {
  const result = state.datasetImport;
  if (!result?.files?.length) return "";
  const summary = result.rowCount
    ? `${result.rowCount} öğrenci kaydı aktarıldı`
    : "Hiçbir kayıt aktarılamadı";
  const items = result.files.map(file => {
    const view = datasetStatusView[file.status] || datasetStatusView.failed;
    const detail = [
      file.studentNo && file.name ? `${file.studentNo} · ${file.name}` : "",
      file.type === "document" && file.method ? (file.method.includes("ocr") ? `OCR${file.confidence !== undefined ? ` · güven %${file.confidence}` : ""}` : "Belge metni") : "",
      file.message || "",
    ].filter(Boolean).join(" · ");
    return `<div class="activity-item"><i class="${view.className}">${view.icon}</i><div><b>${escapeHtml(file.fileName)}</b><span>${escapeHtml(view.label)}${detail ? ` · ${escapeHtml(detail)}` : ""}</span></div></div>`;
  }).join("");
  const recordsButton = result.importBatch ? `<button class="row-action-text neutral" data-dataset-records="${escapeHtml(result.importBatch)}">Kayıtları ve belgeleri göster</button>` : "";
  return `<div class="dataset-result"><div class="panel-card-head"><div><h3>Son yükleme analizi</h3><p>${escapeHtml(summary)} · ${result.files.length} dosya incelendi</p></div>${recordsButton}</div><div class="activity-list">${items}</div></div>`;
}

function datasetRecordsTemplate() {
  const batch = state.datasetRecords;
  if (!batch) return "";
  const body = batch.loading
    ? `<div class="locked-note"><span>…</span> Kayıtlar getiriliyor.</div>`
    : batch.items.map(record => {
      const file = record.sourceFile || {};
      const source = file.originalName ? `${file.originalName}${file.size ? ` · ${formatFileSize(file.size)}` : ""}` : "Kaynak dosya bilgisi yok";
      return datasetRecordItem(record, source);
    }).join("") || `<div class="locked-note"><span>i</span> Bu aktarımda kayıt yok.</div>`;
  return `<article class="panel-card" style="margin-top:18px" id="dataset-records"><div class="panel-card-head"><div><h3>Aktarım kayıtları</h3><p>${escapeHtml(batch.batch)}${batch.items ? ` · ${batch.items.length} öğrenci` : ""}</p></div><button class="row-action-text neutral" data-close-dataset-records>Kapat</button></div><div class="activity-list">${body}</div></article>`;
}

function datasetRecordItem(record, source) {
  state.recordCache.set(String(record._id), record);
  const file = record.sourceFile || {};
  const view = file.stored ? `<button class="row-action-text neutral" data-view-dataset-file="${escapeHtml(record._id)}">▤ Belge</button>` : "";
  return `<div class="activity-item"><i>${file.stored ? "▤" : "≡"}</i><div><b>${escapeHtml(record.name || "İsimsiz")} · ${escapeHtml(record.studentNo || "—")}</b><span>${escapeHtml([record.department, record.academicYear].filter(Boolean).join(" · ") || "—")} · ${escapeHtml(source)}</span></div><div class="row-actions">${view}<button class="row-action-text neutral" data-edit-record="${escapeHtml(record._id)}">✎ Düzenle</button><button class="row-action-text" data-delete-record="${escapeHtml(record._id)}">Sil</button></div></div>`;
}

const datasetSearchTemplate = () => `<article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Öğrenci kayıtları</h3><p>Kayıt ara, OCR'ın yanlış okuduğu alanları düzelt veya tek öğrenci ekle</p></div><button class="dash-primary" data-add-record>＋ Öğrenci ekle</button></div><input class="table-search" data-record-search type="search" placeholder="Ad veya öğrenci no ara..." style="width:100%;margin-bottom:12px"><div class="activity-list" id="record-search-results"><div class="locked-note"><span>…</span> Kayıtlar getiriliyor.</div></div></article>`;

const datasetTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Test veri seti</h2><p>Öğrenci kayıtlarını sisteme aktarmak için Excel/CSV dosyası veya EK-16 belgeleri (PDF, Word, JPEG, PNG) yükle.</p></div><div class="page-head-actions"><a class="dash-secondary" href="../sample-data/students.csv" download>↓ Örnek şablon</a></div></div>
  <div class="dashboard-grid">
    <div><article class="panel-card"><div class="panel-card-head"><div><h3>Veri seti yükle</h3><p>.xlsx, .csv, .pdf, .docx, .jpg veya .png · tek seferde en fazla 20 dosya · dosya başına en fazla 10 MB</p></div></div><div class="dataset-drop${state.datasetUploading ? " busy" : ""}"><div><div class="dataset-icon">${state.datasetUploading ? "…" : "⇧"}</div><h3>${state.datasetUploading ? "Dosyalar analiz ediliyor" : "Öğrenci veri dosyalarını seç"}</h3><p>${state.datasetUploading ? "Taranmış belgelerde OCR çalıştığı için bu işlem birkaç dakika sürebilir." : "Dosyaları buraya sürükle veya bilgisayarından seç. Birden fazla EK-16 belgesi seçebilirsin."}</p><input id="dataset-input" type="file" accept=".xlsx,.csv,.pdf,.doc,.docx,.jpg,.jpeg,.png" multiple hidden><button data-dataset-upload${state.datasetUploading ? " disabled" : ""}>${state.datasetUploading ? "Analiz ediliyor…" : "Dosya seç"}</button></div></div>${datasetImportResultTemplate()}</article>${datasetSearchTemplate()}${datasetRecordsTemplate()}</div>
    <div><article class="panel-card"><div class="panel-card-head"><div><h3>Aktarım geçmişi</h3><p>Son 20 veri seti yüklemesi</p></div></div><div class="activity-list" id="dataset-history"><div class="activity-item"><i>…</i><div><b>Yükleniyor</b><span>Aktarım kayıtları getiriliyor.</span></div></div></div></article><article class="panel-card" style="margin-top:18px"><div class="panel-card-head"><div><h3>Zorunlu sütunlar</h3><p>Dosyada bulunması gereken alanlar</p></div></div><div class="info-list"><div class="info-item"><i>1</i><div><b>Kimlik</b><span>Ad soyad, kimlik no, uyruk, öğrenci no, doğum tarihi.</span></div></div><div class="info-item"><i>2</i><div><b>Akademik bilgi</b><span>Bölüm, teslim yılı ve önceki staj gün sayısı.</span></div></div><div class="info-item"><i>3</i><div><b>İletişim</b><span>Adres, e-posta, telefon ve sağlık yardımı statüsü.</span></div></div><div class="info-item"><i>4</i><div><b>EK-16 yüklemesi</b><span>Her PDF, Word veya görüntü dosyası bir öğrencinin EK-16 formu olmalı. Öğrenci no ve ad soyad okunamayan dosyalar atlanır; eksik alanlar raporda gösterilir.</span></div></div></div></article></div>
  </div>`;

const reportsAdminTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Başvuru raporları</h2><p>OCR güveni ve doğrulama sonuçları doğrudan başvuru kayıtlarından hesaplanır.</p></div><div class="page-head-actions"><button class="dash-secondary" data-export-applications>↓ Rapor verisini indir</button></div></div>
  <div class="stats-row report-stats"><article class="stat-card"><div class="stat-top"><span class="stat-icon">▤</span></div><strong>—</strong><span>Toplam başvuru</span></article><article class="stat-card"><div class="stat-top"><span class="stat-icon">✓</span></div><strong>—</strong><span>Teslime hazır</span></article><article class="stat-card"><div class="stat-top"><span class="stat-icon">◎</span></div><strong>—</strong><span>Ortalama OCR güveni</span></article><article class="stat-card"><div class="stat-top"><span class="stat-icon">!</span></div><strong>—</strong><span>Toplam hata</span></article></div>
  <div class="dashboard-grid"><article class="panel-card chart-card"><div class="panel-card-head"><div><h3>Son yedi gün</h3><p>Günlük başvuru ve hazır kayıt sayısı</p></div></div><div class="chart-bars" id="report-daily-bars"></div></article><article class="panel-card"><div class="panel-card-head"><div><h3>Sık görülen doğrulama sorunları</h3><p>Gerçek kural sonuçları</p></div></div><div class="results-list" id="report-rule-list"><div class="result-row warn"><i>…</i><div><b>Rapor hazırlanıyor</b><span>Doğrulama sonuçları yükleniyor.</span></div></div></div></article></div>`;

function academicYearOf(application) {
  return String(application.manualData?.student?.academicYear || "").match(/20\d{2}\s*[-/–—]\s*20\d{2}/)?.[0]?.replace(/\s/g, "").replace(/[/–—]/, "-") || "—";
}

const ek17Group = application => `${application.manualData?.student?.department || "—"} · ${academicYearOf(application)}`;

const ek17Template = () => {
  const completed = state.adminApplications.filter(item => item.status === "completed");
  const groups = [...new Set(completed.map(ek17Group))].sort((a, b) => a.localeCompare(b, "tr"));
  if (!groups.includes(state.ek17.group)) { state.ek17.group = groups[0]; state.ek17.selected = completed.filter(item => ek17Group(item) === groups[0]).map(item => item._id); }
  const visible = completed.filter(item => ek17Group(item) === state.ek17.group);
  const selected = visible.filter(item => state.ek17.selected.includes(item._id));
  const preparer = state.ek17.preparer || { name: state.session?.user?.name || "", phone: state.session?.user?.phone || "" };
  const dateText = value => value ? new Date(value).toLocaleDateString("tr-TR") : "—";
  const rows = visible.map(item => {
    const student = item.manualData?.student || {};
    const company = item.manualData?.company || {};
    const id = escapeHtml(item._id);
    return `<tr><td><input type="checkbox" data-ek17-select="${id}" ${state.ek17.selected.includes(item._id) ? "checked" : ""} aria-label="${escapeHtml(student.name || "Öğrenci")} seç"></td><td><b>${escapeHtml(student.name || "—")}</b><br><span>${escapeHtml(student.studentNo || "—")}</span></td><td>${escapeHtml(student.identityNo || "—")}${String(student.identityNo || "").startsWith("99") ? `<br><span>${escapeHtml(student.nationality || "Yabancı")}</span>` : ""}</td><td>${dateText(student.birthDate)}</td><td>${escapeHtml(student.healthStatus ?? "—")}</td><td>${dateText(company.startDate)}<br>${dateText(company.endDate)}</td><td>${escapeHtml(company.internshipDays ?? "—")}</td><td><input class="form-control ek17-absent" type="number" min="0" max="366" step="1" data-ek17-absent="${id}" value="${escapeHtml(state.ek17.absentDays[item._id] ?? item.absentDays ?? 0)}" aria-label="Devam etmediği gün"></td><td>${company.abroad ? "E" : "H"}</td><td>${escapeHtml(company.name || "—")}</td></tr>`;
  }).join("");
  return `
  <div class="dashboard-page-head"><div><h2>Ek-17 oluştur</h2><p>Tamamlanan başvuruları seç; sistem bölümün resmî “Staj Başvuru Listesi” Excel şablonunu doldursun.</p></div><div class="page-head-actions"><button class="dash-secondary" data-nav="completed">Tamamlananları görüntüle</button><button class="dash-primary" data-generate-ek17 ${selected.length ? "" : "disabled"}>↓ Excel oluştur (${selected.length})</button></div></div>
  <article class="panel-card">${completed.length ? `
    <div class="ek17-settings">
      <label>Bölüm ve öğretim yılı<select class="form-control" id="ek17-group">${groups.map(group => `<option ${group === state.ek17.group ? "selected" : ""}>${escapeHtml(group)}</option>`).join("")}</select></label>
      <label>Düzenleyenin adı soyadı<input class="form-control" data-ek17-preparer="name" value="${escapeHtml(preparer.name)}"></label>
      <label>Düzenleyenin telefonu<input class="form-control" data-ek17-preparer="phone" value="${escapeHtml(preparer.phone)}"></label>
    </div>
    <div class="data-table-wrap"><table class="data-table ek17-table"><thead><tr><th><input type="checkbox" data-ek17-all ${selected.length === visible.length ? "checked" : ""} aria-label="Tümünü seç"></th><th>Öğrenci</th><th>T.C. no / uyruk</th><th>Doğum</th><th>Sağlık</th><th>Staj tarihleri</th><th>Gün</th><th>Devam etmediği</th><th>Yurtdışı</th><th>İşletme</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="locked-note"><span>i</span> Ek-17 üretmek için önce bir başvuruyu Tamamlandı durumuna getirin.</div>`}</article>`;
};

function renderDashboardPage(page = "overview") {
  state.page = page;
  const content = document.querySelector("#dashboard-content");
  const templates = state.role === "student"
    ? { overview: studentOverviewTemplate, manual: manualFormTemplate, upload: studentUploadTemplate, report: reportTemplate, schedule: scheduleTemplate, form: formTemplate, profile: () => profileTemplate("student") }
    : { overview: adminOverviewTemplate, applications: () => applicationsTemplate(false), completed: () => applicationsTemplate(true), dataset: datasetTemplate, users: usersTemplate, audit: auditTemplate, reports: reportsAdminTemplate, report: reportTemplate, manual: manualFormTemplate, ek17: ek17Template, profile: () => profileTemplate("admin") };
  const renderer = templates[page] || templates.overview;
  content.innerHTML = renderer();
  document.querySelector("#dashboard-title").textContent = pageTitles[page] || "Genel Bakış";
  document.querySelector("#dashboard-breadcrumb").textContent = `${state.role === "student" ? "Öğrenci Paneli" : "Yönetici Paneli"} / ${pageTitles[page] || "Genel Bakış"}`;
  document.querySelectorAll("#side-nav button[data-nav]").forEach(button => button.classList.toggle("active", button.dataset.nav === page));
  document.querySelector("#app-sidebar").classList.remove("open");
  if (page === "manual") syncEngineerDepartmentVisibility();
  window.scrollTo({ top: 0, behavior: "smooth" });
  hydrateDashboardPage(page);
}

function renderSidebar() {
  document.querySelector("#side-nav").innerHTML = navItems[state.role].map(item => {
    if (item.type === "title") return `<div class="side-nav-title">${item.label}</div>`;
    return `<button data-nav="${item.id}" class="${item.id === state.page ? "active" : ""}"><span class="nav-icon">${item.icon}</span>${item.label}${item.badge ? `<span class="nav-badge">${item.badge}</span>` : ""}</button>`;
  }).join("");
}

function updateDashboardProfile() {
  const profile = userProfiles[state.role];
  document.querySelector("#profile-avatar").textContent = profile.initials;
  document.querySelector("#profile-name").textContent = profile.name;
  document.querySelector("#profile-number").textContent = profile.number;
  document.querySelector("#header-avatar").textContent = profile.initials;
  document.querySelector("#header-name").textContent = profile.name;
  document.querySelector("#header-role").textContent = profile.roleLabel;
  document.querySelector("#sidebar-role").textContent = profile.panelLabel;
}

function syncSessionProfile(user) {
  if (!user) return;
  state.role = user.role;
  const initials = String(user.name || "Kullanıcı").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  userProfiles[user.role] = {
    name: user.name,
    shortName: String(user.name).split(" ")[0],
    initials,
    number: user.studentNo || "Sistem Yöneticisi",
    roleLabel: user.role === "admin" ? "Yönetici" : "Öğrenci",
    panelLabel: user.role === "admin" ? "yönetici paneli" : "öğrenci paneli",
  };
}

async function hydrateDashboardPage(page) {
  try {
    if (state.role === "admin" && page === "overview") {
      const [response, reports, applications] = await Promise.all([window.EvraqaApi.adminStats(), window.EvraqaApi.adminReports(), window.EvraqaApi.adminApplications("limit=4")]);
      const values = [response.data.total, response.data.completed, response.data.reviewing, response.data.error];
      document.querySelectorAll(".admin-stats .stat-card>strong").forEach((element, index) => { if (values[index] !== undefined) element.textContent = values[index]; });
      state.adminApplications = applications.data.items;
      const table = document.querySelector(".data-table tbody");
      if (table) table.innerHTML = state.adminApplications.map(adminApplicationRow).join("") || `<tr><td colspan="5">Henüz başvuru bulunmuyor.</td></tr>`;
      const bars = document.querySelector(".chart-bars");
      if (bars) bars.innerHTML = reportBars(reports.data.daily);
      const donut = document.querySelector(".donut");
      if (donut) { donut.innerHTML = `<strong>${reports.data.total}</strong><small>kayıt</small>`; donut.style.background = donutBackground(reports.data.statusCounts, reports.data.total); }
      const legend = document.querySelector(".chart-legend");
      if (legend) legend.innerHTML = Object.entries(statusView).filter(([status]) => reports.data.statusCounts[status]).map(([status, [label, color]]) => `<span><i style="background:${color}"></i>${label} · ${reports.data.statusCounts[status]}</span>`).join("") || "Henüz kayıt yok.";
    }
    if (state.role === "admin" && ["applications", "completed"].includes(page)) {
      await loadAdminApplicationsFromFilters();
    }
    if (state.role === "admin" && page === "reports") {
      const response = await window.EvraqaApi.adminReports();
      const totalErrors = response.data.rules.reduce((sum, rule) => sum + rule.error + rule.warning, 0);
      const values = [response.data.total, response.data.ready, response.data.averageConfidence === null ? "—" : `%${response.data.averageConfidence}`, totalErrors];
      document.querySelectorAll(".report-stats .stat-card>strong").forEach((element, index) => { element.textContent = values[index]; });
      document.querySelector("#report-daily-bars").innerHTML = reportBars(response.data.daily);
      document.querySelector("#report-rule-list").innerHTML = response.data.rules.slice(0, 8).map(rule => `<div class="result-row ${rule.error ? "error" : "warn"}"><i>!</i><div><b>${escapeHtml(rule.title)}</b><span>${rule.error} hata · ${rule.warning} uyarı · ${rule.success} başarılı</span></div><em>${rule.error + rule.warning}</em></div>`).join("") || `<div class="locked-note"><span>i</span> Henüz doğrulama sonucu bulunmuyor.</div>`;
    }
    if (state.role === "admin" && page === "dataset") {
      const response = await window.EvraqaApi.datasetHistory();
      document.querySelector("#dataset-history").innerHTML = response.data.map(item => `<div class="activity-item"><i>✓</i><div><b>${item.rowCount} öğrenci kaydı</b><span>${new Date(item.importedAt).toLocaleString("tr-TR")} · ${escapeHtml(item._id)}</span></div><div class="row-actions"><button class="row-action-text neutral" data-dataset-records="${escapeHtml(item._id)}">Kayıtlar</button><button class="row-action-text" data-delete-dataset="${escapeHtml(item._id)}">Sil</button></div></div>`).join("") || `<div class="locked-note"><span>i</span> Henüz veri seti aktarılmadı.</div>`;
    }
    if (state.role === "admin" && page === "dataset") await loadRecordSearch();
    if (state.role === "admin" && page === "users") await loadUsers();
    if (state.role === "admin" && page === "audit") await loadAuditLogs();
    if (state.role === "admin" && page === "ek17") {
      state.adminApplications = await loadAllCompleted();
      if (state.page === "ek17") document.querySelector("#dashboard-content").innerHTML = ek17Template();
    }
  } catch (error) {
    showToast(error.message, "!");
  }
}

async function loadAllCompleted() {
  const items = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const response = await window.EvraqaApi.adminApplications(`status=completed&limit=100&page=${page}`);
    items.push(...response.data.items);
    pages = response.data.pagination.pages;
  }
  return items;
}

const statusView = {
  completed: ["Tamamlandı", "#2d7b5e"], approved: ["Onaylandı", "#7fb79e"], reviewing: ["İnceleniyor", "#dda374"],
  uploaded: ["Yüklendi", "#8fa8b8"], error: ["Eksik / hatalı", "#b95a50"], draft: ["Taslak", "#d2ddd8"],
};

function donutBackground(counts, total) {
  let angle = 0;
  const parts = Object.entries(statusView).filter(([status]) => counts[status]).map(([status, [, color]]) => {
    const start = angle;
    angle += (counts[status] / total) * 100;
    return `${color} ${start}% ${angle}%`;
  });
  return `radial-gradient(circle closest-side,#fff 63%,transparent 65% 100%),conic-gradient(${parts.join(",") || "#d2ddd8 0 100%"})`;
}

function reportBars(daily = []) {
  const maximum = Math.max(1, ...daily.map(item => item.total));
  return daily.map((item, index) => `<div class="bar-group" title="${item.total} başvuru · ${item.ready} hazır"><div class="bar ${index === daily.length - 1 ? "active" : ""}" style="height:${Math.max(6, Math.round((item.total / maximum) * 100))}%"></div><span>${new Date(`${item.date}T12:00:00`).toLocaleDateString("tr-TR", { weekday: "short" })}</span></div>`).join("") || `<div class="locked-note"><span>i</span> Son yedi günde başvuru bulunmuyor.</div>`;
}

function applicationFilterParams() {
  const params = new URLSearchParams();
  document.querySelectorAll("[data-application-filter]").forEach(input => { if (input.value) params.set(input.dataset.applicationFilter, input.value.trim()); });
  if (state.page === "completed") params.set("status", "completed");
  return params;
}

async function loadAdminApplicationsFromFilters(page = 1) {
  const params = applicationFilterParams();
  params.set("page", page);
  const response = await window.EvraqaApi.adminApplications(params.toString());
  const { pagination } = response.data;
  state.adminApplications = response.data.items;
  state.applicationPage = pagination.page;
  const table = document.querySelector(".data-table tbody");
  if (table) table.innerHTML = state.adminApplications.map(adminApplicationRow).join("") || `<tr><td colspan="5">Filtrelerle eşleşen kayıt bulunamadı.</td></tr>`;
  const footer = document.querySelector("#applications-pagination");
  if (footer) footer.innerHTML = `<span>${pagination.total} kayıt · sayfa ${pagination.page} / ${pagination.pages}</span><div><button class="dash-secondary" data-applications-page="${pagination.page - 1}" ${pagination.page <= 1 ? "disabled" : ""}>← Önceki</button><button class="dash-secondary" data-applications-page="${pagination.page + 1}" ${pagination.page >= pagination.pages ? "disabled" : ""}>Sonraki →</button></div>`;
}

function adminApplicationRow(application) {
  const student = application.student || {};
  const name = application.manualData?.student?.name || student.name || "İsimsiz öğrenci";
  const no = application.manualData?.student?.studentNo || student.studentNo || "—";
  const initials = name.split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase();
  const classes = { completed: "complete", reviewing: "review", error: "error", uploaded: "uploaded", approved: "complete", draft: "uploaded" };
  const labels = { completed: "Tamamlandı", reviewing: "İnceleniyor", error: "Eksik", uploaded: "Yüklendi", approved: "Onaylandı", draft: "Taslak" };
  return `<tr><td><div class="student-cell"><i>${escapeHtml(initials)}</i><div><b>${escapeHtml(name)}</b><span>${escapeHtml(no)}</span></div></div></td><td>${escapeHtml(application.manualData?.student?.department || student.department || "—")}</td><td>${new Date(application.createdAt).toLocaleDateString("tr-TR")}</td><td><span class="status-badge ${classes[application.status] || "uploaded"}">${labels[application.status] || application.status}</span></td><td><div class="row-actions"><button data-admin-open="${application._id}" title="İncele">⌕</button><button data-edit-application="${application._id}" title="Düzenle">✎</button>${application.document?.originalName ? `<button data-view-document="${application._id}" title="Belgeyi görüntüle">▤</button>` : ""}${application.status === "completed" ? `<button data-download-ek17="${application._id}" title="Ek-17 indir">＋</button>` : `<button data-complete="${application._id}" title="Tamamla">✓</button>`}<button data-delete-application="${application._id}" title="Sil">×</button></div></td></tr>`;
}

function openLogin(role = "student") {
  setLoginRole(role);
  loginModal.hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => document.querySelector("#login-email").focus(), 50);
}

function closeLogin() {
  loginModal.hidden = true;
  document.body.style.overflow = "";
}

function setLoginRole(role) {
  state.role = role;
  document.querySelectorAll("[data-login-role]").forEach(tab => tab.classList.toggle("active", tab.dataset.loginRole === role));
  const isAdmin = role === "admin";
  document.querySelector("#login-kicker").textContent = isAdmin ? "YÖNETİCİ GİRİŞİ" : "ÖĞRENCİ GİRİŞİ";
  document.querySelector("#login-title").textContent = isAdmin ? "Yönetim merkezine giriş." : "Tekrar hoş geldin.";
  document.querySelector("#login-copy").textContent = isAdmin ? "Başvuruları ve belge akışını yönetmek için devam et." : "Evrak durumunu görüntülemek için bilgilerinle giriş yap.";
  document.querySelector("#login-email").value = "";
  document.querySelector("#login-email").placeholder = isAdmin ? "admin@kurum.edu.tr" : "E-posta veya öğrenci numarası";
}

async function enterDashboard() {
  state.page = "overview";
  closeLogin();
  marketingSite.hidden = true;
  appShell.hidden = false;
  document.body.style.overflow = "";
  renderSidebar();
  updateDashboardProfile();
  if (state.role === "student") {
    try {
      const response = await window.EvraqaApi.myApplications();
      state.application = response.data[0] || null;
      const dayNames = { 0: "Pazar", 1: "Pazartesi", 2: "Salı", 3: "Çarşamba", 4: "Perşembe", 5: "Cuma", 6: "Cumartesi" };
      if (state.application?.selectedWeekdays?.length) state.scheduleDays = state.application.selectedWeekdays.map(day => dayNames[day]).filter(Boolean);
    } catch (error) {
      showToast(error.message, "!");
    }
  }
  renderDashboardPage("overview");
}

async function logout() {
  try { await window.EvraqaApi.logout(); } catch {}
  window.EvraqaApi.setSession(null);
  state.session = null;
  state.application = null;
  state.formInspection = null;
  state.ek17 = { selected: [], absentDays: {}, preparer: null };
  appShell.hidden = true;
  marketingSite.hidden = false;
  document.body.style.overflow = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
  showToast("Güvenli çıkış yapıldı.");
}

function openUpload() {
  if (!state.application) {
    showToast("Önce Ek-16 bilgi formunu kaydetmelisin.", "!");
    renderDashboardPage("manual");
    return;
  }
  state.selectedFile = null;
  resetUploadModal();
  document.querySelector("#upload-stage").value = "final";
  uploadModal.hidden = false;
  document.body.style.overflow = "hidden";
}

function resetUploadModal() {
  uploadModal.querySelector(".upload-action-modal").innerHTML = uploadModalOriginal;
}

function closeUpload() {
  uploadModal.hidden = true;
  document.body.style.overflow = "";
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function handleFile(file) {
  if (!file) return;
  const extension = file.name.split(".").pop().toLowerCase();
  const accepted = ["pdf", "doc", "docx", "jpg", "jpeg", "png"];
  if (!accepted.includes(extension)) {
    showToast("Bu dosya türü desteklenmiyor. PDF, Word, JPEG veya PNG seç.", "!");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showToast("Dosya 10 MB sınırını aşıyor.", "!");
    return;
  }
  state.selectedFile = file;
  const selected = document.querySelector("#upload-selected");
  selected.hidden = false;
  selected.innerHTML = `<strong>${escapeHtml(file.name)}</strong><span>${formatFileSize(file.size)} · Yüklemeye hazır</span>`;
  document.querySelector("#upload-confirm").disabled = false;
}

async function analyzeSelectedFile() {
  if (!state.selectedFile) return;
  const stage = document.querySelector("#upload-stage")?.value || "final";
  const modal = uploadModal.querySelector(".upload-action-modal");
  modal.innerHTML = `<div class="analysis-progress"><div class="progress-spinner"></div><span class="modal-kicker">BELGE ANALİZİ</span><h2>Kontroller çalıştırılıyor...</h2><p>${escapeHtml(state.selectedFile.name)} okunuyor; alanlar ve kurallar karşılaştırılıyor.</p><div class="progress-bar-wide"><span></span></div><p style="margin-top:12px">${stage === "final" ? "OCR · kimlik · tarih · imza / kaşe kontrolleri" : "Dosya biçimi · alan okuma · manuel bilgi karşılaştırması"}</p></div>`;
  try {
    const response = await window.EvraqaApi.uploadDocument(state.application._id, state.selectedFile, stage);
    state.application = response.data;
    closeUpload();
    resetUploadModal();
    renderDashboardPage("report");
    if (stage !== "final") showToast("Dosya kontrolleri başarıyla tamamlandı.");
    else showToast(state.application.readiness ? "Analiz tamamlandı: belge teslime hazır." : "Analiz tamamlandı: düzeltilmesi gereken alanlar var.", state.application.readiness ? "✓" : "!");
  } catch (error) {
    resetUploadModal();
    showToast(error.message, "!");
  }
}

function openRegister() {
  closeLogin();
  registerModal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeRegister() {
  registerModal.hidden = true;
  document.body.style.overflow = "";
}

function formDataToNested(formData) {
  const output = {};
  for (const [path, rawValue] of formData.entries()) {
    const keys = path.split(".");
    const finalKey = keys.pop();
    const parent = keys.reduce((current, key) => (current[key] ||= {}), output);
    let value = rawValue;
    if (["true", "false"].includes(value)) value = value === "true";
    else if (path.endsWith("Days") || path.endsWith("Count") || path.endsWith("Status")) value = Number(value);
    else if (value === "on") value = true;
    parent[finalKey] = value;
  }
  output.employer ||= {};
  output.approvals ||= {};
  output.employer.signaturePresent = Boolean(output.employer.signaturePresent);
  output.employer.stampPresent = Boolean(output.employer.stampPresent);
  output.approvals.studentSigned = Boolean(output.approvals.studentSigned);
  output.approvals.advisorSigned = Boolean(output.approvals.advisorSigned);
  return output;
}

async function saveSchedule() {
  if (!state.application) return showToast("Önce Ek-16 bilgi formunu kaydet.", "!");
  const dayNumbers = { Pazar: 0, Pazartesi: 1, Salı: 2, Çarşamba: 3, Perşembe: 4, Cuma: 5, Cumartesi: 6 };
  try {
    const response = await window.EvraqaApi.updateSchedule(state.application._id, {
      internshipStart: document.querySelector("#start-date").value,
      internshipEnd: document.querySelector("#end-date").value,
      selectedWeekdays: state.scheduleDays.map(day => dayNumbers[day]),
    });
    state.application = response.data;
    showToast(`Staj takvimi kaydedildi: ${response.data.calculatedInternshipDays || 0} gün.`);
    renderDashboardPage("schedule");
  } catch (error) { showToast(error.message, "!"); }
}

function isGoogleFormUrl(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return false;
    return (url.hostname === "forms.gle" && url.pathname.length > 1) || (url.hostname === "docs.google.com" && url.pathname.startsWith("/forms/"));
  } catch { return false; }
}

async function inspectFormUrl(button) {
  if (!state.application) return showAlert("Önce bilgi formunu kaydet", "Google Form bağlantısı başvuruya eklenir. Ek-16 bilgi formunu kaydettikten sonra tekrar dene.");
  const url = document.querySelector("#form-url").value;
  if (!isGoogleFormUrl(url)) return showAlert("Geçersiz Google Form bağlantısı", "Bağlantı https://docs.google.com/forms/… veya https://forms.gle/… biçiminde olmalıdır.");
  button.disabled = true;
  button.textContent = "Sorular okunuyor…";
  try {
    const response = await window.EvraqaApi.inspectGoogleForm(state.application._id, url);
    state.formInspection = response.data;
  } catch (error) {
    state.formInspection = null;
    showAlert("Google Form açılamadı", error.message);
  }
  if (state.page === "form") {
    document.querySelector("#form-mapping").innerHTML = formMappingTemplate();
    button.disabled = false;
    button.textContent = "Soruları getir";
  }
}

async function saveFormMapping(button) {
  const mapping = [...document.querySelectorAll("[data-mapping-entry]")].filter(select => select.value)
    .map(select => ({ entryId: select.dataset.mappingEntry, path: select.value, title: select.dataset.mappingTitle }));
  button.disabled = true;
  try {
    const response = await window.EvraqaApi.saveGoogleForm(state.application._id, { url: state.formInspection.url, mapping });
    state.application.googleForm = response.data;
    state.formInspection = null;
    showToast("Google Form eşleştirmesi kaydedildi.");
    renderDashboardPage("form");
    if (response.warnings?.length) showAlert("Bazı sorular boş kalacak", `${response.warnings.join(" ")} Eşleştirme kaydedildi; form sahibinden bu seçeneği eklemesini isteyebilirsin.`);
  } catch (error) {
    button.disabled = false;
    showAlert("Eşleştirme kaydedilemedi", error.message);
  }
}

async function uploadDatasetFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length || state.datasetUploading) return;
  if (files.length > 20) { showToast("Tek seferde en fazla 20 dosya yüklenebilir.", "!"); return; }
  const unsupported = files.find(file => !/\.(xlsx|csv|pdf|docx?|jpe?g|png)$/i.test(file.name));
  if (unsupported) { showToast(`${unsupported.name}: yalnızca .xlsx, .csv, .pdf, .doc/.docx, .jpg veya .png yüklenebilir.`, "!"); return; }
  state.datasetUploading = true;
  state.datasetImport = null;
  renderDashboardPage("dataset");
  try {
    const response = await window.EvraqaApi.uploadDataset(files);
    state.datasetImport = response.data;
    const problems = response.data.files.filter(file => file.status !== "imported").length;
    showToast(`${response.data.rowCount} öğrenci kaydı içe aktarıldı${problems ? `, ${problems} dosyada uyarı var` : ""}.`, problems ? "!" : "✓");
  } catch (error) {
    if (Array.isArray(error.details)) state.datasetImport = { rowCount: 0, files: error.details };
    showToast(error.message, "!");
  } finally {
    state.datasetUploading = false;
    if (state.page === "dataset") renderDashboardPage("dataset");
  }
}

async function completeAdminApplication(id) {
  try {
    await window.EvraqaApi.completeApplication(id);
    showToast("Başvuru tamamlandı, Google Form dolduruldu ve kayıt öğrenciye kilitlendi.");
    renderDashboardPage("applications");
  } catch (error) { showAlert("Başvuru tamamlanamadı", error.message); }
}

async function openAdminApplication(id) {
  try {
    const response = await window.EvraqaApi.getApplication(id);
    state.application = response.data;
    renderDashboardPage("report");
  } catch (error) { showToast(error.message, "!"); }
}

async function deleteAdminApplication(id) {
  if (!window.confirm("Bu başvuru ve sisteme yüklenen belge kalıcı olarak silinecek. Devam edilsin mi?")) return;
  try {
    await window.EvraqaApi.deleteApplication(id);
    showToast("Başvuru silindi.");
    renderDashboardPage(state.page === "completed" ? "completed" : "applications");
  } catch (error) { showToast(error.message, "!"); }
}

async function approveAdminApplication(id) {
  const note = await askInput({
    title: "Belgeyi inceleyip onayla",
    message: "OCR’ın okuyamadığı el yazısı veya imza/kaşe alanlarını belgeden kontrol ettiysen onaylayabilirsin. Notun başvuru kaydında ve denetim günlüğünde saklanır.",
    label: "İnceleme notu (20–500 karakter)", placeholder: "Örn. El yazısı alanlar belgeden kontrol edildi, kaşe mevcut.", confirmText: "Onayla", minLength: 20, maxLength: 500,
  });
  if (!note) return;
  try {
    const response = await window.EvraqaApi.approveApplication(id, note);
    state.application = response.data;
    showToast("Belge yönetici incelemesiyle onaylandı.");
    renderDashboardPage("report");
  } catch (error) { showAlert("Onay kaydedilemedi", error.message); }
}

async function downloadApplicationReport(id) {
  try {
    saveBlob(await window.EvraqaApi.applicationReport(id), `Kontrol-Raporu-${id}.docx`);
    showToast("Kontrol raporu indirildi.");
  } catch (error) { showToast(error.message, "!"); }
}

async function downloadEk17(id) {
  try {
    saveBlob(await window.EvraqaApi.request(`/admin/applications/${id}/ek17`), `EK-17-${id}.xlsx`);
    showToast("Ek-17 Excel listesi oluşturuldu.");
  } catch (error) { showAlert("Ek-17 oluşturulamadı", error.message); }
}

async function generateEk17List() {
  const applicationIds = [...document.querySelectorAll("[data-ek17-select]:checked")].map(input => input.dataset.ek17Select);
  const absentDays = Object.fromEntries([...document.querySelectorAll("[data-ek17-absent]")].filter(input => applicationIds.includes(input.dataset.ek17Absent)).map(input => [input.dataset.ek17Absent, input.value]));
  const preparer = Object.fromEntries([...document.querySelectorAll("[data-ek17-preparer]")].map(input => [input.dataset.ek17Preparer, input.value]));
  try {
    const blob = await window.EvraqaApi.generateEk17({ applicationIds, absentDays, preparer });
    saveBlob(blob, `EK-17 ${state.ek17.group.replace(/[·/\\]/g, "-")}.xlsx`);
    showToast(`Ek-17 listesi ${applicationIds.length} öğrenciyle oluşturuldu.`);
  } catch (error) { showAlert("Ek-17 oluşturulamadı", error.message); }
}

let documentPreviewUrl = null;

function closeDocumentPreview() {
  document.querySelector("#doc-preview")?.remove();
  if (documentPreviewUrl) {
    const url = documentPreviewUrl;
    documentPreviewUrl = null;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName || "belge";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openDocumentPreview({ title, subtitle = "", fileName, load }) {
  closeDocumentPreview();
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.id = "doc-preview";
  modal.innerHTML = `<div class="doc-preview" role="dialog" aria-modal="true" aria-label="Belge önizleme"><div class="doc-preview-head"><div><b>${escapeHtml(title)}</b><span>${escapeHtml(subtitle)}</span></div><div class="doc-preview-actions"><button class="dash-secondary" data-doc-download disabled>↓ İndir</button><button class="dash-secondary" data-doc-newtab disabled>Yeni sekmede aç</button><button class="modal-close" data-doc-close aria-label="Önizlemeyi kapat">×</button></div></div><div class="doc-preview-body"><div class="doc-preview-status">Belge yükleniyor…</div></div></div>`;
  document.body.appendChild(modal);
  try {
    const blob = await load();
    if (!modal.isConnected) return;
    documentPreviewUrl = URL.createObjectURL(blob);
    const body = modal.querySelector(".doc-preview-body");
    if (blob.type === "application/pdf") body.innerHTML = `<iframe title="${escapeHtml(title)}" src="${documentPreviewUrl}"></iframe>`;
    else if (blob.type.startsWith("image/")) body.innerHTML = `<img alt="${escapeHtml(title)}" src="${documentPreviewUrl}">`;
    else body.innerHTML = `<div class="doc-preview-status">Bu dosya türü (${escapeHtml(blob.type || "bilinmiyor")}) tarayıcıda önizlenemiyor. İndirerek açabilirsin.</div>`;
    modal.querySelector("[data-doc-download]").disabled = false;
    modal.querySelector("[data-doc-newtab]").disabled = !(blob.type === "application/pdf" || blob.type.startsWith("image/"));
    modal.querySelector("[data-doc-download]").onclick = () => saveBlob(blob, fileName || title);
    modal.querySelector("[data-doc-newtab]").onclick = () => window.open(documentPreviewUrl, "_blank", "noopener");
  } catch (error) {
    if (modal.isConnected) modal.querySelector(".doc-preview-body").innerHTML = `<div class="doc-preview-status">! ${escapeHtml(error.message)}</div>`;
  }
}

function findApplicationForDocument(id) {
  return [state.application, ...state.adminApplications].find(item => item && String(item._id) === String(id));
}

function viewApplicationDocument(id) {
  const application = findApplicationForDocument(id);
  const file = application?.document || {};
  const sources = [application?.manualData?.student, application?.student, application?.extractedData?.student].filter(item => item && typeof item === "object");
  const pick = key => sources.map(item => item[key]).find(Boolean);
  openDocumentPreview({
    title: file.originalName || "Ek-16 belgesi",
    subtitle: [pick("name"), pick("studentNo")].filter(Boolean).join(" · "),
    fileName: file.originalName,
    load: () => window.EvraqaApi.applicationDocument(id, true),
  });
}

async function downloadApplicationDocument(id) {
  try {
    const blob = await window.EvraqaApi.applicationDocument(id, false);
    saveBlob(blob, findApplicationForDocument(id)?.document?.originalName);
  } catch (error) { showToast(error.message, "!"); }
}

async function showDatasetRecords(batch) {
  state.datasetRecords = { batch, loading: true };
  renderDashboardPage("dataset");
  try {
    const response = await window.EvraqaApi.datasetRecords(batch);
    state.datasetRecords = { batch, items: response.data };
  } catch (error) {
    state.datasetRecords = null;
    showToast(error.message, "!");
  }
  if (state.page === "dataset") {
    renderDashboardPage("dataset");
    document.querySelector("#dataset-records")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function viewDatasetFile(id) {
  const record = state.datasetRecords?.items?.find(item => String(item._id) === String(id));
  openDocumentPreview({
    title: record?.sourceFile?.originalName || "Veri seti belgesi",
    subtitle: [record?.name, record?.studentNo].filter(Boolean).join(" · "),
    fileName: record?.sourceFile?.originalName,
    load: () => window.EvraqaApi.datasetRecordFile(id, true),
  });
}

function showToast(message, icon = "✓") {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<i>${icon}</i><span>${escapeHtml(message)}</span>`;
  document.querySelector("#toast-region").appendChild(toast);
  setTimeout(() => toast.classList.add("hide"), 2800);
  setTimeout(() => toast.remove(), 3150);
}

function openDialog({ title, message, confirmText = "Tamam", cancelText = "", label = "", placeholder = "", value = "", minLength = 0, maxLength = Infinity, kicker = "UYARI" }) {
  document.querySelector("#app-dialog")?.remove();
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.id = "app-dialog";
  backdrop.innerHTML = `<form class="action-modal app-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-text"><div class="modal-icon">!</div><span class="modal-kicker">${escapeHtml(kicker)}</span><h2 id="app-dialog-title">${escapeHtml(title)}</h2><p id="app-dialog-text">${escapeHtml(message)}</p>${label ? `<label>${escapeHtml(label)}<input class="form-control" name="value" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" minlength="${minLength}" required></label>` : ""}<div class="app-dialog-actions">${cancelText ? `<button type="button" class="dash-secondary" data-dialog-cancel>${escapeHtml(cancelText)}</button>` : ""}<button type="submit" class="dash-primary">${escapeHtml(confirmText)}</button></div></form>`;
  const previousFocus = document.activeElement;
  document.body.appendChild(backdrop);
  return new Promise(resolve => {
    const close = result => { backdrop.remove(); previousFocus?.focus?.(); resolve(result); };
    const field = backdrop.querySelector("input");
    field?.addEventListener("input", () => field.setCustomValidity(""));
    backdrop.querySelector("form").addEventListener("submit", event => {
      event.preventDefault();
      event.stopPropagation();
      const result = field ? field.value.trim() : true;
      if (field && (Array.from(result).length < minLength || Array.from(result).length > maxLength)) {
        field.setCustomValidity(Number.isFinite(maxLength)
          ? "Lütfen " + minLength + "–" + maxLength + " karakter girin."
          : "En az " + minLength + " karakter girin.");
        field.reportValidity();
        return;
      }
      close(result);
    });
    backdrop.querySelector("[data-dialog-cancel]")?.addEventListener("click", () => close(null));
    backdrop.addEventListener("keydown", event => { if (event.key === "Escape") close(null); });
    (backdrop.querySelector("input") || backdrop.querySelector("button[type='submit']")).focus();
  });
}

const showAlert = (title, message) => openDialog({ title, message });
const askInput = options => openDialog({ cancelText: "Vazgeç", kicker: "BİLGİ GEREKLİ", ...options });

async function askEngineerDepartment() {
  const count = Number(document.querySelector("[name='company.engineerCount']")?.value);
  const input = document.querySelector("[name='company.engineerDepartment']");
  if (!input || !(count >= 1 && count < 5) || input.value.trim() || document.querySelector("#app-dialog")) return;
  const department = await askInput({
    title: "Mühendis hangi bölümden mezun?",
    message: `Firmada ${count} mühendis çalışıyor. Mühendis sayısı 5’in altındaysa mezun olunan bölüm belirtilmelidir.`,
    label: "Mezun olunan bölüm", placeholder: "Örn. Bilgisayar Mühendisliği", confirmText: "Kaydet",
  });
  if (department) input.value = department;
}

async function exportApplicationsCsv() {
  try {
    const blob = await window.EvraqaApi.exportApplications(["applications", "completed"].includes(state.page) ? applicationFilterParams().toString() : "");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "basvurular.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    showToast("Başvuru listesi CSV olarak indirildi.");
  } catch (error) { showToast(error.message, "!"); }
}

async function deleteDatasetBatch(batch) {
  if (!window.confirm("Bu veri seti aktarımındaki tüm kayıtlar silinsin mi?")) return;
  try {
    const response = await window.EvraqaApi.deleteDatasetBatch(batch);
    showToast(`${response.data.deletedCount} veri seti kaydı silindi.`);
    renderDashboardPage("dataset");
  } catch (error) { showToast(error.message, "!"); }
}

function syncEngineerDepartmentVisibility() {
  const count = Number(document.querySelector("[name='company.engineerCount']")?.value);
  const field = document.querySelector("[data-engineer-department]");
  const input = field?.querySelector("input");
  if (!field || !input) return;
  const required = Number.isFinite(count) && count > 0 && count < 5;
  field.hidden = Number.isFinite(count) && count >= 5;
  input.required = required;
}

document.addEventListener("click", event => {
  const openLoginButton = event.target.closest("[data-action='open-login']");
  if (openLoginButton) openLogin(openLoginButton.dataset.role || "student");
  if (event.target.closest("[data-action='close-login']")) closeLogin();
  if (event.target.closest("[data-action='close-upload']")) closeUpload();
  if (event.target.closest("[data-action='close-register']")) closeRegister();
  if (event.target.closest("#open-register")) openRegister();

  const navButton = event.target.closest("[data-nav]");
  if (navButton && !appShell.hidden) renderDashboardPage(navButton.dataset.nav);
  if (event.target.closest("[data-dashboard-home]")) renderDashboardPage("overview");
  if (event.target.closest("[data-open-upload]")) openUpload();

  const toastTarget = event.target.closest("[data-toast]");
  if (toastTarget) showToast(toastTarget.dataset.toast);

  const dayButton = event.target.closest("[data-day]");
  if (dayButton) {
    const day = dayButton.dataset.day;
    state.scheduleDays = state.scheduleDays.includes(day) ? state.scheduleDays.filter(item => item !== day) : [...state.scheduleDays, day];
    dayButton.classList.toggle("selected");
  }

  if (event.target.closest("[data-save-schedule]")) saveSchedule();
  const inspectButton = event.target.closest("[data-inspect-form]");
  if (inspectButton) inspectFormUrl(inspectButton);
  const mappingButton = event.target.closest("[data-save-mapping]");
  if (mappingButton) saveFormMapping(mappingButton);
  const pageButton = event.target.closest("[data-applications-page]");
  if (pageButton) loadAdminApplicationsFromFilters(Number(pageButton.dataset.applicationsPage)).catch(error => showToast(error.message, "!"));
  const approveButton = event.target.closest("[data-approve-application]");
  if (approveButton) approveAdminApplication(approveButton.dataset.approveApplication);
  const reportButton = event.target.closest("[data-download-report]");
  if (reportButton) downloadApplicationReport(reportButton.dataset.downloadReport);
  if (event.target.closest("[data-generate-ek17]")) generateEk17List();
  if (event.target.closest("[data-export-applications]")) exportApplicationsCsv();
  if (event.target.closest("[data-dataset-upload]")) document.querySelector("#dataset-input")?.click();
  const completeButton = event.target.closest("[data-complete]");
  if (completeButton) completeAdminApplication(completeButton.dataset.complete);
  const ek17Button = event.target.closest("[data-download-ek17]");
  if (ek17Button) downloadEk17(ek17Button.dataset.downloadEk17);
  const adminOpenButton = event.target.closest("[data-admin-open]");
  if (adminOpenButton) openAdminApplication(adminOpenButton.dataset.adminOpen);
  const deleteButton = event.target.closest("[data-delete-application]");
  if (deleteButton) deleteAdminApplication(deleteButton.dataset.deleteApplication);
  const deleteDatasetButton = event.target.closest("[data-delete-dataset]");
  if (deleteDatasetButton) deleteDatasetBatch(deleteDatasetButton.dataset.deleteDataset);
  const viewDocumentButton = event.target.closest("[data-view-document]");
  if (viewDocumentButton) viewApplicationDocument(viewDocumentButton.dataset.viewDocument);
  const downloadDocumentButton = event.target.closest("[data-download-document]");
  if (downloadDocumentButton) downloadApplicationDocument(downloadDocumentButton.dataset.downloadDocument);
  const datasetRecordsButton = event.target.closest("[data-dataset-records]");
  if (datasetRecordsButton) showDatasetRecords(datasetRecordsButton.dataset.datasetRecords);
  const datasetFileButton = event.target.closest("[data-view-dataset-file]");
  if (datasetFileButton) viewDatasetFile(datasetFileButton.dataset.viewDatasetFile);
  if (event.target.closest("[data-close-dataset-records]")) { state.datasetRecords = null; renderDashboardPage("dataset"); }
  if (event.target.closest("[data-doc-close]") || event.target.id === "doc-preview") closeDocumentPreview();
});

document.addEventListener("change", event => {
  if (event.target.matches("#file-input")) handleFile(event.target.files[0]);
  if (event.target.matches("#dataset-input") && event.target.files.length) uploadDatasetFiles(event.target.files);
  if (event.target.matches("[data-application-filter]")) loadAdminApplicationsFromFilters().catch(error => showToast(error.message, "!"));
  if (event.target.matches("[name='company.engineerCount']")) askEngineerDepartment();
  if (event.target.matches("[data-mapping-entry]")) event.target.closest(".mapping-row").classList.toggle("missing", !event.target.value && event.target.closest(".mapping-row").querySelector("em") !== null);
  updateEk17State(event.target);
});

function updateEk17State(target) {
  const { ek17 } = state;
  if (target.matches("[data-ek17-absent]")) { ek17.absentDays[target.dataset.ek17Absent] = target.value; return; }
  if (target.matches("[data-ek17-preparer]")) {
    ek17.preparer = Object.fromEntries([...document.querySelectorAll("[data-ek17-preparer]")].map(input => [input.dataset.ek17Preparer, input.value]));
    return;
  }
  if (target.matches("[data-ek17-select]")) {
    ek17.selected = target.checked ? [...ek17.selected, target.dataset.ek17Select] : ek17.selected.filter(id => id !== target.dataset.ek17Select);
  } else if (target.matches("[data-ek17-all]")) {
    ek17.selected = target.checked ? [...document.querySelectorAll("[data-ek17-select]")].map(input => input.dataset.ek17Select) : [];
  } else if (target.matches("#ek17-group")) {
    ek17.group = target.value;
    ek17.selected = state.adminApplications.filter(item => ek17Group(item) === ek17.group).map(item => item._id);
  } else return;
  document.querySelector("#dashboard-content").innerHTML = ek17Template();
}

let applicationSearchTimer;
document.addEventListener("input", event => {
  if (event.target.matches("[data-application-filter='search']")) {
    clearTimeout(applicationSearchTimer);
    applicationSearchTimer = setTimeout(() => loadAdminApplicationsFromFilters().catch(error => showToast(error.message, "!")), 300);
  }
  if (event.target.matches("[name='company.engineerCount']")) syncEngineerDepartmentVisibility();
});

document.addEventListener("submit", async event => {
  if (event.target.matches("#profile-phone-form")) {
    event.preventDefault();
    const button = event.target.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      const payload = Object.fromEntries(new FormData(event.target));
      const response = await window.EvraqaApi.updatePhone(payload);
      state.session.user = response.data;
      window.EvraqaApi.setSession(state.session);
      syncSessionProfile(response.data);
      showToast("Telefon numarası güncellendi.");
      renderDashboardPage("profile");
    } catch (error) { showToast(error.message, "!"); }
    finally { button.disabled = false; }
    return;
  }
  if (!event.target.matches("#manual-form")) return;
  event.preventDefault();
  const manualData = formDataToNested(new FormData(event.target));
  try {
    const response = state.application
      ? await window.EvraqaApi.updateManual(state.application._id, manualData)
      : await window.EvraqaApi.createApplication({ manualData, stage: "midterm" });
    state.application = response.data;
    if (state.role === "admin") {
      showToast("Başvuru güncellendi ve yeniden doğrulandı.");
      renderDashboardPage("report");
      return;
    }
    showToast("Ek-16 bilgileri başarıyla kaydedildi.");
    renderDashboardPage("upload");
  } catch (error) { showToast(error.message, "!"); }
});

document.addEventListener("dragover", event => {
  const datasetDrop = event.target.closest(".dataset-drop");
  if (datasetDrop) { event.preventDefault(); datasetDrop.classList.add("dragging"); return; }
  const dropZone = event.target.closest("#drop-zone");
  if (!dropZone) return;
  event.preventDefault();
  dropZone.classList.add("dragging");
});

document.addEventListener("dragleave", event => {
  event.target.closest("#drop-zone")?.classList.remove("dragging");
  event.target.closest(".dataset-drop")?.classList.remove("dragging");
});

document.addEventListener("drop", event => {
  const datasetDrop = event.target.closest(".dataset-drop");
  if (datasetDrop) {
    event.preventDefault();
    datasetDrop.classList.remove("dragging");
    uploadDatasetFiles(event.dataTransfer.files);
    return;
  }
  const dropZone = event.target.closest("#drop-zone");
  if (!dropZone) return;
  event.preventDefault();
  dropZone.classList.remove("dragging");
  handleFile(event.dataTransfer.files[0]);
});

document.addEventListener("click", event => {
  if (event.target.closest("#upload-confirm")) analyzeSelectedFile();
});

document.querySelector("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.target.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const response = await window.EvraqaApi.login(document.querySelector("#login-email").value, document.querySelector("#login-password").value);
    state.session = response.data;
    window.EvraqaApi.setSession(response.data);
    syncSessionProfile(response.data.user);
    await enterDashboard();
  } catch (error) { showToast(error.message, "!"); }
  finally { button.disabled = false; }
});

document.querySelector("#register-form").addEventListener("submit", async event => {
  event.preventDefault();
  const password = document.querySelector("#register-password").value;
  const confirmation = document.querySelector("#register-password-confirm").value;
  if (password !== confirmation) {
    document.querySelector("#password-match-label").textContent = "Şifreler eşleşmiyor.";
    document.querySelector("#password-match-label").className = "password-match-error";
    document.querySelector("#register-password-confirm").focus();
    return;
  }
  const button = event.target.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const payload = Object.fromEntries(new FormData(event.target));
    const response = await window.EvraqaApi.register(payload);
    state.session = response.data;
    window.EvraqaApi.setSession(response.data);
    syncSessionProfile(response.data.user);
    closeRegister();
    await enterDashboard();
    showToast("Hesabın oluşturuldu. Ek-16 bilgilerini girebilirsin.");
    renderDashboardPage("manual");
  } catch (error) { showToast(error.message, "!"); }
  finally { button.disabled = false; }
});

document.querySelectorAll("[data-login-role]").forEach(tab => tab.addEventListener("click", () => setLoginRole(tab.dataset.loginRole)));
document.querySelector("#toggle-password").addEventListener("click", () => {
  const input = document.querySelector("#login-password");
  input.type = input.type === "password" ? "text" : "password";
});
document.querySelectorAll("[data-password-toggle]").forEach(button => button.addEventListener("click", () => {
  const input = document.querySelector(`#${button.dataset.passwordToggle}`);
  input.type = input.type === "password" ? "text" : "password";
  button.textContent = input.type === "password" ? "Göster" : "Gizle";
  button.setAttribute("aria-label", input.type === "password" ? "Şifreyi göster" : "Şifreyi gizle");
}));

function passwordStrength(value) {
  let level = 0;
  if (value.length >= 8) level += 1;
  if (/[a-zçğıöşü]/.test(value) && /[A-ZÇĞİÖŞÜ]/.test(value)) level += 1;
  if (/\d/.test(value)) level += 1;
  if (value.length >= 12 && /[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]/.test(value)) level += 1;
  return level;
}

document.querySelector("#register-password").addEventListener("input", event => {
  const level = passwordStrength(event.target.value);
  const container = document.querySelector(".password-strength");
  const labels = ["Şifre gereksinimleri henüz karşılanmıyor.", "Zayıf şifre", "Orta düzey şifre", "Güçlü şifre", "Çok güçlü şifre"];
  container.dataset.level = String(level);
  document.querySelector("#password-strength-label").textContent = labels[level];
});

document.querySelector("#register-password-confirm").addEventListener("input", event => {
  const label = document.querySelector("#password-match-label");
  const matches = event.target.value && event.target.value === document.querySelector("#register-password").value;
  label.textContent = matches ? "Şifreler eşleşiyor." : "Şifreler aynı olmalıdır.";
  label.className = matches ? "password-match-success" : event.target.value ? "password-match-error" : "";
});
function closeAccountMenus(except = null) {
  document.querySelectorAll(".account-menu").forEach(menu => {
    if (menu === except) return;
    menu.hidden = true;
    menu.parentElement.querySelector("[data-account-menu]")?.setAttribute("aria-expanded", "false");
  });
}

document.addEventListener("click", event => {
  const toggle = event.target.closest("[data-account-menu]");
  if (toggle) {
    const menu = toggle.parentElement.querySelector(".account-menu");
    closeAccountMenus(menu);
    menu.hidden = !menu.hidden;
    toggle.setAttribute("aria-expanded", String(!menu.hidden));
    if (!menu.hidden) menu.querySelector("button")?.focus();
    return;
  }
  if (event.target.closest("[data-logout]")) { closeAccountMenus(); logout(); return; }
  if (!event.target.closest(".account-menu")) closeAccountMenus();
  else if (event.target.closest("[data-nav]")) closeAccountMenus();
});
document.addEventListener("keydown", event => { if (event.key === "Escape") closeAccountMenus(); });
document.querySelector("#dashboard-menu").addEventListener("click", () => document.querySelector("#app-sidebar").classList.add("open"));
document.querySelector("#sidebar-close").addEventListener("click", () => document.querySelector("#app-sidebar").classList.remove("open"));

document.querySelector("#menu-button").addEventListener("click", event => {
  const header = document.querySelector(".site-header");
  const expanded = header.classList.toggle("mobile-open");
  event.currentTarget.setAttribute("aria-expanded", expanded);
});

document.querySelectorAll(".main-nav a").forEach(link => link.addEventListener("click", () => {
  document.querySelector(".site-header").classList.remove("mobile-open");
  document.querySelector("#menu-button").setAttribute("aria-expanded", "false");
}));

[loginModal, uploadModal, registerModal].forEach(modal => modal.addEventListener("click", event => {
  if (event.target === modal) {
    if (modal === loginModal) closeLogin();
    if (modal === uploadModal) closeUpload();
    if (modal === registerModal) closeRegister();
  }
}));

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    if (!loginModal.hidden) closeLogin();
    if (!uploadModal.hidden) closeUpload();
    if (!registerModal.hidden) closeRegister();
    closeDocumentPreview();
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !appShell.hidden) {
    event.preventDefault();
    document.querySelector(".dashboard-search input")?.focus();
  }
});

const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("visible");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });
document.querySelectorAll(".reveal").forEach(element => revealObserver.observe(element));

async function restoreSession() {
  if (!state.session?.token) return;
  try {
    const response = await window.EvraqaApi.me();
    state.session = response.data;
    window.EvraqaApi.setSession(response.data);
    syncSessionProfile(response.data.user);
    await enterDashboard();
  } catch {
    window.EvraqaApi.setSession(null);
    state.session = null;
  }
}

restoreSession();

window.addEventListener("evraqa:unauthorized", event => {
  state.session = null;
  state.application = null;
  state.formInspection = null;
  state.ek17 = { selected: [], absentDays: {}, preparer: null };
  appShell.hidden = true;
  marketingSite.hidden = false;
  openLogin("student");
  showToast(event.detail?.message || "Bu işlem için yeniden giriş yapmanız gerekiyor.", "!");
});


const userRoleLabels = { student: "Öğrenci", admin: "Yönetici" };

const usersTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Öğrenciler ve hesaplar</h2><p>Kayıtlı kullanıcılar, başvuru sayıları ve giriş kilitleri. 5 hatalı denemede kilitlenen hesabı buradan açabilirsin.</p></div></div>
  <article class="panel-card">
    <div class="table-toolbar"><div class="filter-row"><select class="filter-select" data-user-filter="role"><option value="">Tüm roller</option><option value="student">Öğrenci</option><option value="admin">Yönetici</option></select><select class="filter-select" data-user-filter="locked"><option value="">Tüm hesaplar</option><option value="1">Sadece kilitli</option></select></div><input class="table-search" data-user-filter="search" type="search" placeholder="Ad, e-posta veya öğrenci no ara..."></div>
    <div class="data-table-wrap"><table class="data-table"><thead><tr><th>Kullanıcı</th><th>Rol</th><th>Başvuru</th><th>Hatalı deneme</th><th>Durum</th><th></th></tr></thead><tbody id="users-body"><tr><td colspan="6">Yükleniyor…</td></tr></tbody></table></div>
    <div class="pagination" id="users-pagination"></div>
  </article>`;

function filterParams(attribute, page) {
  const params = new URLSearchParams();
  document.querySelectorAll(`[${attribute}]`).forEach(input => { if (input.value) params.set(input.getAttribute(attribute), input.value.trim()); });
  params.set("page", page);
  return params.toString();
}

function pagerTemplate(pagination, attribute) {
  return `<span>${pagination.total} kayıt · sayfa ${pagination.page} / ${pagination.pages}</span><div><button class="dash-secondary" ${attribute}="${pagination.page - 1}" ${pagination.page <= 1 ? "disabled" : ""}>← Önceki</button><button class="dash-secondary" ${attribute}="${pagination.page + 1}" ${pagination.page >= pagination.pages ? "disabled" : ""}>Sonraki →</button></div>`;
}

async function loadUsers(page = 1) {
  const response = await window.EvraqaApi.adminUsers(filterParams("data-user-filter", page));
  const body = document.querySelector("#users-body");
  if (!body) return;
  body.innerHTML = response.data.items.map(user => {
    const contact = [user.email, user.studentNo].filter(Boolean).join(" · ");
    const status = user.isLocked
      ? `<span class="status-badge error">Kilitli · ${new Date(user.lockUntil).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}'e kadar</span>`
      : `<span class="status-badge complete">Aktif</span>`;
    const action = user.isLocked || user.loginAttempts ? `<button class="row-action-text neutral" data-unlock-user="${escapeHtml(user._id)}">${user.isLocked ? "Kilidi aç" : "Denemeleri sıfırla"}</button>` : "";
    return `<tr><td><b>${escapeHtml(user.name)}</b><br><span>${escapeHtml(contact)}</span></td><td>${userRoleLabels[user.role] || user.role}</td><td>${user.applications}${user.completedApplications ? ` (${user.completedApplications} tamamlandı)` : ""}</td><td>${user.loginAttempts || 0} / 5</td><td>${status}</td><td>${action}</td></tr>`;
  }).join("") || `<tr><td colspan="6">Filtrelerle eşleşen kullanıcı yok.</td></tr>`;
  document.querySelector("#users-pagination").innerHTML = pagerTemplate(response.data.pagination, "data-users-page");
}

const auditActionLabels = {
  AUTH_LOGIN: "Giriş", AUTH_LOGIN_FAILED: "Başarısız giriş", AUTH_ACCOUNT_LOCKED: "Hesap kilitlendi", AUTH_LOGOUT: "Çıkış", AUTH_REGISTER: "Kayıt",
  ADMIN_USER_UNLOCKED: "Kilit açıldı", ADMIN_APPLICATION_UPDATED: "Başvuru güncellendi", ADMIN_APPLICATION_DELETED: "Başvuru silindi",
  APPLICATION_COMPLETED: "Başvuru tamamlandı", MANUAL_DATA_UPDATED: "Bilgi formu güncellendi", DATASET_RECORD_CREATED: "Veri seti kaydı eklendi",
  DATASET_RECORD_UPDATED: "Veri seti kaydı düzenlendi", DATASET_RECORD_DELETED: "Veri seti kaydı silindi", DATASET_BATCH_DELETED: "Veri seti aktarımı silindi",
};

const auditTemplate = () => `
  <div class="dashboard-page-head"><div><h2>Giriş ve işlem kayıtları</h2><p>Başarısız giriş denemeleri, hesap kilitlenmeleri ve yönetici işlemleri. Kayıtlar MongoDB'deki denetim günlüğünden gelir.</p></div></div>
  <article class="panel-card">
    <div class="table-toolbar"><div class="filter-row"><select class="filter-select" data-audit-filter="success"><option value="">Tüm sonuçlar</option><option value="0">Sadece başarısız</option><option value="1">Sadece başarılı</option></select><select class="filter-select" data-audit-filter="action" id="audit-action-filter"><option value="">Tüm işlemler</option></select></div></div>
    <div class="data-table-wrap"><table class="data-table"><thead><tr><th>Zaman</th><th>İşlem</th><th>Kullanıcı</th><th>Ayrıntı</th><th>IP</th></tr></thead><tbody id="audit-body"><tr><td colspan="5">Yükleniyor…</td></tr></tbody></table></div>
    <div class="pagination" id="audit-pagination"></div>
  </article>`;

async function loadAuditLogs(page = 1) {
  const response = await window.EvraqaApi.auditLogs(filterParams("data-audit-filter", page));
  const select = document.querySelector("#audit-action-filter");
  if (select && select.options.length <= 1) select.innerHTML += response.data.actions.map(action => `<option value="${escapeHtml(action)}">${escapeHtml(auditActionLabels[action] || action)}</option>`).join("");
  const body = document.querySelector("#audit-body");
  if (!body) return;
  body.innerHTML = response.data.items.map(item => {
    const who = item.actor ? `${item.actor.name} · ${item.actor.email}` : item.metadata?.identifier || "—";
    const detail = item.metadata?.reason || [item.entityType, item.metadata?.studentNo || item.metadata?.fileName || item.metadata?.email].filter(Boolean).join(" · ") || "—";
    return `<tr><td>${new Date(item.createdAt).toLocaleString("tr-TR")}</td><td><span class="status-badge ${item.success ? "complete" : "error"}">${escapeHtml(auditActionLabels[item.action] || item.action)}</span></td><td>${escapeHtml(who)}</td><td>${escapeHtml(detail)}</td><td>${escapeHtml(item.ip || "—")}</td></tr>`;
  }).join("") || `<tr><td colspan="5">Kayıt bulunamadı.</td></tr>`;
  document.querySelector("#audit-pagination").innerHTML = pagerTemplate(response.data.pagination, "data-audit-page");
}


async function loadRecordSearch() {
  const search = document.querySelector("[data-record-search]")?.value.trim() || "";
  const response = await window.EvraqaApi.datasetRecordSearch(new URLSearchParams({ search, limit: 8 }).toString());
  const list = document.querySelector("#record-search-results");
  if (!list) return;
  const total = response.data.pagination.total;
  list.innerHTML = response.data.items.map(record => datasetRecordItem(record, record.sourceFile?.originalName || record.importBatch)).join("")
    + (total > response.data.items.length ? `<div class="locked-note"><span>i</span> ${total} kayıttan ${response.data.items.length} tanesi gösteriliyor. Aramayı daraltabilirsin.</div>` : "")
    || `<div class="locked-note"><span>i</span> ${search ? "Aramayla eşleşen kayıt yok." : "Henüz veri seti kaydı yok."}</div>`;
}

const recordFields = [
  ["name", "Ad soyad", "text", true], ["studentNo", "Öğrenci no", "text", true], ["identityNo", "T.C. / yabancı kimlik no", "text"],
  ["nationality", "Uyruk", "text"], ["birthDate", "Doğum tarihi", "date"], ["department", "Bölüm", "text"],
  ["academicYear", "Öğretim yılı (örn. 2026-2027 Güz)", "text"], ["previousInternshipDays", "Önceki staj günü", "number"],
  ["email", "E-posta", "email"], ["phone", "Telefon (+90 …)", "text"], ["healthStatus", "Sağlık yardım statüsü (1-6)", "number"],
  ["address", "İkametgâh adresi", "text", false, true],
];

function recordInputValue(record, [name, , type]) {
  const value = record?.[name];
  if (value === undefined || value === null) return "";
  if (type === "date") return String(value).slice(0, 10);
  return value;
}

function openRecordDialog(record = null) {
  document.querySelector("#record-dialog")?.remove();
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.id = "record-dialog";
  const fields = recordFields.map(field => {
    const [name, label, type, required, wide] = field;
    return `<label class="${wide ? "wide" : ""}">${escapeHtml(label)}<input class="form-control" name="${name}" type="${type}" ${type === "number" ? `min="${name === "healthStatus" ? 1 : 0}" ${name === "healthStatus" ? 'max="6"' : ""}` : ""} value="${escapeHtml(recordInputValue(record, field))}" ${required ? "required" : ""}></label>`;
  }).join("");
  backdrop.innerHTML = `<form class="action-modal record-dialog" role="dialog" aria-modal="true" aria-labelledby="record-dialog-title"><span class="modal-kicker">VERİ SETİ</span><h2 id="record-dialog-title">${record ? "Öğrenci kaydını düzenle" : "Öğrenci ekle"}</h2><p>${record ? "Kaydı düzelttiğinde bu öğrencinin tamamlanmamış başvuruları yeniden doğrulanır." : "Elle eklenen kayıt “elle-eklenen” aktarımında saklanır ve aynı öğrenci numaralı başvurular yeniden doğrulanır."}</p><div class="manual-fields">${fields}</div><p class="form-error" data-record-error hidden></p><div class="app-dialog-actions"><button type="button" class="dash-secondary" data-record-cancel>Vazgeç</button><button type="submit" class="dash-primary">${record ? "Kaydet" : "Ekle"}</button></div></form>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelector("[data-record-cancel]").addEventListener("click", close);
  backdrop.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
  backdrop.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    event.stopPropagation();
    const data = Object.fromEntries(new FormData(event.target).entries());
    const error = backdrop.querySelector("[data-record-error]");
    const button = event.target.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      const response = record ? await window.EvraqaApi.updateDatasetRecord(record._id, data) : await window.EvraqaApi.createDatasetRecord(data);
      close();
      showToast(`${record ? "Kayıt güncellendi" : "Öğrenci eklendi"}${response.revalidated ? `, ${response.revalidated} başvuru yeniden doğrulandı` : ""}.`);
      await refreshDatasetViews();
    } catch (failure) {
      error.hidden = false;
      error.textContent = failure.message;
      button.disabled = false;
    }
  });
  backdrop.querySelector("input").focus();
}

async function refreshDatasetViews() {
  if (state.page !== "dataset") return;
  await loadRecordSearch();
  if (state.datasetRecords?.batch) {
    const response = await window.EvraqaApi.datasetRecords(state.datasetRecords.batch).catch(() => null);
    state.datasetRecords = response ? { batch: state.datasetRecords.batch, items: response.data } : null;
    const panel = document.querySelector("#dataset-records");
    if (panel) panel.outerHTML = datasetRecordsTemplate() || "";
  }
  const history = await window.EvraqaApi.datasetHistory();
  const target = document.querySelector("#dataset-history");
  if (target) target.innerHTML = history.data.map(item => `<div class="activity-item"><i>✓</i><div><b>${item.rowCount} öğrenci kaydı</b><span>${new Date(item.importedAt).toLocaleString("tr-TR")} · ${escapeHtml(item._id)}</span></div><div class="row-actions"><button class="row-action-text neutral" data-dataset-records="${escapeHtml(item._id)}">Kayıtlar</button><button class="row-action-text" data-delete-dataset="${escapeHtml(item._id)}">Sil</button></div></div>`).join("") || `<div class="locked-note"><span>i</span> Henüz veri seti aktarılmadı.</div>`;
}

async function deleteDatasetRecordById(id) {
  const record = state.recordCache.get(String(id));
  const confirmed = await openDialog({ title: "Kayıt silinsin mi?", message: `${record?.name || "Bu öğrenci"} (${record?.studentNo || "—"}) veri setinden silinecek. Bu öğrencinin başvuruları yeniden doğrulanır.`, confirmText: "Sil", cancelText: "Vazgeç" });
  if (!confirmed) return;
  try {
    await window.EvraqaApi.deleteDatasetRecord(id);
    showToast("Veri seti kaydı silindi.");
    await refreshDatasetViews();
  } catch (error) { showToast(error.message, "!"); }
}

async function editAdminApplication(id) {
  try {
    const response = await window.EvraqaApi.getApplication(id);
    state.application = response.data;
    renderDashboardPage("manual");
  } catch (error) { showToast(error.message, "!"); }
}

async function unlockUserAccount(id) {
  try {
    await window.EvraqaApi.unlockUser(id);
    showToast("Hesabın kilidi açıldı.");
    await loadUsers();
  } catch (error) { showToast(error.message, "!"); }
}

let adminSearchTimer = null;

document.addEventListener("click", event => {
  const target = event.target.closest("[data-edit-application],[data-add-record],[data-edit-record],[data-delete-record],[data-unlock-user],[data-users-page],[data-audit-page]");
  if (!target || state.role !== "admin") return;
  if (target.dataset.editApplication) editAdminApplication(target.dataset.editApplication);
  else if (target.hasAttribute("data-add-record")) openRecordDialog();
  else if (target.dataset.editRecord) openRecordDialog(state.recordCache.get(target.dataset.editRecord));
  else if (target.dataset.deleteRecord) deleteDatasetRecordById(target.dataset.deleteRecord);
  else if (target.dataset.unlockUser) unlockUserAccount(target.dataset.unlockUser);
  else if (target.dataset.usersPage) loadUsers(Number(target.dataset.usersPage)).catch(error => showToast(error.message, "!"));
  else if (target.dataset.auditPage) loadAuditLogs(Number(target.dataset.auditPage)).catch(error => showToast(error.message, "!"));
});

document.addEventListener("change", event => {
  if (event.target.matches("select[data-user-filter]")) loadUsers().catch(error => showToast(error.message, "!"));
  if (event.target.matches("[data-audit-filter]")) loadAuditLogs().catch(error => showToast(error.message, "!"));
});

document.addEventListener("input", event => {
  const isUserSearch = event.target.matches("[data-user-filter='search']");
  const isRecordSearch = event.target.matches("[data-record-search]");
  if (!isUserSearch && !isRecordSearch) return;
  clearTimeout(adminSearchTimer);
  adminSearchTimer = setTimeout(() => (isUserSearch ? loadUsers() : loadRecordSearch()).catch(error => showToast(error.message, "!")), 300);
});
