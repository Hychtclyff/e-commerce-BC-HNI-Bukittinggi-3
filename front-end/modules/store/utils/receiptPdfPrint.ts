import type { StoreOrder } from "../types/store.types";

/**
 * Replaces modern CSS color functions (lab, oklab, oklch) unsupported by html2canvas@1.4
 * inside cloned stylesheets and element styles so PDF export never crashes.
 */
function sanitizeClonedDocColors(clonedDoc: Document, rootEl: HTMLElement | null) {
  const colorFnRegex = /(?:oklab|oklch|lab)\([^)]*\)/gi;

  clonedDoc.querySelectorAll("style").forEach((styleTag) => {
    if (styleTag.textContent && colorFnRegex.test(styleTag.textContent)) {
      styleTag.textContent = styleTag.textContent.replace(colorFnRegex, "#111827");
    }
  });

  if (!rootEl) return;
  rootEl.style.color = "#111827";
  rootEl.style.backgroundColor = "#ffffff";

  rootEl.querySelectorAll("*").forEach((el) => {
    const htmlEl = el as HTMLElement;
    const inlineStyle = htmlEl.getAttribute("style") || "";
    if (colorFnRegex.test(inlineStyle)) {
      htmlEl.setAttribute("style", inlineStyle.replace(colorFnRegex, "#111827"));
    }

    const computed = window.getComputedStyle(htmlEl);
    if (
      computed.color.includes("lab") ||
      computed.color.includes("oklch")
    ) {
      htmlEl.style.color = "#111827";
    }
    if (
      computed.borderColor.includes("lab") ||
      computed.borderColor.includes("oklch")
    ) {
      htmlEl.style.borderColor = "#e2e8f0";
    }
    if (
      computed.backgroundColor.includes("lab") ||
      computed.backgroundColor.includes("oklch")
    ) {
      htmlEl.style.backgroundColor = "#ffffff";
    }
  });
}

export async function downloadReceiptElementPdf(
  node: HTMLElement,
  orderNumber: string
): Promise<void> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const markerId = `tijarah-pdf-target-${Date.now()}`;
  const prevId = node.id;
  node.id = markerId;

  try {
    const canvas = await html2canvas(node, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      onclone: (clonedDoc) => {
        const clonedEl = clonedDoc.getElementById(markerId);
        sanitizeClonedDocColors(clonedDoc, clonedEl);
      },
    });

    const imgData = canvas.toDataURL("image/png");
    const pdfWidth = 80;
    const pdfHeight = Math.max(120, Math.round((canvas.height * pdfWidth) / canvas.width));
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [pdfWidth, pdfHeight],
    });
    pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
    pdf.save(`resi-${orderNumber}.pdf`);
  } finally {
    node.id = prevId;
  }
}

export function printReceiptElementInIframe(
  node: HTMLElement,
  orderNumber: string
): boolean {
  if (typeof document === "undefined") return false;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return false;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Resi ${orderNumber}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; color: #0f172a; }
    body {
      margin: 0;
      padding: 8px;
      background: #ffffff;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      line-height: 1.4;
      display: flex;
      justify-content: center;
    }
    .w-full { width: 100%; }
    .max-w-\\[340px\\] { max-width: 340px; width: 100%; }
    .mx-auto { margin-left: auto; margin-right: auto; }
    .bg-white { background: #ffffff; }
    .p-5 { padding: 14px; }
    .border { border: 1px solid #e2e8f0; }
    .border-t { border-top: 1px solid #cbd5e1; }
    .border-b { border-bottom: 1px solid #cbd5e1; }
    .border-y { border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; }
    .border-dashed { border-style: dashed; }
    .rounded-lg { border-radius: 6px; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .text-left { text-align: left; }
    .font-bold { font-weight: 700; }
    .font-black { font-weight: 900; }
    .font-semibold { font-weight: 600; }
    .uppercase { text-transform: uppercase; }
    .flex { display: flex; }
    .flex-col { flex-direction: column; }
    .items-center { align-items: center; }
    .justify-between { justify-content: space-between; }
    .justify-center { justify-content: center; }
    .gap-1 { gap: 4px; }
    .gap-1\\.5 { gap: 6px; }
    .gap-2 { gap: 8px; }
    .space-y-1 > * + * { margin-top: 4px; }
    .space-y-1\\.5 > * + * { margin-top: 6px; }
    .pb-3 { padding-bottom: 10px; }
    .py-2 { padding-top: 6px; padding-bottom: 6px; }
    .py-2\\.5 { padding-top: 8px; padding-bottom: 8px; }
    .pt-2 { padding-top: 6px; }
    .pt-3 { padding-top: 10px; }
    .mb-3 { margin-bottom: 10px; }
    .mt-0\\.5 { margin-top: 2px; }
    .mt-1 { margin-top: 4px; }
    .mt-2 { margin-top: 8px; }
    .mt-3 { margin-top: 10px; }
    .my-2 { margin-top: 6px; margin-bottom: 6px; }
    svg { display: block; margin: 0 auto; }
  </style>
</head>
<body>
  ${node.innerHTML}
</body>
</html>`);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 150);

  return true;
}

export type { StoreOrder };
