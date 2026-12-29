# Tạo nền Trống đồng ui/nen/trong.webp từ hình mặt trống Đông Sơn của Tom Mai trên Wikimedia Commons (CC0, phạm vi công cộng).
# Hình gốc: https://commons.wikimedia.org/wiki/File:Trống_đồng_Đông_Sơn.svg, dùng bản PNG rộng 1920 điểm do Commons vẽ sẵn từ file SVG.
# Dùng ảnh vẽ sẵn vì file SVG có hơn 5000 nét, làm phần mềm giật khi kéo đổi cỡ cửa sổ.
# Cách chạy: python3 cong-cu/trong-dong.py <file png>. Cần Pillow.
import sys, os
from PIL import Image, ImageChops
COLOR, FADE, SIZE, X, Y = (255, 200, 97), 0.14, 1460, 1130, 560  # vàng đồng, mờ để chữ vẫn dễ đọc; cỡ mặt trống và tâm trên khung 1600 x 1000
gray, alpha = Image.open(sys.argv[1]).convert('LA').split()
ink = ImageChops.multiply(ImageChops.invert(gray), alpha).point(lambda v: round(v * FADE))  # chỉ giữ nét đen, bỏ nền trắng
k = ink.width / SIZE
mask = Image.new('L', (round(1600 * k), round(1000 * k)), 0)
mask.paste(ink, (round(X * k - ink.width / 2), round(Y * k - ink.height / 2)))
out = Image.new('RGBA', mask.size, COLOR + (0,)); out.putalpha(mask)
to = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ui', 'nen', 'trong.webp')
out.save(to, 'WEBP', quality=60, alpha_quality=70, method=6, exact=True)
print('trong.webp', out.size, os.path.getsize(to))
