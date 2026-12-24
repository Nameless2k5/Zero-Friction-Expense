# Sổ Chi Tiêu 3 Giây (Zero-Friction Expense PWA)

Ứng dụng PWA ghi chi tiêu siêu tốc, tối ưu cho tiếng Việt, lưu trữ **offline 100%** ngay trên thiết bị (không cần backend hay tài khoản).

## Tính năng chính

- **Nhập 1 ô duy nhất — xong trong 3 giây**: Mở từ màn hình chính là ô nhập tự focus. Hỗ trợ cú pháp ngắn tiếng Việt:
  - `45k cf`, `120k xăng`, `2tr5 tiền nhà`, `35k5 bún bò`, `30k+15k bún trà đá`, `150.000 siêu thị` hoặc số trần `45 cơm trưa` (tự hiểu ×1.000).
  - Tự động tách **số tiền + ghi chú + danh mục** (8 danh mục tiếng Việt, không phân biệt dấu).
  - Thanh xem trước trực tiếp; chạm nhãn danh mục để đổi nhanh 1 chạm và **tự học từ khóa** cho những lần sau.
  - Toast xác nhận kèm nút **Hoàn tác** 4 giây.
- **Lưu offline 100%**:
  - Lưu 2 tầng bằng `localStorage` (hiển thị tức thì) + `IndexedDB` (bền vững).
  - Plugin Vite tự động sinh Service Worker (`dist/sw.js`) precache toàn bộ HTML/JS/CSS/icon/manifest để mở app khi không có mạng.
  - Hỗ trợ **xuất/nhập JSON** sao lưu và **xuất CSV** tiếng Việt (UTF-8 BOM).
- **Biểu đồ tròn SVG tương tác theo tháng**:
  - Chạm từng lát hoặc dòng danh mục để xem chi tiết và lọc danh sách giao dịch.
- **Ngân sách & cảnh báo mỗi ngày**:
  - Hiển thị nổi bật số tiền **Còn tiêu mỗi ngày**, **Hôm nay đã tiêu**, **Còn lại hôm nay**, **TB / ngày**.
  - Thanh tiến độ kèm vạch dọc đánh dấu `% ngày đã trôi qua trong tháng`.
  - 3 mức cảnh báo: **Tiến độ tốt** (xanh), **Chi hơi nhanh** (vàng), **Sắp chạm trần / Vượt ngân sách** (đỏ).

## Phát triển & kiểm thử

```bash
npm install
npm run dev       # Chạy môi trường dev
npm test          # Chạy unit test (parser & budget)
npm run typecheck # Kiểm tra TypeScript
npm run build     # Build production vào thư mục dist/
npm run preview   # Xem thử bản build production
```

## Triển khai (Deploy)

### Vercel
- Import repo GitHub này trên Vercel.
- Framework preset: **Vite** (tự nhận diện).
- Build Command: `npm run build`
- Output Directory: `dist`

### Cloudflare Pages / Workers Static Assets
- Kết nối repo GitHub này trên Cloudflare Dashboard.
- Build Command: `npm run build`
- Output Directory: `dist`

## Cài lên màn hình chính

- **Android / Chrome / Edge**: mở URL HTTPS của app rồi bấm nút **Cài app** trên thanh tiêu đề hoặc menu trình duyệt → *Thêm vào màn hình chính*.
- **iPhone / iPad (Safari)**: mở URL HTTPS → *Chia sẻ* → *Thêm vào MH chính*.
