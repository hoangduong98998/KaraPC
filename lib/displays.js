// Chọn màn hình để chiếu. Windows có thể đặt TV làm màn hình chính, nên không dựa vào "màn hình chính".
const keyOf = (d) => `${d.label || 'không tên'}|${d.width}x${d.height}`;

// Màn hình gắn liền của laptop: hệ điều hành báo "internal", hoặc là màn hình duy nhất không có tên.
function builtIn(displays) {
  const flagged = displays.filter((d) => d.internal);
  if (flagged.length) return flagged[0];
  const unnamed = displays.filter((d) => !d.label);
  return displays.length > 1 && unnamed.length === 1 ? unnamed[0] : null;
}

// Trả về màn hình sẽ chiếu, hoặc null khi chỉ có một màn hình.
function pickStage(displays, savedKey = null) {
  if (displays.length < 2) return null;
  const saved = savedKey && displays.find((d) => keyOf(d) === savedKey);
  if (saved) return saved;
  const laptop = builtIn(displays);
  const outside = displays.filter((d) => d !== laptop);
  return outside.find((d) => !d.primary) || outside[0];
}

// Màn hình để bảng điều khiển khi màn hình chiếu đã chiếm một màn hình.
function pickControl(displays, stageId) {
  const rest = displays.filter((d) => d.id !== stageId);
  return rest.find((d) => d === builtIn(displays)) || rest.find((d) => d.primary) || rest[0] || null;
}

module.exports = { keyOf, builtIn, pickStage, pickControl };
