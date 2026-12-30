# KaraPC

Phần mềm hát karaoke cho Windows. Tìm bài trên YouTube, chiếu ra TV, chọn bài bằng điện thoại, chấm điểm, thu âm và thi hát. Miễn phí, mã nguồn mở, không quảng cáo.

*KaraPC is a free, open source karaoke player for Windows with YouTube search, a second-screen lyrics view, phone remote control, note-by-note scoring and vocal removal. The interface is available in English and Vietnamese: open Settings (Cài đặt) and choose a language.*

![Màn hình điều khiển của KaraPC](hinh/dieu-khien.png)

## Tính năng

- **Chọn bài:** tìm trên YouTube có gợi ý khi gõ, mở thư mục nhạc trên máy, hoặc dán link. Tìm được bằng giọng nói. Bài đã chọn được tải sẵn.
- **Chiếu ra TV:** hát trong một cửa sổ, hoặc đưa hình sang màn hình thứ hai và điều khiển trên máy tính. Có màn hình ngoài thì mở phần mềm là chiếu luôn.
- **Điện thoại:** quét mã QR trong cùng mạng Wi-Fi để tìm bài, xếp lượt và cổ vũ. Có mã PIN cho chủ phòng.
- **Chấm điểm:** so giọng của bạn với từng nốt ca sĩ hát. Bài karaoke không lời thì phần mềm tự tìm bản có ca sĩ để đối chiếu.
- **Tắt giọng ca sĩ:** biến bài hát thường thành bản karaoke ngay trên máy, dùng card đồ họa nếu có.
- **Âm thanh:** đổi tông, tốc độ, chọn tông nam hoặc nữ, giữ các bài to bằng nhau, chỉnh tiếng khớp với hình.
- **Thi hát:** mỗi bên một bài, hoặc chung một bài chia lời nam, lời nữ.
- **Thu âm** giọng hát kèm nhạc, **cổ vũ** bằng tiếng và hiệu ứng, danh sách riêng, bảng xếp hạng, sao lưu.
- **Giao diện** sáng, tối hoặc theo Windows, mỗi loại có tám kiểu nền. Trang trên điện thoại dùng cùng kiểu nền với máy tính.
- **Ngôn ngữ:** tiếng Việt và tiếng Anh.

![Các kiểu nền của giao diện tối và giao diện sáng](hinh/kieu-nen.jpg)

## Cài đặt

1. Tải `KaraPC-Setup-<phiên bản>.exe` ở trang [Releases](https://github.com/hoangduong98998/KaraPC/releases/latest) rồi mở file.
2. Bộ cài chưa có chữ ký số nên Windows có thể hiện "Windows protected your PC". Bấm **More info**, rồi **Run anyway**.
3. Lần đầu mở, KaraPC tải thêm yt-dlp và FFmpeg. Khi dùng tính năng tắt giọng ca sĩ lần đầu, phần mềm tải thêm khoảng 180 MB. Khi tìm bằng giọng nói lần đầu, phần mềm tải thêm khoảng 104 MB, hoặc 220 MB nếu chưa từng dùng tính năng tắt giọng ca sĩ.
4. Nếu Windows hỏi quyền mạng, chọn **Allow access** để điện thoại vào được.

Từ bản 1.2.0, KaraPC tự tải và cài bản mới, bạn không phải tải lại bằng tay.

Cần Windows 10 hoặc 11 bản 64-bit, có mạng để tìm và tải bài. Tách giọng ca sĩ chạy được bằng CPU, có card đồ họa thì nhanh hơn.

Cách dùng từng phần có trong [HUONG-DAN.md](HUONG-DAN.md).

## Micro và loa

KaraPC nhận mọi micro mà Windows nhận: micro USB, micro không dây có đầu thu, bộ hát hoặc soundcard có cổng USB. Phần mềm chỉ dùng micro để chấm điểm và thu âm, không phát giọng ra loa vì sẽ bị trễ. Muốn nghe giọng mình khi hát, hãy dùng bộ hát, mixer hoặc loa kéo có đường micro riêng.

## Chạy từ mã nguồn

Cần [Node.js](https://nodejs.org) 22 trở lên.

```
npm install
npm start
npm test
```

Không có Node.js thì mở `Chay-thu.bat`, file này tự tải Electron rồi chạy.

Đóng gói bộ cài: `node cong-cu/dong-goi.js <thư mục trống>`. Khi nhánh `main` có số bản mới, GitHub tự chạy thử, đóng gói và đăng bộ cài, cách làm có trong [BAN-MOI.md](BAN-MOI.md).

| Thư mục | Nội dung |
| --- | --- |
| `main.js`, `preload.js` | Cửa sổ, hàng chờ và nối các phần với nhau |
| `lib/` | Tìm và tải bài, tách giọng, khớp hai bản, chia lời, máy chủ cho điện thoại |
| `ui/` | Màn hình điều khiển, màn hình chiếu, trang điện thoại |
| `test/` | Kiểm tra tự động |
| `cong-cu/` | Đóng gói, tạo logo và hình nền, lấy biểu tượng và phông chữ |

## Quyền riêng tư

Bài đã tải, điểm, bản thu và cài đặt chỉ nằm trên máy của bạn. KaraPC không thu thập dữ liệu. Phần mềm chỉ vào mạng để tìm và tải bài, tải công cụ, xem và tải bản mới của KaraPC từ GitHub. Việc tự cập nhật tắt được ở thẻ **Giới thiệu**.

## Bản quyền bài hát

Video và bài hát thuộc về chủ sở hữu của chúng. Bạn chịu trách nhiệm chỉ tải và phát những nội dung mình được phép dùng, theo điều khoản của trang lấy bài và luật nơi bạn ở. KaraPC không thuộc YouTube hay Google và không kèm theo bài hát nào.

## Báo lỗi

Mở thẻ **Giới thiệu**, bấm **Chép thông tin máy**, rồi dán vào một [mục báo lỗi mới](https://github.com/hoangduong98998/KaraPC/issues/new) kèm cách làm để lỗi xuất hiện.

## Tác giả và giấy phép

Tác giả: Dương Huy Hoàng ([@hoangduong98998](https://github.com/hoangduong98998)).

Copyright © 2026 Dương Huy Hoàng. KaraPC là phần mềm tự do: bạn được dùng, chia sẻ và sửa theo [GNU General Public License 3.0](LICENSE). Bản sửa đem phát hành cũng phải mở mã nguồn theo giấy phép này. Phần mềm được cung cấp nguyên trạng, không kèm bảo hành.

Các thành phần của bên thứ ba giữ giấy phép riêng, xem [LICENSES.txt](LICENSES.txt).
