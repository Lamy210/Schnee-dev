import { validateItems } from "../src/validate-items.mjs";

const items = JSON.parse(process.argv[2]);
const result = validateItems(items);
console.log(result);
process.exitCode = result === "OK" ? 0 : 1;
