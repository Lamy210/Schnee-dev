export function sumDigits(n) {
  if (n < 10) {
    return n;
  }
  const rest = sumDigits(Math.floor(n / 10));
  return (n % 10) + rest;
}
