const readings = [4, 0, 7];
const scaled = readings
  .filter((value) => value > 0)
  .map((value, index) => value * (index + 1));

console.log(scaled);
