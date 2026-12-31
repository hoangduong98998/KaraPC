# Các bản KaraPC

Mỗi mục là phần giới thiệu của một bản trên trang phát hành. Muốn ra bản mới: thêm một mục ở trên cùng, đổi `version` trong `package.json` cho khớp rồi đưa lên nhánh `main`. GitHub tự chạy thử, đóng gói và đăng bộ cài.

## 1.6.2

- **Máy yếu cắm TV 4K:** phần mềm đã nhẹ tay thì giữ tới hết bài, không trở lại giữa chừng rồi làm pháo hoa bị khựng. Hình mượt liền 15 phút thì bài sau phần mềm tự thử lại như thường.

## 1.6.1

- **Tự chọn card đồ họa mạnh:** máy có hai card thì phần mềm vẽ bằng card mạnh hơn. Trên máy thử có Intel UHD 630 và GTX 1050 cắm TV 4K, pháo hoa không còn làm hình khựng. Card đó mà gặp lỗi thì lần mở sau để Windows tự chọn.
- **Tự nhẹ tay khi máy đuối:** hình trên TV bị bỏ nhiều thì việc chạy ngầm chậm lại và khung xem lại ở bảng điều khiển đổi sang cách nhẹ hơn. Hết khựng thì trở lại như cũ. Phần mềm nhớ độ phân giải và tần số quét nào từng làm máy đuối để nhẹ tay ngay từ đầu bài.
- Chỉ đổi tần số quét của TV trong lúc đang chiếu thì phần mềm cũng tự nhận ra.
- **Không tự khóa máy lúc đang hát:** mọi người chọn bài bằng điện thoại, không ai động vào chuột, nên Windows tưởng máy bỏ không rồi tắt màn hình. Giờ phần mềm giữ màn hình sáng khi đang hát, và thêm một giờ sau lần dùng cuối nếu vẫn đang chiếu.
- Lời chúc to không còn che mã QR. Lời nhắn và lời báo tới lượt không còn che thanh nốt.
- Khi thi hát, tên bài dài hiện thành hai dòng thay vì bị cắt ngắn.
- Đang có lời chúc to thì lời nhắn từ điện thoại đợi tới lượt, không xếp chồng xuống lời bài hát.
- Ghi tên hai người hát: sửa tên bài đang hát thì người ghi nhầm không còn bị tính một lượt khi **Xoay vòng**. Tên gợi ý xếp theo người hát gần đây nhất. Bấm micro trên điện thoại không còn làm tên người hát cùng cũ hiện lại.
- **Chép thông tin để báo lỗi** ghi thêm tên card đồ họa đang vẽ.

## 1.6.0

- **Bấm vào hình là chọn bài:** không cần bấm đúng dấu cộng nữa, trên cả máy tính và điện thoại. Trên điện thoại, vuốt để cuộn, giữ lâu hoặc chạm để dừng trang đang trôi thì không tính là chọn.
- **Hai người hát chung một bài:** ghi được tên cả hai người khi chọn bài, ở bảng điểm và ở bản thu. Trên máy tính có thêm ô **Hát cùng?**, trên điện thoại có nút **Thêm người hát cùng**.
- **Sửa tên lúc nào cũng được:** bấm vào tên có hình bút chì ở bài đang chờ hoặc bài đang hát. Các tên đã dùng hiện sẵn để bấm chọn.
- Bài hai người hát được tính cho cả hai ở mục **Theo người** và khi bật **Xoay vòng**. Màn hình chiếu, thẻ điểm và tên file thu âm hiện cả hai tên.

## 1.5.1

- **Video nền phát từ máy, không phát qua mạng nữa:** mười phút đầu của video được tải sẵn về máy, tối đa 300 MB, rồi phát lặp lại. Mạng chậm không còn làm hình khựng, và không còn tên kênh hay các nút của YouTube trên màn hình chiếu. Video hiện ngay thay vì phải đợi khoảng 5 giây.
- **Bớt giật lúc đang hát trên TV 4K:** việc đọc lời trong hình, chạy ngầm mỗi khi vào bài mới, giờ dùng ít sức máy hơn nhiều. Trước đây việc này làm màn hình chiếu bị khựng trong nửa phút đầu bài.
- **Nhắc khi TV chạy chậm:** TV đang ở dưới 45 Hz thì thẻ **Cài đặt**, mục **Màn hình ngoài** có lời nhắc và nút mở cài đặt màn hình của Windows để chọn 60 Hz.
- Đổi độ phân giải, tỉ lệ phóng hay tần số quét của TV trong lúc đang chiếu thì hình tự đặt lại cho kín màn hình.
- Hình bị kẹt giữa bài dù video đã tải về máy thì phần mềm tự cho chạy tiếp sau vài giây.
- Lời nhắn từ điện thoại không còn đè lên lời chúc to.
- Xóa một bài trong lúc phần mềm còn đang tìm bản đối chứng của bài đó thì không còn sót lại phần tiếng vài MB.

