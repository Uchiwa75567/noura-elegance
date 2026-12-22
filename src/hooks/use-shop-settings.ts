import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";

export const days=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"] as const;
export const weeklyHoursSchema=z.array(z.array(z.object({open:z.string(),close:z.string()})).max(2)).length(7);
export type WeeklyHours=z.infer<typeof weeklyHoursSchema>;
export const shopSettings = z.object({
  email: z.string(), phone: z.string(), address: z.string(), hours: z.string(),
  instagram: z.string(), tiktok: z.string(), facebook: z.string(), pinterest: z.string(), weeklyHours:weeklyHoursSchema.optional(),
});
export type ShopSettings = z.infer<typeof shopSettings>;
export const blankSettings: ShopSettings = { email: "", phone: "", address: "", hours: "", instagram: "", tiktok: "", facebook: "", pinterest: "" };

export function useShopSettings() {
  const { data } = useQuery({
    queryKey: ["shop-settings", localCheckoutApi],
    enabled: Boolean(localCheckoutApi),
    queryFn: async ({ signal }) => {
      const response = await fetch(localCheckoutApi + "/api/v1/settings", { cache: "no-store", signal });
      if (!response.ok) throw new Error("Settings unavailable");
      return z.object({ settings: shopSettings.nullable() }).parse(await response.json()).settings;
    }, retry: false, refetchOnWindowFocus:"always",
  });
  // Do not show the public shop's existing contact details in a local test.
  return localCheckoutApi ? data ?? blankSettings : null;
}
