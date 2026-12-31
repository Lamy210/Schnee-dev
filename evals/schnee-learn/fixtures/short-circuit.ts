let probes = 0;
function probe(tag: string): string {
  probes += 1;
  return tag;
}

const cache: string | null = "hit";
const skipped = cache ?? probe("a");
const fallback = null ?? probe("b");
const grouped = null ?? ("ready" || probe("c"));
const broken = (null ?? "") || probe("d");

console.log({ skipped, fallback, grouped, broken, probes });
