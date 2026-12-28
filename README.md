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

Trang công khai cho phép xem danh sách đại lý và gửi phiếu không cần đăng nhập. Chỉ nhập dữ liệu có thể công khai vào 5 cột đầu của DaiLy. Địa chỉ chi tiết ở cột F không trả về trình duyệt. Ảnh được lưu theo cấu trúc `Ảnh nghiệm thu / Tên chương trình / Mã đại lý - Tên đại lý / YYYY-MM / Mã phiếu_số thứ tự.jpg`. Thư mục riêng tư được tạo khi nhận phiếu đầu tiên và dùng lại khi tên không đổi.

Mở web và chọn đại lý khi có mạng. Cấp quyền camera và GPS. Mẫu vị trí phải mới trong 10 giây. Sai số đến 50 m cho phép chụp ngay. Trên 50 m đến 150 m cần đợi định vị 5 giây, ảnh và ghi chú trên Sheet sẽ có cảnh báo để đối chiếu bảng hiệu. Google Maps chạy ngầm tối đa 3 giây. Khi mất sóng, vẫn có thể xác nhận tối đa 3 ảnh với tọa độ rồi gửi khi có mạng.

Tháng của từng ảnh tính theo giờ Việt Nam lúc chụp. Cột Đợt ghi tháng của ảnh mới. Xem ảnh mở thư mục tháng hoặc thư mục đại lý nếu phiếu có ảnh thuộc nhiều tháng. Cột Địa chỉ vẫn là thông tin đại lý.

IndexedDB lưu nháp sau mỗi ảnh trên cùng trình duyệt. Khi mất phản hồi, gửi lại nguyên phiếu để dùng cùng mã và nhận kết quả cũ. Máy giữ ảnh của 100 phiếu gần nhất và bảo toàn nháp chưa gửi. Lịch sử chung tải từng trang 100 phiếu. Chọn Tải thêm phiếu để mở rộng kết quả. Apps Script lưu danh mục 7 phút, mã thư mục 10 phút và địa chỉ theo tọa độ làm tròn 4 chữ số thập phân trong 6 giờ.

Trong Tra cứu, bộ lọc Chương trình và Tháng chụp áp dụng cho cả đại lý và SĐT TDV. Chọn Tất cả chương trình để xem cả phiếu cũ chưa gắn chương trình. Tháng chụp lấy từ giờ Việt Nam của từng ảnh, giống cột B trong NghiemThu. Phiếu có ảnh ở nhiều tháng được tính một lần trong mỗi kết quả. Phiếu thiếu ngày chụp chỉ hiện khi chọn Tất cả tháng. Tổng đại lý, tổng phiếu và trạng thái được tính lại trên kết quả đã lọc.

Lịch sử và tra cứu theo đại lý hiển thị công khai mã phiếu, mã và tên đại lý, chương trình, tháng chụp, số ảnh, trạng thái từ NghiemThu. Bất kỳ ai cũng có thể xem và lưu ảnh JPEG gốc, bao gồm tên, số điện thoại, vị trí và ghi chú in trên ảnh. Apps Script đọc từng ảnh theo mã phiếu và số thứ tự trong LinkAnhJSON, kiểm tra tên tệp và thư mục gốc POSM. Thư mục Drive vẫn riêng tư. Tra cứu theo SĐT TDV đối chiếu số đầy đủ (0 hoặc +84) trong Sheets và trả về phiếu khớp từ mọi thiết bị, gồm đợt và thời gian gửi. Chọn đại lý để xem ảnh. Máy này chỉ hiển thị phiếu của trình duyệt hiện tại. Mã xác nhận riêng cho phép tải phản hồi duyệt. Không xóa dữ liệu trình duyệt nếu còn cần xem lại. Người cùng dùng một hồ sơ trình duyệt có thể xem lịch sử trên máy. Mỗi phút, API giới hạn khoảng 30 lượt gửi trên toàn hệ thống bằng bộ nhớ đệm của Apps Script.

