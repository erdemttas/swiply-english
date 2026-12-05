export function swipeTarget(startIndex: number, itemCount: number, distanceY: number, velocityY: number) {
  const distance = Math.abs(distanceY);
  const isSwipe = distance >= 24 || (distance >= 10 && Math.abs(velocityY) >= 0.3);
  const direction = isSwipe ? (distanceY < 0 ? 1 : -1) : 0;
  return Math.max(0, Math.min(Math.max(0, itemCount - 1), startIndex + direction));
}
