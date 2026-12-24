export function displayPosition(position, mode) {
  return mode === "precise" ? position : Math.round(position / 10) * 10;
}

export function formatPosition(position, mode) {
  return `${position.toFixed(mode === "precise" ? 1 : 0)}%`;
}

// Horizontal tangents at both observations. All control-point heights lie between
// the observed values, so a transition cannot overshoot either allocation tier.
export function smoothPositionSegment(x0, y0, x1, y1) {
  const dx = (x1 - x0) / 3;
  return [x0 + dx, y0, x1 - dx, y1, x1, y1];
}
