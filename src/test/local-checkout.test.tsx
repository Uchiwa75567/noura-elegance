import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Product } from "@/data/products";

test("delivery form sends the item identifiers and displays only a real receipt", async () => {
  vi.stubEnv("VITE_LOCAL_CHECKOUT_URL", "http://127.0.0.1:3001");
  let fetchOrder = vi.fn();
  vi.stubGlobal("fetch", fetchOrder);
  try {
    const { LocalCheckoutForm, localCheckoutEnabled } = await import("@/components/LocalCheckoutForm");
    expect(localCheckoutEnabled).toBe(true);
    const onSuccess = vi.fn();
    const product = { id: "hijab-test", name: "Hijab test", price: 2000, image: "/test.png" } as Product;
    render(<LocalCheckoutForm items={[{ product, quantity: 2 }]} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Client Test" } });
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "+221770000000" } });
    fireEvent.change(screen.getByLabelText("Mode de réception"), { target: { value: "delivery" } });
    fireEvent.change(screen.getByLabelText("Adresse de livraison"), { target: { value: "Adresse fictive de test" } });
    fireEvent.change(screen.getByLabelText("Mode de paiement"), { target: { value: "mobile_money" } });
    const receipt = { id: "550e8400-e29b-41d4-a716-446655440000", subtotalFcfa: 4000, totalFcfa: null, status: "pending_confirmation" };
    fetchOrder.mockRejectedValueOnce(new Error("Offline"));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande de commande" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Aucune confirmation");
    expect(onSuccess).not.toHaveBeenCalled();
    fetchOrder.mockResolvedValueOnce(new Response(JSON.stringify(receipt), { status: 201 }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande de commande" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(receipt));
    const [[url, first], [, second]] = fetchOrder.mock.calls;
    expect(url).toBe("http://127.0.0.1:3001/api/v1/orders");
    const payload = JSON.parse(first.body);
    expect(payload).toMatchObject({ fulfillment: "delivery", payment: "mobile_money", items: [{ id: "hijab-test", quantity: 2 }] });
    expect(payload).not.toHaveProperty("totalFcfa");
    expect(JSON.parse(second.body).requestId).toBe(payload.requestId);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