### Tải dữ liệu

Danh mục công khai được lưu tối đa 24 giờ để dùng ngay khi mở trang. Mỗi lần mở đều kiểm tra lại với Google Sheets. Nút Tải lại danh sách cập nhật thủ công. Lịch sử chung dùng lại kết quả trong 30 giây hoặc đến khi gửi phiếu mới, có thể bấm Tải lại để cập nhật ngay.

Ảnh công khai dùng lại trong cùng tab tối đa 5 phút với giới hạn tổng cộng 10 triệu ký tự dữ liệu ảnh. Trình xem giữ riêng ảnh của phiếu đang mở. Lịch sử và tra cứu dùng ảnh JPEG thu nhỏ tối đa 200 px được tạo sau khi đóng dấu và lưu cùng LinkAnhJSON. Danh sách dài tải bổ sung theo nhóm tối đa 12 phiếu gần màn hình. Chỉ khi chọn ảnh hoặc chuyển ảnh trong trình xem, web mới tải bản gốc tương ứng. Không thay đổi bản gốc trên Drive.

### Cài đặt cho môi trường mới

1. Tạo bảng riêng có ba tab. Dòng đầu của mỗi tab theo thứ tự sau.
   - ChuongTrinh — TenChuongTrinh, HuongDan. Nhập mỗi tên công khai vào một dòng từ A2. Xóa tên để ngừng hiển thị. Chọn Tải lại danh sách trên biểu mẫu để cập nhật.
   - DaiLy — MaDaiLy, TenDaiLy, TinhThanh, QuanHuyen, KhuVuc, DiaChi
   - NghiemThu — Chương trình, Tháng chụp, Mã đại lý, Tên đại lý, Số ảnh, Thư mục ảnh, Trạng thái, Ảnh 1, Ảnh 2, Ảnh 3, Phản hồi duyệt, Ghi chú, Họ tên TDV, Số điện thoại, Thời gian gửi, Đợt, Mã phiếu, Tỉnh thành, Quận huyện, Địa chỉ, LinkAnhJSON
2. Tạo thư mục ảnh riêng tư và dự án Apps Script. Sao chép [Code.gs](apps-script/Code.gs), thay SHEET_ID và PHOTO_FOLDER trong dự án Google. Chạy setupPOSM để định dạng cột mã và số điện thoại.
3. Triển khai ứng dụng web chạy dưới tài khoản chủ, cho phép bất kỳ ai gọi API. Không chia sẻ trực tiếp bảng hoặc thư mục cho người dùng web.
4. Đặt VITE_APPS_SCRIPT_URL trong .env.local bằng URL /exec. Chạy npm run build và phát hành dist.
5. Nhập đại lý từ dòng 2, dùng mã duy nhất và tên bắt buộc. Trong NghiemThu, bấm **Xem ảnh** ở cột F để mở thư mục theo chương trình và đại lý. Mở trực tiếp từng ảnh của phiếu ở H–J. Chọn một trong sáu trạng thái ở G, nhập phản hồi ở K và kiểm tra cảnh báo GPS ở L. Mã phiếu nằm ở Q. Liên kết chỉ mở được với tài khoản có quyền xem thư mục.

## Triển khai lên tên miền riêng

- **Cloudflare Pages**: Kết nối repo hoặc kéo thả thư mục `dist/`. File `public/_headers` đã cấu hình sẵn `Permissions-Policy: camera=(self)` và `X-Robots-Tag: noindex, nofollow`.
- **Vercel**: Import thư mục `hmb-mien-nam-posm`, thiết lập biến môi trường `VITE_APPS_SCRIPT_URL`. File `vercel.json` đã cấu hình sẵn header quyền camera.
- Lưu ý: Trình duyệt di động yêu cầu **HTTPS** để mở camera trực tiếp.