## 1.5.0

- **Tìm bằng giọng nói:** thanh tìm trên máy tính và trên điện thoại có thêm nút micro. Bấm, nói tên bài hoặc ca sĩ, nói xong là phần mềm tự tìm. Nghe được tiếng Việt và tiếng Anh. Lần đầu dùng, máy tính tải bộ nhận giọng nói khoảng 104 MB, hoặc 220 MB nếu chưa từng dùng tính năng tắt giọng ca sĩ. Giọng nói được đổi thành chữ ngay trên máy tính của bạn, không gửi ra ngoài và không lưu lại.
- Trên điện thoại, lần đầu bấm micro sẽ có cảnh báo của trình duyệt, vì khóa bảo mật do chính máy tính của bạn tạo ra. Trang chỉ sẵn cần bấm vào đâu để đi tiếp.
- **Xem thêm kết quả tìm kiếm:** cuối danh sách có **Trang sau** và **Trang trước**, trên cả máy tính và điện thoại.
- **Buổi mới:** thẻ **Điểm** có nút bắt đầu buổi mới, và nút **Xóa hết điểm** có hỏi lại. Nghỉ hát quá 6 tiếng thì phần mềm tự sang buổi mới.
- **Tên người hát:** ô ghi tên nằm ngay cạnh thanh tìm. Bản thu sửa được tên, và đổi tên ở bảng điểm thì bản thu của lượt hát đó đổi theo, ngược lại cũng vậy.
- **Video nền trên TV 4K:** video của màn hình chờ được giữ ở Full HD rồi phóng to cho kín màn hình, nhẹ hơn cho máy.
- **Riêng tư:** thư viện ONNX Runtime của Microsoft, dùng để tách giọng ca sĩ, mặc định tự gửi số liệu sử dụng về Microsoft. Từ bản này KaraPC tắt hẳn phần đó. Các bản trước chưa tắt.

## 1.4.0

- **Tách lời xong mới hát:** bài có ca sĩ mà bạn muốn tắt giọng thì phần mềm đợi tách xong cả bài rồi mới phát. Trong lúc đợi, màn hình chiếu hiện "Đang tách lời, vui lòng chờ" kèm phần trăm và thời gian còn lại. Không muốn đợi thì bấm **Hát luôn, không tách**.
- Đang hát mà bấm **Tắt** giọng ca sĩ thì bài dừng lại đợi tách xong rồi hát tiếp. Mới vào bài thì hát lại từ đầu.
- **Chấm đủ cả đoạn đầu:** bài karaoke chưa kịp tìm bản có ca sĩ thì giọng hát được ghi tạm từ giây đầu tiên. Có bản đối chứng là phần mềm chấm lại từ đầu bài theo bản ghi đó.
- Hết bài mà chưa có bản đối chứng thì phần mềm đợi thêm tối đa 25 giây rồi mới hiện điểm. Bản đối chứng về muộn hơn nữa thì điểm trong bảng xếp hạng được sửa lại.
- Bản ghi tạm chỉ nằm trong bộ nhớ, chấm xong là xóa. Chỉ khi bật **Thu âm các bài hát** thì bản thu mới được giữ lại.

## 1.3.0

- **Tiếng Anh:** toàn bộ phần mềm, trang trên điện thoại và màn hình chiếu có thêm tiếng Anh. Đổi ở thẻ **Cài đặt**, mục **Ngôn ngữ**. *KaraPC now speaks English: Settings, Language.*
- **Sáng, tối theo Windows:** mục **Giao diện** có thêm lựa chọn **Hệ thống**. Windows đổi sáng tối thì phần mềm đổi theo.
- **Mở lên là chiếu luôn:** có màn hình ngoài thì hình chiếu sang đó, bảng điều khiển ở lại laptop. Không có thì phần mềm mở ở một cửa sổ. Tắt được ở thẻ **Cài đặt**, mục **Màn hình ngoài**.
- **Trang trên điện thoại** dùng cùng màu, hình nền và họa tiết với máy tính, đổi trên máy tính là điện thoại đổi theo ngay.
- Sửa chữ khó đọc trên ảnh bài hát ở giao diện sáng.

## 1.2.0

- KaraPC tự cập nhật: theo dõi bản mới trên GitHub, tải lúc không ai hát và cài khi bạn đóng phần mềm. Tắt được ở thẻ **Giới thiệu**.
- Giao diện sáng có tám kiểu nền: Trắng ngà, Hồng đào, Trời xanh, Cốm non, Giấy dó, Gạch bông, Khuông nhạc, Hoa mai.
- Nền Trống đồng của giao diện tối dùng hình mặt trống Đông Sơn đủ hoa văn, tác giả Tom Mai (Wikimedia Commons, CC0).
- Ô chọn màn hình rộng hơn, đọc được đủ tên và cỡ màn hình.

## 1.1.0

Bản công khai đầu tiên.
