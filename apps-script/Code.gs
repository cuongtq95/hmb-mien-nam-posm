/**
 * Google Apps Script Web App cho hệ thống Nghiệm thu POSM — HMB Miền Nam
 *
 * Cấu trúc Google Sheet cần tạo 2 trang tính (sheet):
 * 1) "DaiLy" với dòng tiêu đề (A1:F1):
 *    MaDaiLy | TenDaiLy | TinhThanh | QuanHuyen | KhuVuc | DiaChi
 *
 * 2) "NghiemThu" với dòng tiêu đề (A1:O1):
 *    MaPhieu | Dot | MaDaiLy | TenDaiLy | TinhThanh | QuanHuyen | DiaChi | HoTenTDV | SoDienThoai | GhiChu | TrangThai | PhanHoiDuyet | ThoiGianGui | SoAnh | LinkAnhJSON
 *
 * Cách triển khai:
 * 1. Mở Google Sheet -> Tiện ích mở rộng -> Apps Script.
 * 2. Dán toàn bộ mã này vào Code.gs, thay DRIVE_FOLDER_ID bằng ID thư mục Google Drive lưu ảnh POSM.
 * 3. Chọn Triển khai -> Lần triển khai mới -> Ứng dụng web:
 *    - Thực thi dưới tên: Tôi
 *    - Người có quyền truy cập: Bất kỳ ai
 * 4. Copy URL Web App (dạng https://script.google.com/macros/s/.../exec) và gán vào biến VITE_APPS_SCRIPT_URL trong file .env.
 */

const SHEET_DEALERS = 'DaiLy';
const SHEET_SUBMISSIONS = 'NghiemThu';
const DRIVE_FOLDER_ID = 'THAY_BANG_ID_THU_MUC_GOOGLE_DRIVE';

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function sanitizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function getOrCreateSubFolder(parentFolder, name) {
  const safeName = String(name || 'Khac').replace(/[\\/:*?"<>|]/g, '-').trim();
  const it = parentFolder.getFoldersByName(safeName);
  if (it.hasNext()) return it.next();
  return parentFolder.createFolder(safeName);
}

function parsePhotosJson(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function readDealers() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DEALERS);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];

  const dealers = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var code = String(r[0] || '').trim();
    var name = String(r[1] || '').trim();
    if (!code || !name) continue;
    dealers.push({
      code: code,
      name: name,
      province: String(r[2] || '').trim(),
      district: String(r[3] || '').trim(),
      region: String(r[4] || '').trim(),
      address: String(r[5] || '').trim(),
    });
  }
  return dealers;
}

function readAllSubmissions() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SUBMISSIONS);
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];

  const list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    if (!id) continue;
    var photos = parsePhotosJson(r[14]);
    list.push({
      id: id,
      period: String(r[1] || '').trim(),
      dealerCode: String(r[2] || '').trim(),
      dealerName: String(r[3] || '').trim(),
      dealerProvince: String(r[4] || '').trim(),
      dealerDistrict: String(r[5] || '').trim(),
      dealerAddress: String(r[6] || '').trim(),
      tdvName: String(r[7] || '').trim(),
      tdvPhone: sanitizePhone(r[8]),
      note: String(r[9] || '').trim(),
      status: String(r[10] || 'Chờ duyệt').trim(),
      reviewNote: String(r[11] || '').trim() || undefined,
      submittedAt: r[12] instanceof Date ? r[12].toISOString() : String(r[12] || ''),
      photoCount: Number(r[13]) || photos.length,
      photos: photos,
    });
  }
  return list;
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || '';

    if (action === 'dealers') {
      return jsonResponse({ ok: true, dealers: readDealers() });
    }

    if (action === 'lookupByDealer') {
      var code = String((e.parameter && e.parameter.dealerCode) || '')
        .trim()
        .toUpperCase();
      var all = readAllSubmissions().filter(function (s) {
        return s.dealerCode.toUpperCase() === code;
      });
      return jsonResponse({ ok: true, submissions: all });
    }

    if (action === 'lookupByPhone') {
      var phone = sanitizePhone(e.parameter && e.parameter.phone);
      var byPhone = readAllSubmissions().filter(function (s) {
        return sanitizePhone(s.tdvPhone) === phone;
      });
      return jsonResponse({ ok: true, submissions: byPhone });
    }

    return jsonResponse({ ok: false, error: 'Action không hợp lệ.' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action !== 'submit') {
      return jsonResponse({ ok: false, error: 'Action POST không hỗ trợ.' });
    }

    var rootFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    var periodFolder = getOrCreateSubFolder(rootFolder, body.period || 'MacDinh');
    var dealerFolder = getOrCreateSubFolder(
      periodFolder,
      (body.dealerCode || 'DL') + ' - ' + (body.dealerName || '')
    );

    var photos = Array.isArray(body.photos) ? body.photos : [];
    var savedPhotoMeta = [];
    var photoUrls = [];

    for (var i = 0; i < photos.length; i++) {
      var photo = photos[i];
      var base64Match = String(photo.dataUrl || '').match(/^data:(image\/\w+);base64,(.+)$/);
      if (!base64Match) continue;

      var mimeType = base64Match[1];
      var bytes = Utilities.base64Decode(base64Match[2]);
      var fileName = photo.fileName || body.id + '_' + (i + 1) + '.jpg';
      var blob = Utilities.newBlob(bytes, mimeType, fileName);
      var file = dealerFolder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var directUrl = 'https://lh3.googleusercontent.com/d/' + file.getId();

      photoUrls.push(directUrl);
      savedPhotoMeta.push({
        id: 'drive_' + file.getId(),
        note: photo.note || '',
        capturedAt: photo.capturedAt || body.submittedAt,
        gps: photo.gps || '',
        url: directUrl,
      });
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SUBMISSIONS);
    if (!sheet) {
      throw new Error('Không tìm thấy sheet "' + SHEET_SUBMISSIONS + '".');
    }

    sheet.appendRow([
      body.id,
      body.period || '',
      body.dealerCode || '',
      body.dealerName || '',
      body.dealerProvince || '',
      body.dealerDistrict || '',
      body.dealerAddress || '',
      body.tdvName || '',
      "'" + sanitizePhone(body.tdvPhone),
      body.note || '',
      'Chờ duyệt',
      '',
      body.submittedAt || new Date().toISOString(),
      savedPhotoMeta.length,
      JSON.stringify(savedPhotoMeta),
    ]);

    return jsonResponse({
      ok: true,
      id: body.id,
      photoUrls: photoUrls,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}
