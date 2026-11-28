export function getAngularDelta(nextAngle, previousAngle) {
  return ((nextAngle - previousAngle + 540) % 360) - 180;
}

export function consumeAngularMovement(accumulated, delta, threshold = 26) {
  const total = accumulated + delta;
  const steps = Math.trunc(total / threshold);
  return { steps, remainder: total - steps * threshold };
}
