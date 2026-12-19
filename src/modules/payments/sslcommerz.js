import { env } from "../../config/env.js";
import { ApiError } from "../../utils/http.js";

export async function createSession({ transactionId, amount, order, user }) {
  const { storeId, password, baseUrl } = env.sslcz;
  if (!storeId || !password) throw new ApiError(503, "Online payment is not configured yet");

  const callback = (name) => `${env.serverUrl}/api/v1/payments/${name}`;
  const { shippingAddress: ship } = order;
  const body = new URLSearchParams({
    store_id: storeId,
    store_passwd: password,
    total_amount: amount.toFixed(2),
    currency: "BDT",
    tran_id: transactionId,
    success_url: callback("success"),
    fail_url: callback("fail"),
    cancel_url: callback("cancel"),
    ipn_url: callback("ipn"),
    cus_name: ship.name,
    cus_email: user.email,
    cus_phone: ship.phone,
    cus_add1: ship.address,
    cus_city: ship.city,
    cus_country: "Bangladesh",
    shipping_method: "NO",
    product_name: order.listingTitle.slice(0, 100),
    product_category: "Pre-owned",
    product_profile: "general",
  });

  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, { method: "POST", body });
  const data = await response.json().catch(() => ({}));
  if (!data.GatewayPageURL) {
    console.error("SSLCommerz init failed:", data.failedreason || response.status);
    throw new ApiError(502, "The payment gateway did not respond. Please try again.");
  }
  return data.GatewayPageURL;
}

export async function validatePayment(valId) {
  const { storeId, password, baseUrl } = env.sslcz;
  const query = new URLSearchParams({ val_id: valId, store_id: storeId, store_passwd: password, format: "json" });
  const response = await fetch(`${baseUrl}/validator/api/validationserverAPI.php?${query}`);
  return response.json();
}
