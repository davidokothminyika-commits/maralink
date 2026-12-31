/**
 * Print a subtree in an isolated hidden iframe.
 *
 * Clones the node (stripping `.no-print` controls), copies the page's
 * stylesheets/style tags so Tailwind and app styles apply, waits for images
 * (e.g. the QR data URL), then prints the iframe document. This avoids the
 * blank-page problem of printing a deeply nested node with global CSS.
 */
export async function printElement(element: HTMLElement, title = 'Ticket'): Promise<void> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.dataset.printFrame = 'true';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n');

  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8" /><title>${title}</title>${styles}` +
      `<style>
        @page { margin: 12mm; }
        html, body { background: #ffffff !important; margin: 0; padding: 0; }
        #print-clone { max-width: 820px; margin: 0 auto; }
        .ticket-card { box-shadow: none !important; break-inside: avoid; page-break-inside: avoid; margin-bottom: 16px; }
      </style></head><body><div id="print-clone">${clone.outerHTML}</div></body></html>`,
  );
  doc.close();

  const win = iframe.contentWindow;
  try {
    await Promise.all(
      Array.from(doc.images).map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              }),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    win.focus();
    win.print();
  } catch {
    // Printing is best-effort; the iframe remains available for inspection.
  }

  // Remove the hidden frame after the print dialog has had time to open.
  window.setTimeout(() => iframe.remove(), 60_000);
}
