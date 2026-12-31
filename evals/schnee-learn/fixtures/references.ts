interface Profile {
  name: string;
  meta: { tags: string[]; active: boolean };
}

const original: Profile = { name: "Ada", meta: { tags: ["ops"], active: true } };
const copy = { ...original };

copy.name = "Grace";
copy.meta.active = false;
copy.meta.tags.push("new");

console.log(original.name, original.meta, copy.name, copy.meta);
console.log(original.meta === copy.meta, original.meta.tags === copy.meta.tags);
