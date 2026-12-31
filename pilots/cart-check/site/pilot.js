"use strict";

const find = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);

// Mobile navigation is dismissible without leaving the keyboard.
const menu = find("#menu-button");
function menuOpen(open) {
  menu.setAttribute("aria-expanded", open);
  find("#links").classList.toggle("open", open);
  menu.querySelector("use").setAttribute("href", open ? "#close" : "#menu");
}
menu.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") !== "true";
  menuOpen(open);
  if (open) find("#links a").focus();
});
document.addEventListener("click", event => {
  if (!menu.contains(event.target)) menuOpen(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    menuOpen(false);
    menu.focus();
  }
});
find("header").addEventListener("focusout", event => {
  if (!find("header").contains(event.relatedTarget)) menuOpen(false);
});

// All three widths refer to the fictional shop, independent of the visitor's window.
const widths = all(".tabs button");
const colors = all(".swatches button");
const heights = { 360: 800, 390: 844, 430: 932 };
const bag = find("#bag");
const stage = find(".stage");
const screenBox = find("#screen");
const device = find(".device");
let width = 360;
let adjusted = false;

function sizePhone() {
  const height = heights[width];
  const frame = device.parentElement;
  const showingTour = frame.id === "projection";
  const scale = showingTour
    ? Math.min((frame.clientHeight - 38) / height, (frame.clientWidth - 32) / width)
    : (frame.clientHeight - stage.clientWidth * 0.045) / height;
  if (scale <= 0) return;
  device.style.setProperty("--tap-area", Math.max(44, Math.ceil(26 / scale)) + "px");
  screenBox.style.width = width + "px";
  screenBox.style.height = height + "px";
  screenBox.style.transform = "scale(" + scale + ")";
  device.style.width = width * scale + "px";
  device.style.height = height * scale + "px";
}

function selectColor(button) {
  colors.forEach(color => color.setAttribute("aria-pressed", color === button));
  const name = button.getAttribute("aria-label");
  find("#choice").textContent = find("#selected").textContent = name;
  find("#match-text").textContent = name + " · $38";
  all(".bottle").forEach(img => { img.src = button.querySelector("img").src; });
  find(".photo img").alt = name + " Trail Bottle";
}

function render() {
  const clipped = width === 360 && !adjusted;
  widths.forEach(button => button.setAttribute("aria-pressed", Number(button.textContent) === width));
  stage.classList.toggle("cart-open", !bag.hidden);
  bag.classList.toggle("adjusted", adjusted);
  bag.classList.toggle("clipped", clipped);
  find(".finding").classList.toggle("ok", !clipped);
  find(".finding use").setAttribute("href", clipped ? "#alert" : "#check");
  find("#match-title").textContent = bag.hidden ? "Variant selected" : "Variant matches";
  find("#finding-title").textContent = clipped ? "Clipped subtotal" : "Subtotal visible";
  find("#detail").textContent = clipped ? "Price cut off at 360 px"
    : adjusted ? "12 px inside the edge" : "Full price fits at " + width + " px";
  if (bag.hidden && width !== 360) {
    find("#finding-title").textContent = "Cart preview";
    find("#detail").textContent = "Check the $38 subtotal";
  }
  find("#inspect span").textContent = bag.hidden ? (width === 360 ? "Show issue" : "View cart at " + width + " px")
    : width !== 360 ? "Try 360 px" : adjusted ? "Show original" : "Show adjustment";
  sizePhone();
}

