// Tìm địa chỉ của máy trong mạng nhà để điện thoại vào được.
const os = require('os');
const dgram = require('dgram');
const VIRTUAL = /vethernet|virtual|vmware|vbox|wsl|hyper-v|docker|tailscale|zerotier|wireguard|vpn|tap-|bluetooth|loopback/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

function rank(interfaces, defaultAddress = null) {
  const list = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const a of addresses || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || a.address.startsWith('169.254.')) continue;
      const score = (PRIVATE.test(a.address) ? 4 : 0) + (VIRTUAL.test(name) ? -8 : 0) + (a.address === defaultAddress ? 2 : 0) + (a.address.startsWith('192.168.') ? 1 : 0);
      list.push({ name, address: a.address, score });
    }
  }
  return list.sort((a, b) => b.score - a.score);
}

// Địa chỉ Windows dùng để ra mạng. connect() của UDP chỉ chọn đường đi, không gửi gói tin nào.
function defaultAddress() {
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const done = (v) => { try { s.close(); } catch { /* đã đóng */ } resolve(v); };
    s.once('error', () => done(null));
    s.connect(53, '1.1.1.1', () => { try { done(s.address().address); } catch { done(null); } });
  });
}

const lanAddresses = async () => rank(os.networkInterfaces(), await defaultAddress());
module.exports = { lanAddresses, rank };
