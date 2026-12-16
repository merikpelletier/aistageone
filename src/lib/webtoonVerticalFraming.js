// object-fit: cover clips a portrait before the outer camera can pan.
// Move that crop as well, keeping the authored position at the slider midpoint.
export function webtoonVerticalFrame(panel, y) {
  if (!panel || panel.split || y == null || !Number.isFinite(Number(y))) return panel;
  const position = Math.max(0, Math.min(100, Number(y)));
  const original = Math.max(0, Math.min(100, Number(panel.position_y ?? 50)));
  const position_y = position <= 50
    ? original * position / 50
    : original + (100 - original) * (position - 50) / 50;
  return { ...panel, position_y };
}