function showBag(open) {
  bag.hidden = !open;
  find("#product").hidden = open;
  find("#stop").textContent = "The demo ends here. No order can be placed.";
  render();
}
function reset() {
  width = 360;
  adjusted = false;
  selectColor(colors[0]);
  showBag(false);
}
colors.forEach(button => button.addEventListener("click", () => selectColor(button)));
widths.forEach(button => button.addEventListener("click", () => {
  width = Number(button.textContent);
  adjusted = false;
  render();
}));
find("#add").addEventListener("click", () => {
  showBag(true);
  find("#back").focus({ preventScroll: true });
});
find("#inspect").addEventListener("click", () => {
  adjusted = width === 360 && !bag.hidden && !adjusted;
  if (!bag.hidden) width = 360;
  showBag(true);
});
find("#checkout").addEventListener("click", () => {
  find("#stop").textContent = "Demo only. Checkout is disabled and your bag is fictional.";
});
for (const button of [find("#back"), find("#remove")]) {
  button.addEventListener("click", () => {
    adjusted = false;
    showBag(false);
    find("#add").focus({ preventScroll: true });
  });
}
find("#reset").addEventListener("click", reset);
new ResizeObserver(sizePhone).observe(find(".arena"));
reset();

// The walkthrough uses the same cart. A modal keeps the transport in view
// even on short landscape screens and returns the visitor to the start button.
const scenes = [
  [360, "Pick a bottle.", "A shopper chooses Paprika. The product page shows $38 for one bottle."],
  [360, "Where’s the price?", "The right edge of the cart cuts through the $38 subtotal. The shopper can’t confirm the total."],
  [390, "A little wider.", "The same cart fits here. The full $38 appears on both the product line and the subtotal."],
  [430, "Still visible.", "On the widest screen, both prices are easy to read. Checking only this size would miss the problem."],
  [360, "The issue returns.", "Back at 360 px, the fixed drawer pushes part of each price and 16 px of the button off screen."],
  [360, "Fit the drawer.", "In this adjusted example the cart fits the screen. Both prices are visible, with 12 px to spare."]
];
const delay = 5000;
const tour = find("#tour");
const projection = find("#projection");
const start = find("#tour-start");
const pause = find("#pause");
const next = find("#next");
const previous = find("#previous");
let scene = 0;
let playing = false;
let timer;
let beforeTour;

function setPlayback(active) {
  clearTimeout(timer);
  playing = active;
  pause.textContent = playing ? "Pause" : "Resume";
  if (playing) timer = setTimeout(advance, delay);
}

function playScene(index, auto) {
  scene = index;
  const [size, title, description] = scenes[index];
  const last = index === scenes.length - 1;
  width = size;
  adjusted = last;
  showBag(index > 0);
  find("#step-count").textContent = (index + 1) + " / " + scenes.length + "   ·   " + size + " px";
  find("#step-title").textContent = title;
  find("#step-description").textContent = description;
  find(".tour-bar span").style.width = ((index + 1) / scenes.length * 100) + "%";
  next.textContent = last ? "Replay" : "Next";
  if (last && document.activeElement === pause) next.focus({ preventScroll: true });
  if (index === 0 && document.activeElement === previous) pause.focus({ preventScroll: true });
  previous.disabled = index === 0;
  pause.hidden = last;
  find("#tour-report").hidden = !last;
  setPlayback(auto && !last);
}

function advance() {
  const restart = scene === scenes.length - 1;
  playScene(restart ? 0 : scene + 1, playing || restart);
}
start.addEventListener("click", () => {
  beforeTour = { width, adjusted, open: !bag.hidden, color: find(".swatches [aria-pressed=true]") };
  selectColor(colors[0]);
  projection.append(device);
  tour.showModal();
  playScene(0, true);
  pause.focus({ preventScroll: true });
});
next.addEventListener("click", advance);
previous.addEventListener("click", () => playScene(scene - 1, false));
pause.addEventListener("click", () => setPlayback(!playing));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && tour.open) setPlayback(false);
});

function endTour() {
  setPlayback(false);
  tour.close();
  find(".arena").insertBefore(device, find(".matched"));
  width = beforeTour.width;
  adjusted = beforeTour.adjusted;
  selectColor(beforeTour.color);
  showBag(beforeTour.open);
  start.focus();
}
tour.addEventListener("cancel", event => {
  event.preventDefault();
  endTour();
});
find("#end").addEventListener("click", endTour);
find("#tour-report").addEventListener("click", () => {
  endTour();
  openReport("finding");
});
new ResizeObserver(() => {
  if (tour.open) sizePhone();
}).observe(projection);

