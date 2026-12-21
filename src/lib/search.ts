import type { Product } from "@/data/products";

export const normalizeQuery = (value: string) =>
  value
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

export const includesQuery = (text: string, query: string) => {
  if (!query) return true;
  return normalizeQuery(text).includes(normalizeQuery(query));
};

export const matchesProduct = (product: Product, query: string, collectionName: string) => {
  if (!query) return true;
  const haystack = [
    product.name,
    product.description,
    product.category,
    product.collection,
    collectionName,
    product.colors.join(" "),
    product.sizes.join(" "),
  ].join(" ");
  return includesQuery(haystack, query);
};

export const matchesCollection = (collection: { id: string; name: string; description: string }, query: string) => {
  const haystack = [collection.name, collection.description, collection.id].join(" ");
  return includesQuery(haystack, query);
};
