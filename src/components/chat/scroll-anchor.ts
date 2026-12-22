// The log counts as anchored to the bottom while the gap between the viewport
// bottom and the content bottom is at most this many pixels. 40 px tolerates
// fractional line heights and a growing last message without dropping the
// anchor, while staying small enough that a deliberate scroll-up reads as
// intentional.
const DEFAULT_THRESHOLD = 40;

export function isAnchoredToBottom(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
  threshold = DEFAULT_THRESHOLD,
): boolean {
  return scrollTop + clientHeight >= scrollHeight - threshold;
}
