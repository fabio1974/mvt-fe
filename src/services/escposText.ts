/**
 * Lê um recibo ESC/POS gerado pelo servidor e devolve as linhas de texto, com o destaque de cada
 * uma. Serve para imprimir pelo navegador o mesmo recibo que iria para a impressora térmica, sem
 * montar o conteúdo outra vez aqui.
 */

export interface ReceiptLine {
  text: string;
  align: "left" | "center" | "right";
  bold: boolean;
  /** 0 = normal, 1 = altura dupla, 2 = largura e altura duplas */
  size: 0 | 1 | 2;
}

// Metade alta da página de código 860 (português), posições 0x80 a 0xFF.
const CP860_HIGH =
  "ÇüéâãàÁçêÊèÍÔìÃÂÉÀÈôõòÚùÌÕÜ¢£Ù₧ÓáíóúñѪº¿Ò¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";

const ALIGN = ["left", "center", "right"] as const;

export function escposToLines(input: ArrayBuffer | Uint8Array): ReceiptLine[] {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const lines: ReceiptLine[] = [];
  let align: ReceiptLine["align"] = "left";
  let bold = false;
  let size: ReceiptLine["size"] = 0;
  let text = "";
  // o destaque da linha é o que valia quando o primeiro caractere dela foi impresso
  let style: Pick<ReceiptLine, "align" | "bold" | "size"> = { align, bold, size };

  const flush = () => {
    lines.push({ text: text.replace(/\s+$/, ""), ...(text ? style : { align, bold, size }) });
    text = "";
  };

  let i = 0;
  while (i < b.length) {
    const c = b[i];
    if (c === 0x1b) {                                   // ESC
      const op = b[i + 1];
      if (op === 0x40) { align = "left"; bold = false; size = 0; i += 2; }       // ESC @
      else if (op === 0x61) { align = ALIGN[b[i + 2] % 3] ?? "left"; i += 3; }   // ESC a n
      else if (op === 0x45) { bold = (b[i + 2] & 1) === 1; i += 3; }             // ESC E n
      else if (op === 0x64) { if (text) flush(); i += 3; }                       // ESC d n (avança papel)
      else if (op === 0x74 || op === 0x21 || op === 0x4d || op === 0x2d || op === 0x4a || op === 0x47 || op === 0x33) i += 3;
      else i += 2;
    } else if (c === 0x1d) {                            // GS
      const op = b[i + 1];
      if (op === 0x21) {                                // GS ! n
        const n = b[i + 2];
        size = (n & 0xf0) !== 0 ? 2 : (n & 0x0f) !== 0 ? 1 : 0;
        i += 3;
      } else if (op === 0x56) {                         // GS V (corte)
        i += b[i + 2] === 65 || b[i + 2] === 66 ? 4 : 3;
      } else if (op === 0x76 && b[i + 2] === 0x30) {    // GS v 0 (imagem): pula os pontos
        const w = b[i + 4] + b[i + 5] * 256;
        const h = b[i + 6] + b[i + 7] * 256;
        i += 8 + w * h;
      } else if (op === 0x4c || op === 0x57) i += 4;
      else i += 3;
    } else if (c === 0x1c) {                            // FS .
      i += 2;
    } else if (c === 0x10) {                            // DLE EOT n
      i += 3;
    } else if (c === 0x0a) {
      flush();
      i += 1;
    } else {
      if (c >= 0x20) {
        if (!text) style = { align, bold, size };
        text += c < 0x80 ? String.fromCharCode(c) : CP860_HIGH[c - 0x80];
      }
      i += 1;
    }
  }
  if (text) flush();
  // tira as linhas em branco do fim (avanço de papel antes do corte)
  while (lines.length > 0 && lines[lines.length - 1].text === "") lines.pop();
  return lines;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Página pronta para a janela de impressão do navegador, na largura do papel. */
export function receiptHtml(lines: ReceiptLine[], paperWidth: "58mm" | "80mm", title: string): string {
  const body = lines
    .map((l) => {
      const cls = [`a-${l.align}`, l.bold || l.size > 0 ? "b" : "", l.size === 2 ? "big" : ""].filter(Boolean).join(" ");
      return `<div class="${cls}">${l.text ? esc(l.text) : "&nbsp;"}</div>`;
    })
    .join("");
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>` +
    `@page{size:${paperWidth} auto;margin:0}*{margin:0;padding:0;box-sizing:border-box}` +
    `body{font-family:'Courier New',monospace;font-size:${paperWidth === "58mm" ? "8.5pt" : "9pt"};line-height:1.25;` +
    `width:${paperWidth};padding:3mm 2mm;color:#000;background:#fff}` +
    `div{white-space:pre-wrap;word-break:break-word}.a-center{text-align:center}.a-right{text-align:right}` +
    `.b{font-weight:700}.big{font-size:200%;line-height:1.15}` +
    `</style></head><body>${body}</body></html>`
  );
}
