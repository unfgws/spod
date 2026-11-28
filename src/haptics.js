/** Trigger a brief device haptic when the browser exposes the Vibration API. */
export function emitIpodHaptic(duration = 7, deviceNavigator = globalThis.navigator) {
  if (typeof deviceNavigator?.vibrate !== 'function') return false;
  try {
    return deviceNavigator.vibrate.call(deviceNavigator, duration) !== false;
  } catch {
    return false;
  }
}
