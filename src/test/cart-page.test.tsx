import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CartProvider, useCart } from "@/context/CartContext";
import type { Product } from "@/data/products";
import CartPage from "@/pages/CartPage";

function Seed() {
  const { addItem } = useCart();
  const product = { id: "hijab-test", name: "Hijab de test", price: 2000, image: "/test-photo.png" } as Product;
  return <button onClick={() => addItem(product)}>Ajouter le hijab de test</button>;
}

test("keeps FCFA totals consistent and removes the promo placeholder", () => {
  render(<MemoryRouter><CartProvider><Seed /><CartPage /></CartProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Ajouter le hijab de test" }));
  expect(screen.getAllByText(/2\s000 FCFA/)).toHaveLength(3);
  expect(screen.queryByText(/code promo/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Augmenter la quantité" }));
  expect(screen.getAllByText(/4\s000 FCFA/)).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Supprimer cet article" }));
  expect(screen.getByText(/votre panier est vide/i)).toBeInTheDocument();
});