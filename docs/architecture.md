# Sistem Mimarisi

## Bileşenler

```mermaid
flowchart LR
  UI[Vanilla JS Frontend] -->|JWT REST API| API[Express API]
  API --> AUTH[Kimlik ve Rol Katmanı]
  API --> APP[Başvuru Servisi]
  APP --> READERS[Belge Okuyucu Fabrikası]
  READERS --> DOCX[DOC DOCX Okuyucu]
  READERS --> PDF[PDF Metin Okuyucu]
  READERS --> OCR[Hücre Tabanlı OCR]
  OCR --> VISION[Google Cloud Vision el yazısı]
  OCR --> TESS[Tesseract yedek]
  APP --> RULES[Doğrulama Kural Motoru]
  API --> DB[(MongoDB)]
  API --> FORM[Google Forms]
  API --> EK17[Ek 17 Excel Şablonu]
```

## Kullanım senaryoları (UML)

```mermaid
flowchart LR
  ST([Öğrenci]) --- U1((Kayıt ve giriş))
  ST --- U2((Ek-16 bilgi formu))
  ST --- U3((Evrak yükleme))
  ST --- U4((Kontrol raporu))
  ST --- U5((Staj günü seçimi))
  ST --- U6((Google Form eşleme))
  AD([Admin]) --- U1
  AD --- A1((Test veri seti yükleme))
  AD --- A2((Listeleme ve filtreleme))
  AD --- A3((İnceleme ve manuel onay))
  AD --- A4((Başvuruyu tamamlama))
  AD --- A5((Ek-17 Excel üretimi))
  A4 -.include.-> G((Google Form gönderimi))
```

## Belge analiz akışı

```mermaid
flowchart TD
  A[Evrak yükle] --> B{Uzantı, MIME ve imza uygun mu?}
  B -- Hayır --> X[Reddet ve uyar]
  B -- Evet --> C[Durum: Yüklendi → İnceleniyor]
  C --> D{Dosya türü}
  D -- Metinli PDF --> E1[Metin katmanı + tablo hücreleri]
  D -- Word --> E2[Tablo ve belge XML'i]
  D -- Görsel / taranmış PDF --> E3[Eğiklik ve gölge düzeltme]
  E3 --> E4[Tablo hücrelerini bul]
  E4 --> E5[Her hücreyi OCR ile oku, düşük güvende oylama]
  E1 --> F[Alanlar + imza/kaşe/onay analizi]
  E2 --> F
  E5 --> F
  F --> G[Manuel form ile karşılaştır]
  G --> H[10 doğrulama kuralını çalıştır]
  H --> I{Hata var mı?}
  I -- Evet --> J[Durum: Hatalı / Eksik]
  J --> A
  J --> M[Admin gözle inceler ve notla onaylar]
  I -- Hayır --> K[Durum: Onaylandı]
  M --> K
  K --> L[Admin tamamlar]
  L --> N{Google Form gönderildi mi?}
  N -- Hayır --> K
  N -- Evet --> O[Durum: Tamamlandı, öğrenciye kilitli]
  O --> P[Ek-17 Excel listesi]
```

## Sınıf diyagramı ve NYP prensipleri

```mermaid
classDiagram
  class BaseDocumentReader {
    <<abstract>>
    +read(file)
  }
  BaseDocumentReader <|-- DocxReader
  BaseDocumentReader <|-- PdfReader
  BaseDocumentReader <|-- ImageOcrReader
  BaseDocumentReader <|-- LegacyDocReader
  class DocumentReaderFactory {
    +create(mimeType)$ BaseDocumentReader
  }
  DocumentReaderFactory ..> BaseDocumentReader
  class PdfReader {
    +read(file)
    -readTextLayer(buffer)
  }
  class ValidationRule {
    <<abstract>>
    +code
    +title
    +validate(context)
    #result(status, message)
  }
  class ValidatorEngine {
    -rules
    +run(context)
    +isReady(results)
  }
  ValidationRule <|-- RequiredFieldsRule
  ValidationRule <|-- AddressRule
  ValidationRule <|-- AcademicDateRule
  ValidationRule <|-- EngineerCountRule
  ValidationRule <|-- IdentityRule
  ValidationRule <|-- ContactRule
  ValidationRule <|-- InternshipDaysRule
  ValidationRule <|-- EmployerApprovalRule
  ValidationRule <|-- UserMatchRule
  ValidationRule <|-- DatasetMatchRule
  ValidatorEngine o-- ValidationRule
  class ReferenceMatcher {
    -entries
    +threshold
    +margin
    +key(value)
    +score(inputKey, entryKey)
    +rank(text)
    +match(text)
  }
  class DepartmentMatcher {
    +key(value)
    +score(inputKey, entryKey)
  }
  class AddressMatcher {
    -provinces
    -districts
    +correct(address)
  }
  ReferenceMatcher <|-- DepartmentMatcher
  AddressMatcher o-- ReferenceMatcher
```

