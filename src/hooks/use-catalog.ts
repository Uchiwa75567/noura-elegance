import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { collections, products, type Product } from "@/data/products";
import product1 from "@/assets/product-1.jpg";
import product2 from "@/assets/product-2.jpg";
import product3 from "@/assets/product-3.jpg";
import product4 from "@/assets/product-4.jpg";
import jalaba from "@/assets/col-men-jalaba.jpg";
import pashmina from "@/assets/cinq_colle.jpg";

const catalogUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, "");
const id = z.string().max(64).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const label = z.string().trim().min(1);
const category = z.object({ id, name: label });
const collection = category.extend({ description: label });
const image = z.object({
  assetKey: z.string().nullable(),
  url: z.string().url().startsWith("https://").nullable(),
}).refine(({ assetKey, url }) => (assetKey === null) !== (url === null));
const product = z.object({
  id,
  name: label,
  description: label,
  price: z.number().int().min(0).max(2147483647),
  image,
  category: label,
  categoryId: id,
  collection: id,
  sizes: z.array(label).nonempty(),
  colors: z.array(label).nonempty(),
  isNew: z.boolean(),
});
const catalog = z.object({
  products: z.array(product),
  categories: z.array(category),
  collections: z.array(collection),
});

const assetImages = new Map([
  ["product-1.jpg", product1],
  ["product-2.jpg", product2],
  ["product-3.jpg", product3],
  ["product-4.jpg", product4],
  ["col-men-jalaba.jpg", jalaba],
  ["cinq_colle.jpg", pashmina],
]);

const localCatalog = {
  products,
  categories: [
    { id: "hijabs", name: "Hijabs" },
    { id: "robes", name: "Robes" },
    { id: "vestes", name: "Vestes" },
    { id: "pantalons", name: "Pantalons" },
    { id: "accessoires", name: "Accessoires" },
    { id: "abayas", name: "Abayas" },
    { id: "chemises", name: "Chemises" },
    { id: "costumes", name: "Costumes" },
  ],
  collections,
};

async function fetchCatalog(signal: AbortSignal) {
  const response = await fetch(`${catalogUrl}/api/v1/catalog`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
  });
  if (!response.ok) throw new Error("Catalogue indisponible.");
  const data = catalog.parse(await response.json());
  return {
    categories: data.categories.map(({ id, name }) => ({ id, name })),
    collections: data.collections.map(({ id, name, description }) => ({ id, name, description })),
    products: data.products.map(({ image, id, name, description, price, category, collection, sizes, colors, isNew }): Product => ({
      id,
      name,
      description,
      price,
      category,
      collection,
      sizes,
      colors,
      isNew,
      image: image.url ?? assetImages.get(image.assetKey ?? "") ?? "/placeholder.svg",
    })),
  };
}

export function useCatalog() {
  const { data } = useQuery({
    queryKey: ["catalog", catalogUrl],
    queryFn: ({ signal }) => fetchCatalog(signal),
    enabled: Boolean(catalogUrl),
    retry: false,
    staleTime: 60_000,
  });

  return data?.products.length ? { ...data, isRemote: true } : { ...localCatalog, isRemote: false };
}
