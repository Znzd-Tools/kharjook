/**
 * USD price → form input text. The form saves this text back, so it must keep
 * ~8 significant digits: 2 fixed decimals turned a $0.0084 share into $0.01.
 */
export const toUsdInput = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return '';
  const decimals = Math.min(20, Math.max(2, 7 - Math.floor(Math.log10(value))));
  return value.toFixed(decimals).replace(/\.?0+$/, '');
};
