/** `true` pentru macOS, iPhone sau iPad, după șirul user agent. */
export function isMacPlatform(userAgent: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(userAgent);
}