// The web summary shows lossless crops of the same captures used in the PDF.
// Only the 360 px example has an adjusted capture.
const viewer = find("#viewer");
const reader = find(".viewer-body");
const compare = find("#compare");
const views = [
  ["360 × 800 px", "Clipped", "The checkout button extends 16 px past the right edge."],
  ["390 × 844 px", "Visible", "The button ends 14 px inside the right edge."],
  ["430 × 932 px", "Visible", "The button ends 54 px inside the right edge."],
  ["360 × 800 px", "Adjusted", "The button now ends 12 px inside the right edge."]
];
function showCapture(index) {
  const fixed = index === 3;
  const [dimensions, result, measurement] = views[index];
  all(".crop img").forEach((img, i) => { img.hidden = i !== index; });
  all(".comparison-options button").forEach((button, i) => {
    button.setAttribute("aria-pressed", i === index);
  });
  find("#example-label").textContent = dimensions;
  find("#issue-heading em").textContent = fixed ? "fits again." : index === 0 ? "gets cut off." : "fits here.";
  find("#verdict").classList.toggle("issue", index === 0);
  find("#verdict").textContent = result;
  find("#measurement").textContent = measurement;
  compare.setAttribute("aria-pressed", fixed);
  compare.querySelector("span").textContent = fixed ? "Show original 360 px" : "Show adjusted 360 px";
}
all(".comparison-options button").forEach((button, i) => {
  button.addEventListener("click", () => showCapture(i));
});
compare.addEventListener("click", () => showCapture(compare.getAttribute("aria-pressed") === "true" ? 0 : 3));

// Pages 1 and 2 reuse the cover spread. Load evidence pages only on demand.
// The same src attributes work in the static, Next.js and offline versions.
const reportPages = [
  [find(".pages img:last-child"), "Page one. Seven checks at three widths. Both prices are clipped at 360 px and visible at 390 and 430 px."],
  [find(".pages img:first-child"), "Page two. The 388 px drawer extends past the screen. Fit the drawer to its container, including padding, with a 12 px inset."],
  ...Array.from(find("#evidence-pages").content.querySelectorAll("img"), img => [img, img.alt])
];
let pageNumber = 1;
function setZoom(on) {
  reader.classList.toggle("zoomed", on);
  find("#zoom").setAttribute("aria-pressed", on);
  find("#zoom").textContent = on ? "Zoom out" : "Zoom in";
  reader.scrollTo(0, 0);
}
function showPage(number) {
  if (number < 1 || number > reportPages.length) return;
  pageNumber = number;
  const [source, description] = reportPages[number - 1];
  const img = reader.querySelector("img");
  img.src = source.getAttribute("src");
  img.alt = description;
  find("#prev-page").disabled = number === 1;
  find("#next-page").disabled = number === reportPages.length;
  find("#counter").textContent = number + " of " + reportPages.length;
  setZoom(false);
}
function showSection(name) {
  all(".reader-tabs button").forEach(button => {
    const id = button.getAttribute("aria-controls");
    button.setAttribute("aria-pressed", name === id);
    document.getElementById(id).hidden = name !== id;
  });
  if (name === "pages") showPage(1);
  find(".reader-footer").hidden = name === "pages";
  find(".report-scroll").scrollTop = 0;
}
function openReport(name) {
  showCapture(0);
  find("#copy-result").textContent = "";
  find("#fallback-notes").hidden = true;
  showSection(name);
  viewer.showModal();
  find(".reader-tabs [aria-pressed=true]").focus({ preventScroll: true });
}
all("[data-report]").forEach(button => {
  button.addEventListener("click", () => openReport(button.dataset.report || "finding"));
});
all(".reader-tabs button").forEach(button => {
  button.addEventListener("click", () => showSection(button.getAttribute("aria-controls")));
});
find("#copy-notes").addEventListener("click", async () => {
  const notes = [...find("#issue-notes").children].map(el => {
    if (el.tagName === "OL") return [...el.children].map((li, i) => (i + 1) + ". " + li.textContent).join("\n");
    return el.textContent;
  }).join("\n\n");
  const fallback = find("#fallback-notes");
  try {
    await navigator.clipboard.writeText(notes);
    find("#copy-result").textContent = "Issue copied.";
    fallback.hidden = true;
  } catch {
    fallback.value = notes;
    fallback.hidden = false;
    fallback.select();
    find("#copy-result").textContent = "Select Copy on your device.";
  }
});
find("#next-page").addEventListener("click", () => showPage(pageNumber + 1));
find("#prev-page").addEventListener("click", () => showPage(pageNumber - 1));
find("#zoom").addEventListener("click", () => setZoom(!reader.classList.contains("zoomed")));
viewer.addEventListener("keydown", event => {
  if (find("#pages").hidden || reader.classList.contains("zoomed")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    showPage(pageNumber + (event.key === "ArrowLeft" ? -1 : 1));
  }
});
find("[data-privacy]").addEventListener("click", () => find("#privacy").showModal());
all(".dismiss").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));

