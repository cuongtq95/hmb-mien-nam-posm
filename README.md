# HMB Miền Nam — Nghiệm thu POSM

Ứng dụng web chụp ảnh trưng bày POSM và tra cứu trạng thái nghiệm thu dành riêng cho đội ngũ trình dược viên (TDV) HMB Miền Nam. Dự án được tổ chức độc lập để triển khai lên tên miền riêng (ví dụ: `posm.hmbmiennam.vn`).

## Tính năng chính

1. **Nghiệm thu (Chụp ảnh trực tiếp từ camera)**
   - Tìm kiếm đại lý theo mã, tên, tỉnh/thành, quận/huyện hoặc khu vực (không phân biệt dấu tiếng Việt).
   - Nhập họ tên TDV, số điện thoại (kiểm tra định dạng SĐT Việt Nam) và ghi chú chung.
   - Bắt buộc chụp trực tiếp bằng camera của thiết bị (`1–3 ảnh`), hỗ trợ chuyển camera trước/sau và tự động nén ảnh JPEG để tải nhanh qua 4G.
   - Kiểm tra lại ảnh đã chụp, ghi chú từng ảnh và gửi phiếu nghiệm thu.
   - Sau khi xác nhận ảnh, chọn **Sửa thông tin** để xem lại biểu mẫu. Chọn **Xem lại … ảnh đã chụp** để trở về màn hình gửi mà không cần mở camera.
   - Đại lý, thông tin TDV và ghi chú chung đã được in trên ảnh. Chọn **Bỏ ảnh và sửa thông tin** để chụp lại với thông tin mới. Khi đổi đại lý, ứng dụng hỏi trước khi xóa ảnh và ghi chú chưa gửi. Ảnh chưa gửi chỉ được giữ trong phiên hiện tại, hãy tránh tải lại trang.
2. **Tra cứu nghiệm thu**
   - **Theo đại lý**: Xem toàn bộ lịch sử phiếu nghiệm thu gom theo từng đợt và trạng thái duyệt (`Chờ duyệt`, `Đã duyệt`, `Đã thanh toán`, `Đã đối chiếu bảng hiệu`, `Yêu cầu chụp lại`, `Cần bổ sung`).
   - **Theo SĐT TDV**: Lọc theo đợt, tìm trong kết quả, thống kê nhanh `Tổng đại lý` / `Tổng phiếu`, lọc theo trạng thái phiếu mới nhất và mở rộng chi tiết từng phiếu của đại lý.
3. **Lịch sử trên máy**
   - Lưu danh sách phiếu và ảnh chụp cục bộ (IndexedDB + localStorage) giúp xem lại nhanh ngay trên điện thoại.
4. **Chế độ dữ liệu mẫu & Kết nối Google Sheets / Drive**
   - Mặc định chạy chế độ `Dữ liệu mẫu` + lưu cục bộ khi chưa cấu hình `VITE_APPS_SCRIPT_URL`.
   - Sẵn file mẫu [apps-script/Code.gs](apps-script/Code.gs) để gắn trực tiếp Google Sheets và Google Drive.

## Chạy thử cục bộ

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3010`.

## Kết nối Google Sheets & Google Drive

Bản trực tuyến dùng mã nội bộ tại `CauHinh!B2`. Mỗi yêu cầu POST kiểm tra lại mã. Người có mã được tra cứu các phiếu và ảnh của toàn nhóm. Giữ bảng và thư mục riêng tư. Mã chỉ nằm trong bộ nhớ trang, tải lại để khóa. Lịch sử và ảnh đã gửi vẫn lưu trong trình duyệt trên máy, chỉ dùng thiết bị tin cậy.

### Cài đặt cho môi trường mới

1. Tạo bảng riêng có ba tab. Dòng đầu của mỗi tab theo thứ tự sau.
   - DaiLy — MaDaiLy, TenDaiLy, TinhThanh, QuanHuyen, KhuVuc, DiaChi
   - NghiemThu — MaPhieu, Dot, MaDaiLy, TenDaiLy, TinhThanh, QuanHuyen, DiaChi, HoTenTDV, SoDienThoai, GhiChu, TrangThai, PhanHoiDuyet, ThoiGianGui, SoAnh, LinkAnhJSON
   - CauHinh — ThamSo, GiaTri, HuongDan. Đặt MaTruyCap ở A2.
2. Tạo thư mục ảnh riêng tư và dự án Apps Script. Sao chép [Code.gs](apps-script/Code.gs), thay SHEET_ID và PHOTO_FOLDER trong dự án Google. Chạy setupPOSM một lần để tạo mã khi B2 trống. Đổi mã bằng chuỗi ngẫu nhiên ít nhất 16 ký tự ở B2.
3. Triển khai ứng dụng web chạy dưới tài khoản chủ, cho phép bất kỳ ai gọi API. Không chia sẻ trực tiếp bảng hoặc thư mục cho người dùng web.
4. Đặt VITE_APPS_SCRIPT_URL trong .env.local bằng URL /exec. Không đưa mã nội bộ vào biến VITE_ hoặc Git. Chạy npm run build và phát hành dist.
5. Nhập đại lý từ dòng 2, dùng mã duy nhất và tên bắt buộc. Cập nhật trạng thái và phản hồi ở cột K và L của NghiemThu.

## Triển khai lên tên miền riêng

- **Cloudflare Pages**: Kết nối repo hoặc kéo thả thư mục `dist/`. File `public/_headers` đã cấu hình sẵn `Permissions-Policy: camera=(self)` và `X-Robots-Tag: noindex, nofollow`.
- **Vercel**: Import thư mục `hmb-mien-nam-posm`, thiết lập biến môi trường `VITE_APPS_SCRIPT_URL` và `VITE_DEFAULT_PERIOD`. File `vercel.json` đã cấu hình sẵn header quyền camera.
- Lưu ý: Trình duyệt di động yêu cầu **HTTPS** để mở camera trực tiếp.
