/** Splits a recharge PIN into readable 4-character groups, e.g. 2001 5003 0007 5011. */
export function groupPin(pin: string): string {
  return pin.replace(/[^A-Za-z0-9]/g, '').replace(/(.{4})/g, '$1 ').trim();
}