- Kapsülleme: `ValidatorEngine` kural listesini özel `#rules` alanında saklar; `PdfReader` metin katmanı okumasını özel `#readTextLayer` metodunda gizler.
- Soyutlama: `BaseDocumentReader` ve `ValidationRule` doğrudan örneklenemez.
- Kalıtım: Dosya okuyucuları ve doğrulama kuralları temel sınıflardan türetilir.
- Çok biçimlilik: Servis her okuyucunun `read`, motor her kuralın `validate` metodunu aynı sözleşmeyle çağırır.

Final analizinde aynı öğrenci verisi dört kaynakta denetlenir: manuel form, belgeden çıkarılan alanlar, giriş yapan kullanıcı profili ve admin test veri seti.

## Veri modeli

```mermaid
erDiagram
  USER ||--o{ APPLICATION : creates
  USER ||--o{ AUDIT_LOG : performs
  USER ||--o{ DATASET_RECORD : imports
  USER {
    ObjectId _id
    string role
    string email
    string passwordHash
    string studentNo
    number loginAttempts
    date lockUntil
    number tokenVersion
  }
  DATASET_RECORD {
    string studentNo
    string name
    string identityNo
    string importBatch
    ObjectId importedBy
  }
  AUDIT_LOG {
    ObjectId actor
    string action
    ObjectId entityId
    boolean success
  }
  APPLICATION {
    ObjectId student
    string status
    string stage
    object manualData
    object extractedData
    array comparisonReport
    array validationReport
    boolean readiness
    binary document
    object googleForm
    object adminReview
    number absentDays
  }
```

## OCR yöntemi

`pageImage.js` sayfanın eğikliğini yatay izdüşümle ölçüp düzeltir, gölgeyi yerel arka plana bölerek temizler, uzun yatay/dikey çizgilerden tablo hücrelerini çıkarır. `formScanner.js` her etiketin yanındaki hücreyi ayrı okur. Güveni düşük hücreler dört farklı büyütmede yeniden okunur ve sonuçlar oylanır. Kimlik, tarih ve telefon gibi alanlarda karakter kümesi sınırlandırılır. Sağlık statüsü işaretli kutunun doluluğundan, imza ve kaşe ise ilgili hücredeki mürekkep ve metinden belirlenir.

`GOOGLE_VISION_API_KEY` tanımlıysa her sayfa bir kez Google Cloud Vision `DOCUMENT_TEXT_DETECTION` ile okunur. Dönen kelimeler koordinatlarına göre aynı tablo hücrelerine dağıtılır; böylece el yazısı da alan alan okunur. Vision'a ulaşılamazsa veya hata dönerse sayfa Tesseract ile okunur ve nedeni `ocrFallbackReason` alanına yazılır.

Sınırlama: Tesseract bir el yazısı modeli değildir; el yazılı belgelerde hata oranı yüksektir. Okunamayan alanlar raporda uyuşmazlık üretir ve admin belgeyi gözle inceleyip gerekçe yazarak onaylayabilir.

## Liste ile düzeltme

OCR ile okunan belgelerde bölüm ve adres alanları sabit listelerle karşılaştırılır: `backend/data/engineering-departments.json` (78 mühendislik bölümü) ve `backend/data/turkey-provinces.json` (81 il, 973 ilçe). Benzerlik, Türkçe karakterler sadeleştirildikten sonra Levenshtein uzaklığıyla hesaplanır. Rakam içeren kelimelerde OCR karışıklıkları harfe çevrilir (örn. `12mit` → `izmit`).

- Bölüm: ortak "Mühendisliği" eki yerine bölümü ayıran kısma ağırlık verilir. En iyi aday en az %55 benzer olmalı ve ikinci adaydan en az 6 puan önde olmalıdır. Yazıda "mühendis" geçmiyorsa bölüm adının en az %75 benzer olması gerekir; böylece Psikoloji veya Bilgisayar Programcılığı gibi bölümler eşleşmez.
- İl: adresteki son eşleşen kelime %70 benzerlikle il kabul edilir. İlçe listesinde birebir geçen kelimeler il adayı sayılmaz (`İzmit` kelimesi İzmir'e çevrilmez).
- İlçe: yalnızca bulunan ilin ilçeleri arasında ve ilin yanındaki kelimelerde %70 benzerlikle aranır. İl yazılmamışsa tek bir ile ait ilçe adından il bulunur. İlçe bulunduğunda yanındaki kelime o ile %50 benziyorsa il olarak düzeltilir (`İzmit / Kocodi` → `Kocaeli`).

Yapılan her düzeltme özgün değer, yeni değer ve benzerlik oranıyla `extractionMeta.referenceCorrections` alanına yazılır; belge kartında ve Word raporunda gösterilir. Metin katmanından veya Word'den okunan belgelere düzeltme uygulanmaz; bu belgelerdeki yazım hatası belge hatası olarak raporda kalır.

## Güvenlik

Şifreler bcrypt ile hashlenir. JWT rol ve token sürümü taşır; çıkış token sürümünü artırır. Token için zaman aşımı uygulanmaz. Beş başarısız giriş hesabı kilitler. Frontend ve API aynı origin üzerinden sunulur; Helmet, oran sınırlama, dosya boyutu, MIME ve dosya imzası kontrolleri uygulanır. Öğrenci yalnızca kendi başvurusuna erişebilir.
