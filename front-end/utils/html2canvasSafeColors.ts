/**
 * Utilitas sanitasi warna CSS modern (lab, oklab, oklch, lch, color-mix)
 * agar html2canvas@1.4 tidak gagal saat merender PDF di Tailwind v4 / HeroUI v3.
 */

const UNSUPPORTED_COLOR_FN_REGEX =
  /(?:oklab|oklch|lab|lch|color-mix)\((?:[^()]+|\((?:[^()]+|\([^()]*\))*\))*\)/gi;

export function containsUnsupportedColorFn(value: string | null | undefined): boolean {
  if (!value) return false;
  return /(?:oklab|oklch|lab|lch|color-mix)\(/i.test(value);
}

export function stripUnsupportedColorFns(cssText: string, fallbackColor = "#111827"): string {
  if (!cssText) return "";
  return cssText.replace(UNSUPPORTED_COLOR_FN_REGEX, fallbackColor);
}

function toSafeCssColor(rawColor: string, fallback: string): string {
  if (!rawColor || !containsUnsupportedColorFn(rawColor)) return rawColor;
  if (typeof document === "undefined") return fallback;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = rawColor;
    const resolved = ctx.fillStyle;
    if (resolved && !containsUnsupportedColorFn(resolved)) {
      return resolved;
    }
  } catch {
    // fallback if browser cannot resolve
  }
  return fallback;
}

export function sanitizeClonedDocForHtml2Canvas(
  clonedDoc: Document,
  rootEl: HTMLElement | null
): void {
  // 1. Inline & sanitasi semua same-origin stylesheets (<link rel="stylesheet">) lalu hapus <link>
  //    karena html2canvas@1.4 membaca ulang stylesheet yang memuat lab()/oklch() dari Tailwind v4.
  try {
    const sanitizedRules: string[] = [];
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          const text = rule.cssText || "";
          sanitizedRules.push(
            containsUnsupportedColorFn(text) ? stripUnsupportedColorFns(text, "#374151") : text
          );
        }
      } catch {
        // Abaikan cross-origin stylesheet (mis. Google Fonts)
      }
    }

    if (sanitizedRules.length > 0) {
      clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((link) => link.remove());
      const safeStyle = clonedDoc.createElement("style");
      safeStyle.setAttribute("data-html2canvas-safe", "true");
      safeStyle.textContent = sanitizedRules.join("\n");
      clonedDoc.head.appendChild(safeStyle);
    }
  } catch {
    // Abaikan jika gagal membaca styleSheets
  }

  // 2. Sanitasi semua tag <style> di clonedDoc
  clonedDoc.querySelectorAll("style").forEach((styleTag) => {
    if (styleTag.textContent && containsUnsupportedColorFn(styleTag.textContent)) {
      styleTag.textContent = stripUnsupportedColorFns(styleTag.textContent, "#374151");
    }
  });

  if (!rootEl) return;
  rootEl.style.color = "#111827";
  rootEl.style.backgroundColor = "#ffffff";

  // 3. Sanitasi inline & computed style pada seluruh elemen target
  const elements = [rootEl, ...Array.from(rootEl.querySelectorAll("*"))];
  const view = clonedDoc.defaultView || window;

  for (const el of elements) {
    const htmlEl = el as HTMLElement;
    const inlineStyle = htmlEl.getAttribute("style") || "";
    if (containsUnsupportedColorFn(inlineStyle)) {
      htmlEl.setAttribute("style", stripUnsupportedColorFns(inlineStyle, "#111827"));
    }

    const computed = view.getComputedStyle(htmlEl);
    if (containsUnsupportedColorFn(computed.color)) {
      htmlEl.style.color = toSafeCssColor(computed.color, "#111827");
    }
    if (containsUnsupportedColorFn(computed.backgroundColor)) {
      htmlEl.style.backgroundColor = toSafeCssColor(computed.backgroundColor, "#ffffff");
    }
    if (containsUnsupportedColorFn(computed.borderColor)) {
      htmlEl.style.borderColor = toSafeCssColor(computed.borderColor, "#e5e7eb");
    }
    if (containsUnsupportedColorFn(computed.outlineColor)) {
      htmlEl.style.outlineColor = toSafeCssColor(computed.outlineColor, "#e5e7eb");
    }
    if (containsUnsupportedColorFn(computed.boxShadow)) {
      htmlEl.style.boxShadow = "none";
    }
    if (containsUnsupportedColorFn(computed.backgroundImage)) {
      htmlEl.style.backgroundImage = "none";
    }
  }
}
