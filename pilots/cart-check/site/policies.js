"use strict";

const section = location.pathname.split("/").filter(Boolean).pop();
const page = document.getElementById(section);
if (page?.matches(".policy-content section")) {
  document.title = page.querySelector("h2").textContent + " — Cart Check";
  for (const topic of document.querySelectorAll(".policy-content section")) topic.hidden = topic !== page;
  for (const link of document.querySelectorAll(".policy-index a")) {
    if (link.pathname.endsWith("/" + section)) link.setAttribute("aria-current", "page");
  }
}

if (section === "contact") {
  const unavailable = "Our public contact email is unavailable. If you have a request, reply to your Cart Check email.";
  const note = document.getElementById("contact-note");
  fetch("/api/cart-check/config", { credentials: "omit", cache: "no-store" })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!data?.contact) {
        note.textContent = unavailable;
        return;
      }
      const link = document.getElementById("contact-link");
      link.href = "mailto:" + encodeURIComponent(data.contact).replace("%40", "@");
      link.textContent = data.contact;
      link.hidden = false;
      note.textContent = "Please include your request code if you have one.";
    })
    .catch(() => { note.textContent = unavailable; });
}
