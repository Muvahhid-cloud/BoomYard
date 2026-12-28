// Matches on a phone are played sideways, with a thumb on each side.

/** A phone that is held upright */
export const UPRIGHT_PHONE = '(pointer: coarse) and (orientation: portrait) and (max-width: 700px)';

/** Fills the screen and turns it sideways. Call it from a tap. iPhones refuse, so there we ask the player to turn it. */
export async function turnSideways() {
  if (!matchMedia('(pointer: coarse)').matches || !document.fullscreenEnabled) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    const orientation = screen.orientation as ScreenOrientation & { lock?(way: string): Promise<void> };
    await orientation.lock?.('landscape');
  } catch {
    // not allowed here: the match page asks the player to turn the phone
  }
}

/** Leaving full screen also gives the phone its normal direction back */
export function turnBack() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}
