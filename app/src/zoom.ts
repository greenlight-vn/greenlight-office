// Thu phóng bằng Ctrl + cuộn chuột (dùng chung cho Word, Excel và trình xem)
/** Tỉ lệ mới khi Ctrl + cuộn: chuột thường mỗi nấc 10% như Word; bàn di (pinch) thì mượt */
export function wheelZoom(z: number, dy: number, mode: number) {
  const px = mode === 1 ? dy * 33 : mode === 2 ? dy * 400 : dy;
  let nz = Math.abs(px) >= 50 ? Math.round((z + (px < 0 ? 0.1 : -0.1)) * 10) / 10 : z * Math.exp(-px * 0.01);
  nz = Math.max(0.1, Math.min(5, nz));
  return Math.round(nz * 100) / 100;
}
