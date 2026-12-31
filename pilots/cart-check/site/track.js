"use strict";

const byId = id => document.getElementById(id);
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#token=")) location.reload();
});
let token = new URLSearchParams(location.hash.slice(1)).get("token");
// Keep the access secret out of URLs, referrers, persistent storage and shared history.
if (location.hash || location.search) history.replaceState(null, "", location.pathname);

const states = {
  interested: ["Interest registered", "We’ll be in touch about availability. No order has been booked or charged."],
  pending_review: ["Request received", "We’re checking the scope and our availability. We’ll email you before any payment."],
  needs_information: ["More details needed", "Please reply to your Cart Check email with the requested details. Leave out passwords and customer information."],
  awaiting_payment: ["Awaiting payment", "Check your email for a US$119 PayPal invoice. If you’ve already paid, allow time for us to confirm it."],
  paid: ["Payment confirmed", "Your payment is confirmed. We’ll email you when work begins."],
  in_progress: ["Review in progress", "We’re following the product through to the cart. Your private report will appear here when it’s ready."],
  delivered: ["Report delivered", "You can request one round of factual corrections by email within seven days of delivery."],
  completed: ["Review complete", "Your review is complete. Keep a local copy of your report for your records."],
  declined: ["Request declined", "We couldn’t accept this request. Contact us if you’d like to clarify the scope."],
  cancelled: ["Cancelled", "This request is closed. Please don’t pay any previous invoice."],
  refunded: ["Payment refunded", "Your refund has been recorded. Check the original payment method or contact us with your request code."]
};

function show(id) {
  for (const node of document.querySelectorAll(".tracker-card > section")) node.hidden = node.id !== id;
  byId("loading").hidden = true;
  byId("retry").hidden = true;
  byId("track-error").textContent = "";
}

async function post(path, body) {
  const response = await fetch("/api/cart-check/" + path, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error);
    error.status = response.status;
    throw error;
  }
  return data;
}

function renderRequest(request) {
  if (!request.verified) {
    show("check-email");
    return;
  }
  const [title, help] = states[request.status] || ["Status unavailable", "Contact us with your request code for an update."];
  const set = (id, value) => { byId(id).textContent = value; };
  set("current-status", title);
  set("next-action", help);
  set("code", request.code);
  set("variant", request.variant);
  set("product-price", "US$" + request.price);
  set("customer-message", request.customerMessage || "");
  byId("customer-message").hidden = !request.customerMessage;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: request.timeZone, dateStyle: "medium", timeStyle: "long"
  });
  for (const [id, date] of [["deadline", request.dueAt], ["delivery", request.deliveredAt]]) {
    byId(id + "-row").hidden = !date;
    set(id, date ? formatter.format(new Date(date)) : "");
  }
  byId("report-download").hidden = !request.reportAvailable;
  show("request-card");
  byId("current-status").focus({ preventScroll: true });
}

function forget() {
  token = null;
  byId("request-card").replaceChildren();
  show("recovery");
}

async function openRequest(action) {
  const control = byId(action === "view" ? "retry" : action);
  control.disabled = true;
  byId("track-error").textContent = "";
  try {
    const result = await post("track", { action, token });
    if (!token) return;
    if (action === "download") {
      if (typeof result.url !== "string" || !result.url) throw new Error();
      const file = new URL(result.url, location.origin);
      if (file.protocol !== "https:" && file.origin !== location.origin) throw new Error();
      location.assign(file.href);
    } else {
      renderRequest(result);
    }
  } catch (error) {
    if (!token) return;
    byId("loading").hidden = true;
    if ([400, 401, 403, 404, 410].includes(error.status)) {
      forget();
      byId("recovery-title").textContent = "Link unavailable";
      byId("recovery-title").focus();
    } else if (action === "view") {
      byId("retry").hidden = false;
    }
    byId("track-error").textContent = error.status && error.message
      ? error.message : "We couldn’t reach Cart Check. Please try again.";
  } finally {
    control.disabled = false;
  }
}

// Prevent Back from re-opening a request after the customer has left the page.
window.addEventListener("pagehide", () => {
  if (token) forget();
  byId("resend-form").reset();
});
byId("verify").addEventListener("click", () => openRequest("verify"));
byId("retry").addEventListener("click", () => openRequest("view"));
byId("download").addEventListener("click", () => openRequest("download"));
byId("close-request").addEventListener("click", () => {
  forget();
  byId("recovery-title").focus();
});
byId("resend-again").addEventListener("click", () => {
  show("recovery");
  byId("resend-email").focus();
});
byId("resend-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = byId("resend");
  if (button.disabled) return;
  button.disabled = true;
  byId("track-error").textContent = "";
  try {
    await post("resend", {
      email: byId("resend-email").value.trim(),
      code: byId("resend-code").value.trim().toUpperCase()
    });
    byId("resend-form").reset();
    show("resent");
    byId("resent").querySelector("h2").focus();
  } catch (error) {
    byId("track-error").textContent = error.status && error.message
      ? error.message : "We couldn’t reach Cart Check. Please try again.";
  } finally {
    button.disabled = false;
  }
});

if (token && /^[\w-]{43}$/.test(token)) {
  openRequest("view");
} else {
  if (token !== null) byId("recovery-title").textContent = "Link unavailable";
  show("recovery");
}
