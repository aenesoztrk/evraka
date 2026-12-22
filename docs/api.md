# REST API

Kök adres `/api` olup korunan endpointlerde `Authorization: Bearer TOKEN` başlığı kullanılır.

## Kimlik doğrulama

| Metot | Endpoint | Açıklama |
|---|---|---|
| POST | `/auth/register` | Öğrenci hesabı oluşturur |
| POST | `/auth/login` | Giriş yapar ve JWT döndürür |
| GET | `/auth/me` | Geçerli kullanıcıyı döndürür |
| POST | `/auth/logout` | Token sürümünü geçersiz kılar |

## Öğrenci başvurusu

| Metot | Endpoint | Açıklama |
|---|---|---|
| POST | `/applications` | Manuel Ek-16 kaydı oluşturur |
| GET | `/applications/mine` | Öğrencinin başvurularını listeler |
| GET | `/applications/:id` | Başvuru ve raporu getirir |
| PATCH | `/applications/:id/manual` | Manuel alanları günceller |
| POST | `/applications/:id/document` | Multipart `document` dosyasını okur ve karşılaştırır |
| PATCH | `/applications/:id/schedule` | Tarih ve haftalık günleri hesaplar |
| POST | `/applications/:id/google-form/inspect` | Formun sorularını okur ve Ek-16 alanlarını önerir |
| PUT | `/applications/:id/google-form` | Form URL ve soru eşlemesini kaydeder |
| GET | `/applications/:id/document` | Orijinal belgeyi indirir; `?inline=1` ile PDF/görsel tarayıcıda önizlenir. Sahibi olan öğrenci ve admin erişebilir, admin erişimi denetim günlüğüne yazılır |

Belge yüklerken `stage=midterm` vize kapsamını, `stage=final` tüm doğrulamaları çalıştırır.

## Admin

| Metot | Endpoint | Açıklama |
|---|---|---|
| GET | `/admin/stats` | Panel sayaçları |
| GET | `/admin/reports` | Gerçek doğrulama ve OCR rapor istatistikleri |
| GET | `/admin/applications` | Filtreli ve sayfalı liste (`page`, `limit`, `status`, `department`, `from`, `to`, `search`, `academicYear`, `readiness=1/0`, `method=vision/tesseract/text`) |
| GET | `/admin/applications/export.csv` | Başvuru listesini aynı filtrelerle CSV olarak indirir |
| POST | `/admin/dataset` | Test veri seti: `dataset` alanında 1–20 dosya (XLSX, CSV veya PDF/Word/JPEG/PNG EK-16). Yanıtta her dosya için `files[]` analiz raporu döner |
| GET | `/admin/datasets` | Veri seti aktarım geçmişi |
| GET | `/admin/datasets/:batch/records` | Bir aktarımdaki öğrenci kayıtları ve kaynak dosya bilgisi (dosya içeriği hariç) |
| GET | `/admin/dataset-records/:id/file` | Kaydın çıkarıldığı EK-16 belgesi. `?inline=1` ile tarayıcıda önizleme |
| DELETE | `/admin/datasets/:batch` | Bir veri seti aktarımını siler |
| GET | `/admin/dataset-records` | Veri seti kayıtlarında ad veya öğrenci no ile arama (`search`, `page`, `limit`) |
| POST | `/admin/dataset-records` | Tek öğrenciyi elle ekler (`elle-eklenen` aktarımı); aynı öğrenci noya sahip başvurular yeniden doğrulanır |
| PATCH | `/admin/dataset-records/:id` | Veri seti kaydını düzeltir; ilgili tamamlanmamış başvurular yeniden doğrulanır |
| DELETE | `/admin/dataset-records/:id` | Tek veri seti kaydını siler |
| GET | `/admin/users` | Kullanıcılar, başvuru sayıları, hatalı deneme sayısı ve kilit durumu (`role`, `locked=1`, `search`) |
| POST | `/admin/users/:id/unlock` | Kilitli hesabı açar ve hatalı deneme sayısını sıfırlar |
| GET | `/admin/audit-logs` | Denetim kayıtları: başarısız girişler, kilitlenmeler, yönetici işlemleri (`action`, `success=0/1`, `page`) |
| PATCH | `/admin/applications/:id` | Başvuruyu günceller |
| DELETE | `/admin/applications/:id` | Başvuruyu siler |
| POST | `/admin/applications/:id/complete` | Tamamlar ve Google Form gönderimini dener |
| POST | `/admin/applications/:id/approve` | OCR'ın okuyamadığı belgeyi gerekçe notuyla onaylar (`note` zorunlu) |
| GET | `/admin/applications/:id/report` | Başvurunun kontrol raporunu DOCX olarak indirir |
| POST | `/admin/ek17/preview` | Seçilen başvuruların Ek-17 satırlarını döndürür |
| POST | `/admin/ek17` | Seçilen tamamlanmış başvurulardan Ek-17 Excel listesi üretir |
| GET | `/admin/applications/:id/ek17` | Tek başvuruluk Ek-17 Excel listesi üretir |

Başvuru listesi `status`, `department`, `search`, `from` ve `to` sorgu parametrelerini destekler; arama Türkçe karakter ve büyük/küçük harf farkını gözetmez. Başvuru `completed` durumuna yalnızca `/complete` ile geçer ve Google Form gönderimi başarısız olursa geçirilmez.

## Google Form eşlemesi

```json
{
  "url": "https://docs.google.com/forms/d/e/FORM_ID/viewform",
  "mapping": [
    { "entryId": "entry.123456789", "path": "student.name", "title": "Ad Soyad" },
    { "entryId": "entry.987654321", "path": "company.startDate", "title": "Staj Başlangıç Tarihi" }
  ]
}
```

Formda oturum açma zorunluluğu ve “1 yanıtla sınırla” ayarı kapalı olmalıdır; dosya yükleme sorusu otomatik doldurulamaz.

## Ek-17 üretimi

```json
{
  "applicationIds": ["..."],
  "absentDays": { "BAŞVURU_ID": 0 },
  "preparer": { "name": "Düzenleyen", "phone": "0262 ..." }
}
```

Listedeki tüm öğrenciler aynı bölüm ve öğretim yılından olmalıdır.
