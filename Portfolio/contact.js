(() => {
  "use strict";

  const form = document.getElementById("contact-form");
  const button = form.querySelector("button[type=submit]");
  const status = document.getElementById("contact-status");
  const fields = [...form.querySelectorAll(".contact-field input, .contact-field textarea")];
  const requiredFields = fields.filter((field) => field.required);
  const email = form.elements.namedItem("email");
  const emailHint = document.getElementById("contact-email-hint");
  const useSuggestion = document.getElementById("contact-use-suggestion");
  const missingMessages = {
    firstName: "Enter your first name.",
    email: "Enter your email address.",
    message: "Write a message before sending.",
  };
  const domainSuggestions = new Map([
    ["gmail.co", "gmail.com"],
    ["gmail.con", "gmail.com"],
    ["gmail.cmo", "gmail.com"],
    ["gmial.com", "gmail.com"],
    ["gamil.com", "gmail.com"],
    ["homtail.com", "hotmail.com"],
    ["hotmial.com", "hotmail.com"],
    ["outlok.com", "outlook.com"],
    ["yahoo.con", "yahoo.com"],
  ]);
  let suggestedAddress = "";
  const endpoint = new URL(form.action);
  endpoint.pathname = "/ajax" + endpoint.pathname;

  function validateField(field) {
    let message = "";
    if (!field.value.trim()) message = missingMessages[field.name];
    else if (field.validity.typeMismatch) message = "Enter an email address, like name@example.com.";

    const error = document.getElementById(field.id + "-error");
    if (error.textContent !== message) error.textContent = message;
    if (message) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    return !message;
  }

  function setSuggestion(address) {
    if (address === suggestedAddress) return false;
    suggestedAddress = address;
    emailHint.textContent = address ? "Did you mean " + address + "?" : "";
    useSuggestion.hidden = !address;
    return Boolean(address);
  }

  function checkEmailSpelling() {
    const value = email.value.trim();
    const at = value.lastIndexOf("@");
    const domain = domainSuggestions.get(value.slice(at + 1).toLowerCase());
    const suggest = at > 0 && email.validity.valid && domain;
    return setSuggestion(suggest ? value.slice(0, at + 1) + domain : "");
  }

  for (const field of requiredFields) {
    field.addEventListener("blur", (event) => {
      // A new inline message could move the submit button between pointerdown and click.
      if (event.relatedTarget === button) return;
      validateField(field);
      if (field === email) checkEmailSpelling();
    });
  }
  email.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && !event.shiftKey) checkEmailSpelling();
  });
  useSuggestion.addEventListener("click", () => {
    email.value = suggestedAddress;
    email.dispatchEvent(new Event("input", { bubbles: true }));
    email.focus();
  });
  form.addEventListener("input", (event) => {
    status.textContent = "";
    if (event.target === email) setSuggestion("");
    if (event.target.hasAttribute("aria-invalid")) validateField(event.target);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    for (const field of fields) {
      field.value = field.value.trim();
    }
    const invalidFields = requiredFields.filter((field) => !validateField(field));
    const newSuggestion = checkEmailSpelling();
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }
    // Give visitors submitting directly from the email field a chance to see the suggestion.
    if (newSuggestion) {
      emailHint.textContent += " To keep your entry, select Send message again.";
      email.focus();
      return;
    }

    const data = new FormData(form);
    const subject = data.get("subject");
    if (subject) data.set("_subject", "Portfolio enquiry — " + subject);
    button.disabled = true;
    useSuggestion.disabled = true;
    for (const field of fields) field.readOnly = true;
    status.textContent = "Sending your message…";
    const controller = new AbortController();
    const waitingTimer = setTimeout(() => {
      status.textContent = "Still sending… Please keep this page open.";
    }, 15000);
    const timeout = setTimeout(() => controller.abort(), 110000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: data,
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || String(result.success) !== "true") {
        throw new Error("Submission was not accepted.");
      }
      form.reset();
      setSuggestion("");
      status.textContent = "Thanks for getting in touch! Your message has been submitted.";
    } catch {
      status.textContent = "Your submission could not be confirmed. Please try again or use the email address below.";
    } finally {
      clearTimeout(waitingTimer);
      clearTimeout(timeout);
      for (const field of fields) field.readOnly = false;
      button.disabled = false;
      useSuggestion.disabled = false;
    }
  });
  // Keep native required/type=email validation when JavaScript is unavailable.
  form.noValidate = true;
})();
