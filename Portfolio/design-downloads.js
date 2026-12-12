(() => {
  "use strict";

  // Larger design documents span several static assets. Fetch them only on request.
  for (const button of document.querySelectorAll("button.design-download")) {
    const status = button.parentElement.querySelector(".download-status");
    const filename = button.querySelector(".download-name").textContent;
    const sizes = button.dataset.sizes.split(",").map(Number);

    button.addEventListener("click", async () => {
      button.disabled = true;
      const parts = [];
      try {
        for (const [index, size] of sizes.entries()) {
          status.textContent = `Preparing PDF… ${index + 1} of ${sizes.length}`;
          const response = await fetch(`${button.dataset.file}-${index}.bin`);
          if (!response.ok) throw new Error("Could not load PDF.");
          const part = await response.blob();
          if (part.size !== size) throw new Error("Incomplete PDF.");
          parts.push(part);
        }

        const pdf = new Blob(parts, { type: "application/pdf" });
        const url = URL.createObjectURL(pdf);
        const link = document.createElement("a");
        link.download = filename;
        link.href = url;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        status.textContent = "";
      } catch {
        status.textContent = "Couldn’t download this PDF. Please try again.";
      } finally {
        button.disabled = false;
      }
    });
  }
})();
