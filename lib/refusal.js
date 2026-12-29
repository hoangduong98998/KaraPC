// Đọc lý do YouTube từ chối một video: tạm thời thì lát nữa thử lại, còn lại là không bao giờ tải được.
const BLOCKED = /not a bot|HTTP Error 429|Too Many Requests|rate.?limit|try again later/i; // vừa tải nhiều quá, phải nghỉ
const PASSING = /HTTP Error|format is not available|timed? ?out|connection/i;
const GONE = /video unavailable|this video is (?:not available|unavailable|private)|private video|been removed|no longer available|confirm your age|members.only|join this channel|copyright|terminated|in your country|đang phát trực tiếp/i;
const blocked = (message) => BLOCKED.test(message);
const gone = (message) => GONE.test(message) && !BLOCKED.test(message) && !PASSING.test(message);
module.exports = { blocked, gone };