// The worksheet stays local until an eligible customer explicitly submits it.
(() => {
  const dialog = document.querySelector("#brief");
  const get = selector => dialog.querySelector(selector);
  const fit = get("#fit");
  const steps = [...fit.querySelectorAll("fieldset")];
  const progress = [...fit.querySelectorAll(".fit-progress div span")];
  const next = get("#fit-next");
  const previous = get("#fit-prev");
  const outcome = get("#outcome");
  const draft = get("#draft");
  const status = get("#status");
  const discard = get("#fit-discard");
  const form = get("#request");
  const preview = get("#brief-preview");
  const url = get("#brief-url");
  const variant = get("#brief-variant");
  const price = get("#brief-price");
  const concern = get("#brief-concern");
  const fields = [url, variant, price, concern];
  const snapshot = () => JSON.stringify(fields.map(input => input.value));
  let step = 0;
  let panel = fit;
  let saved = snapshot();
  let session = 0;

  function focusTop(element) {
    dialog.scrollTop = 0;
    element.focus({ preventScroll: true });
  }

  function show(view) {
    panel.hidden = true;
    panel = view;
    panel.hidden = false;
    draft.hidden = true;
    status.textContent = "";
    if (panel !== fit) focusTop(panel.querySelector("h3"));
  }
  function showStep(index) {
    step = index;
    show(fit);
    steps.forEach((element, i) => { element.hidden = i !== step; });
    progress.forEach((bar, i) => bar.classList.toggle("filled", i <= step));
    get("#fit-step").textContent = "Step " + (step + 1) + " of " + steps.length;
    previous.hidden = step === 0;
    next.disabled = !steps[step].querySelector(":checked");
    next.querySelector("span").textContent = step === steps.length - 1 ? "See my result" : "Next";
    focusTop(steps[step].querySelector("legend"));
  }

  function showResult() {
    const [market, permission, scope] = steps.map(group => group.querySelector(":checked").value);
    const reasons = [];
    if (market === "au") reasons.push("Australian stores aren’t included in this US-only pilot.");
    else if (market !== "us") reasons.push("This pilot covers US Shopify stores in English and USD only.");
    if (permission !== "yes") reasons.push("We need written permission for a guest cart test and private screenshots.");
    if (scope === "special") reasons.push("We can check one public, in-stock variant available for a one-time purchase.");
    else if (scope !== "one") reasons.push("We use mobile emulation and stop at the cart. Checkout, payment, code changes and real devices are outside the review.");

    const eligible = reasons.length === 0;
    get("#answer").textContent = eligible ? "This looks like a fit" : "Outside the pilot scope";
    get("#reason").textContent = eligible
      ? "The product page must be accessible from Vietnam."
      : reasons.join(" ");
    form.hidden = !eligible;
    show(outcome);
  }

  function advance() {
    if (next.disabled) return;
    if (step < steps.length - 1) showStep(step + 1);
    else showResult();
  }
  fit.addEventListener("change", () => { next.disabled = false; });
  fit.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target.matches('input[type="radio"]')) {
      event.preventDefault();
      event.target.checked = true;
      next.disabled = false;
      advance();
    }
  });
  next.addEventListener("click", advance);
  previous.addEventListener("click", () => showStep(step - 1));
  get("#edit").addEventListener("click", () => showStep(0));

  // Check the address locally. No DNS lookup or request to the storefront.
  function urlError(text) {
    const invalid = "Enter a full HTTPS link to a product page.";
    if (!/^https:\/\/[^/]/i.test(text) || /[\s\\\u0000-\u001f]/.test(text)) return invalid;
    if (/[?#]/.test(text)) return "Remove the query or fragment, including the ? or # and everything after it.";
    if (/@/.test(text)) return "Remove any login details from this link.";
    let link;
    try { link = new URL(text); } catch { return invalid; }
    const host = link.hostname;
    if (link.port || !/\.[a-z]{2,63}$/i.test(host) ||
        host.split(".").some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
        /(^|\.)(localhost|local|lan|internal|intranet|home|corp|localdomain|test|invalid|onion|arpa|private|nip\.io|sslip\.io)$/i.test(host)) {
      return "Use a public store domain. Local links, IP addresses and custom ports aren’t supported.";
    }
    if (link.pathname === "/") return "Link to the product page instead of the storefront homepage.";
    if (/%|[=<>]|[\u202a-\u202e\u2066-\u2069]|(?:^|[^a-z0-9])(?:api[-_]?key|token|secret|password|session|auth|admin|preview|login|account|checkout|invite|signature|private)(?=$|[^a-z0-9])|(?:shpat|shpca|shppa|shpss|sk_live)_|[a-z0-9]{32,}/i.test(text)) {
      return "Use the plain public product link, free of encoded data, private paths or tokens.";
    }
    return "";
  }

  function textError(value) {
    if (/https?:\/\/|\S+@\S+|(?:\d[\s().+-]*){10}|\b(?:password|passcode|credentials?|secret|token|api[-_ ]?key|bearer)\b|(?:shpat|shpca|shppa|shpss|sk_live)_/i.test(value)) {
      return "Remove links, contact details, account numbers and credentials.";
    }
    return "";
  }

  function showError(field, message) {
    field.setAttribute("aria-invalid", String(Boolean(message)));
    get("#" + field.getAttribute("aria-describedby")).textContent = message;
  }

  fields.forEach(field => field.addEventListener("input", () => showError(field, "")));
  form.addEventListener("submit", event => {
    event.preventDefault();
    const [link, choice, amount, note] = fields.map(field => field.value.trim());
    const dollars = amount.replace(/^(?:US)?\$\s*/i, "");
    const numeric = Number(dollars.replaceAll(",", ""));
    const validPrice = /^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,2})?$/.test(dollars) && numeric > 0;
    showError(url, urlError(link));
    showError(variant, choice ? textError(choice) : "Enter the exact in-stock option to check.");
    showError(price, validPrice ? "" : "Enter a positive USD price, such as 38.50.");
    showError(concern, textError(note));
    const firstError = form.querySelector('[aria-invalid="true"]');
    if (firstError) {
      firstError.focus();
      firstError.scrollIntoView({ block: "center" });
      return;
    }

    const formatted = "US$" + numeric.toFixed(2);
    get("#review-url").textContent = link;
    get("#review-variant").textContent = choice;
    get("#review-price").textContent = formatted;
    get("#review-concern").textContent = note;
    get("#review-concern").parentElement.hidden = !note;
    draft.value = [
      "Cart Check  /  US$119 mobile review request",
      "",
      "Public product URL  " + link,
      "Exact variant  " + choice,
      "Expected price  " + formatted,
      ...(note ? ["Shopper concern  " + note] : []),
      "",
      get("#review-scope").textContent,
      "Please confirm availability and written permission before testing.",
    ].join("\n");
    show(preview);
  });

  get("#brief-edit").addEventListener("click", () => {
    show(outcome);
    url.focus();
  });

  // The standalone demo keeps its original CSP and never calls the API.
  const online = document.querySelector('script[src="/cart-check/pilot.js"]');
  const contact = get("#connect");
  const sendForm = get("#send-request");
  const sendButton = get("#send");
  const requestError = get("#send-error");
  const contactName = get("#brief-name");
  const email = get("#brief-email");
  const authority = get("#brief-authority");
  const agree = get("#brief-agree");
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const nextContact = get("#connect-start");
  let mode = "closed";
  let sending = false;
  let requestId;
  let previousBody;

  function clearConsent() {
    authority.checked = agree.checked = false;
    requestError.textContent = "";
  }

  function setAvailability(state) {
    if (state !== "interest" && state !== "orders") return;
    mode = state;
    const interest = mode === "interest";
    const action = interest ? "Register interest" : "Request a review";
    nextContact.hidden = false;
    nextContact.textContent = get("#connect-title").textContent = sendButton.textContent = action;
    find(".plan [data-brief] span").textContent = action;
    find("header [data-brief] span").textContent = interest ? action : "Request review";
    find("#availability").textContent = interest ? "US pilot · Interest only" : "US pilot · By request";
    find("#plan-info").textContent = interest
      ? "Register your interest to hear when reviews open. This won’t reserve a spot."
      : "We’ll check availability and scope before sending a PayPal invoice.";
    find("#booking-info").textContent = interest
      ? "Orders are closed. You can register your interest at US$119 and confirm your email. We’ll contact you about availability. There’s no payment or delivery date at this stage."
      : "Send a request and verify your email. We confirm scope and availability before sending an invoice. Your two business days start after we confirm your brief and payment.";
    get("#fit-notice").textContent = interest
      ? "Register interest only. Orders are closed."
      : "No charge until you approve and pay an invoice.";
    get("#fit-privacy").textContent = "Leave out private details. You’ll review this brief before sharing it.";
    get("#brief-help").textContent = "Check the details below. Continue to add your email, or save a copy on this device.";
    get("#connect-info").textContent = interest
      ? "We’ll email you about availability. No booking, store check or payment at this step."
      : "We’ll email you a private link to confirm your request. We check availability before invoicing.";
    if (!interest) {
      get("#authority-text").textContent = "I represent this store and authorize private screenshots and adding and removing one unit in up to three guest sessions after payment. This can trigger analytics events or inventory holds.";
    }
  }

  if (online) {
    find("[data-privacy]").hidden = true;
    find(".customer-links").hidden = false;
    fetch("/api/cart-check/config", { cache: "no-store", credentials: "omit" })
      .then(response => response.ok ? response.json() : null)
      .then(config => setAvailability(config?.mode))
      .catch(() => {}); // Keep the local worksheet when intake is unavailable.
  }

  nextContact.addEventListener("click", () => {
    clearConsent();
    get(".summary-variant").textContent = get("#review-variant").textContent + " · " + get("#review-price").textContent;
    get(".summary-url").textContent = get("#review-url").textContent;
    get(".summary-zone").textContent = "Your time zone · " + timeZone;
    show(contact);
  });
  get("#connect-edit").addEventListener("click", () => {
    clearConsent();
    show(preview);
  });
  get("#receipt-done").addEventListener("click", () => dialog.close());

  function lockSend(locked) {
    sending = locked;
    sendForm.setAttribute("aria-busy", String(locked));
    for (const input of sendForm.elements) input.disabled = locked;
    get("#dismiss").disabled = locked;
    sendButton.textContent = locked ? "Sending…" : nextContact.textContent;
  }

  sendForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || mode === "closed" || panel !== contact || !authority.checked || !agree.checked) return;
    if (!contactName.value.trim()) {
      requestError.textContent = "Enter your contact name.";
      contactName.focus();
      return;
    }
    const payload = {
      mode, email: email.value.trim(), name: contactName.value.trim(),
      url: get("#review-url").textContent, variant: get("#review-variant").textContent,
      price: get("#review-price").textContent.slice(3), concern: get("#review-concern").textContent,
      timeZone, market: "us", permission: authority.checked, scope: "one", consent: agree.checked
    };
    requestError.textContent = "";
    lockSend(true);
    const connection = new AbortController();
    const timeout = setTimeout(() => connection.abort(), 20000);
    try {
      // The same details use the same ID after a timeout or connection failure.
      const body = JSON.stringify(payload);
      if (previousBody !== body) {
        requestId = crypto.randomUUID();
        previousBody = body;
      }
      const response = await fetch("/api/cart-check/requests", {
        method: "POST", credentials: "omit", signal: connection.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId })
      });
      const result = await response.json();
      if (response.status !== 202 || result.ok !== true) {
        requestError.textContent = result.error || "We couldn’t accept this request. Please check your details and try again.";
        return;
      }
      saved = snapshot();
      get("#fit-notice").textContent = "Email verification";
      get("#receipt-info").textContent = "Check " + payload.email + " for your confirmation link and request code. If it doesn’t arrive, check spam or submit the same email, product and variant again after 10 minutes.";
      show(get("#receipt"));
    } catch {
      requestError.textContent = "We couldn’t confirm receipt. Check your inbox before trying again.";
    } finally {
      clearTimeout(timeout);
      lockSend(false);
    }
  });

  function closeCheck() {
    if (sending) return;
    if (!discard.hidden) {
      discard.hidden = true;
      panel.hidden = false;
      focusTop(panel === fit ? steps[step].querySelector("legend") : panel.querySelector("h3"));
    } else if (panel !== get("#receipt") && (
      (fields.some(field => field.value.trim()) && snapshot() !== saved) || contactName.value.trim() || email.value.trim()
    )) {
      panel.hidden = true;
      discard.hidden = false;
      focusTop(discard.querySelector("h3"));
    } else {
      dialog.close();
    }
  }
  get("#dismiss").addEventListener("click", closeCheck);
  get("#fit-keep").addEventListener("click", closeCheck);
  get("#fit-clear").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeCheck();
  });
  dialog.addEventListener("close", () => {
    session++;
    fit.querySelectorAll("input").forEach(input => { input.checked = false; });
    form.reset();
    sendForm.reset();
    clearConsent();
    previousBody = requestId = undefined;
    get("#receipt-info").textContent = get(".summary-url").textContent = get(".summary-variant").textContent = "";
    setAvailability(mode);
    fields.forEach(field => showError(field, ""));
    saved = snapshot();
    draft.value = status.textContent = "";
    get("#review-url").textContent = get("#review-variant").textContent = "";
    get("#review-price").textContent = get("#review-concern").textContent = "";
    discard.hidden = true;
    showStep(0);
  });
  all("[data-brief], #report-fit").forEach(button => {
    button.addEventListener("click", () => {
      if (viewer.open) viewer.close();
      dialog.showModal();
      showStep(0);
    });
  });
  get("#copy").addEventListener("click", async () => {
    const text = draft.value;
    const id = session;
    try {
      await navigator.clipboard.writeText(text);
      if (id !== session || preview.hidden || draft.value !== text) return;
      saved = snapshot();
      draft.hidden = true;
      status.textContent = "Brief copied.";
    } catch {
      if (id !== session || preview.hidden || draft.value !== text) return;
      draft.hidden = false;
      draft.focus();
      draft.select();
      status.textContent = "Use your device’s Copy command to copy the selected text.";
    }
  });
  get("#save").addEventListener("click", () => {
    const blob = new Blob([draft.value], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "cart-check-brief.txt";
    link.click();
    saved = snapshot();
    status.textContent = "Download requested. Check your downloads before closing.";
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
})();
