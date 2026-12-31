const tracker = {
  label: "orders",
  count: 2,
  makeArrow: function (step: number) {
    return (value: number) => `${this.label}:${value + step}`;
  },
  makeFunction: function (step: number) {
    return function (this: { label: string }, value: number) {
      return `${this.label}:${value + step}`;
    };
  },
};

const arrow = tracker.makeArrow(3);
const fn = tracker.makeFunction(3);
console.log(arrow(4));
console.log(fn.call({ label: "invoices" }, 4));
