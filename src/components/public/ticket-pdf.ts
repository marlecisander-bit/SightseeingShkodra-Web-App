const encoder = new TextEncoder();

/** Build a single-page PDF around a high-resolution browser-rendered ticket. */
function ticketPdf(image: ArrayBuffer, width: number, height: number, map?: { url: string; top: number; height: number }) {
  const pageWidth = 360;
  const scale = pageWidth / width;
  const pageHeight = Math.round(height * scale);
  const paint = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Ticket Do Q\n`;
  const link = map && /^https:\/\//i.test(map.url) ? encodeURI(map.url).replace(/[()\\]/g, character => `%${character.charCodeAt(0).toString(16)}`) : undefined;
  const parts: BlobPart[] = [];
  const offsets = [0];
  let offset = 0;
  function write(value: string | ArrayBuffer) {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    parts.push(bytes);
    offset += bytes.byteLength;
  }
  function object(id: number, ...body: (string | ArrayBuffer)[]) {
    offsets[id] = offset;
    write(`${id} 0 obj\n`);
    body.forEach(write);
    write("\nendobj\n");
  }
  write("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Ticket 4 0 R >> >> /Contents 5 0 R${link ? " /Annots [6 0 R]" : ""} >>`);
  object(4, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.byteLength} >>\nstream\n`, image, "\nendstream");
  object(5, `<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
  if (link && map) {
    const bottom = pageHeight - Math.round((map.top + map.height) * scale);
    const top = pageHeight - Math.round(map.top * scale);
    object(6, `<< /Type /Annot /Subtype /Link /Rect [18 ${bottom} ${pageWidth - 18} ${top}] /Border [0 0 0] /A << /S /URI /URI (${link}) >> >>`);
  }
  const xref = offset;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  offsets.slice(1).forEach(value => write(`${String(value).padStart(10, "0")} 00000 n \n`));
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

export async function downloadTicketPdf(ticket: HTMLElement) {
  const width = 900;
  const margin = 48;
  const contentWidth = width - 2 * margin;
  const text = (selector: string) => ticket.querySelector(selector)?.textContent?.trim() ?? "";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 2200;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Ticket rendering is unavailable");

  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, canvas.height);
  context.textBaseline = "top";
  let y = margin;
  function line(value: string, size: number, weight = 400, color = "#202330", centered = false) {
    if (!value) return;
    context!.font = `${weight} ${size}px sans-serif`;
    context!.fillStyle = color;
    context!.textAlign = centered ? "center" : "left";
    const x = centered ? width / 2 : margin;
    const lines = [];
    let remaining = Array.from(value.replace(/\s+/g, " ").trim());
    while (remaining.length) {
      let end = remaining.length;
      while (end > 1 && context!.measureText(remaining.slice(0, end).join("")).width > contentWidth) end--;
      if (end < remaining.length) {
        const space = remaining.slice(0, end).lastIndexOf(" ");
        if (space > 0) end = space;
      }
      lines.push(remaining.slice(0, end).join(""));
      remaining = remaining.slice(end);
      if (remaining[0] === " ") remaining.shift();
    }
    for (const row of lines) {
      context!.fillText(row, x, y);
      y += Math.ceil(size * 1.24);
    }
  }

  line("SIGHTSEEING SHKODRA", 30, 700, "#B91546", true);
  y += 12;
  context.fillStyle = "#126443";
  context.beginPath();
  context.arc(width / 2, y + 27, 27, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#fff";
  context.lineWidth = 5;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(width / 2 - 12, y + 27);
  context.lineTo(width / 2 - 3, y + 36);
  context.lineTo(width / 2 + 14, y + 18);
  context.stroke();
  y += 64;
  const title = text(".p-boarding-pass-tour");
  const name = text(".p-boarding-pass-name");
  line(name, 40, 700, "#202330", true);
  line(title, 27, 500, "#202330", true);
  line(text(".p-boarding-pass-preview"), 25, 700, "#B91546", true);
  y += 21;

  for (const departure of ticket.querySelectorAll(".p-boarding-pass-departure")) {
    const [date, time] = Array.from(departure.querySelectorAll("strong"), node => node.textContent?.trim() ?? "");
    line(date, 36, 700, "#202330", true);
    line(time ? `${time} · Shkodra time` : "", 33, 700, "#B91546", true);
  }

  const qr = ticket.querySelector<SVGSVGElement>(":scope > svg");
  const path = qr?.querySelector("path")?.getAttribute("d");
  if (qr && path && qr.viewBox.baseVal.width > 0) {
    const cells = qr.viewBox.baseVal.width;
    const step = Math.floor(310 / cells);
    const side = step * cells;
    context.save();
    context.translate(Math.floor((width - side) / 2), y);
    context.scale(step, step);
    context.fillStyle = "#000";
    context.fill(new Path2D(path));
    context.restore();
    y += side + 8;
  }
  line(text(".p-boarding-pass-reference span"), 25, 400, "#202330", true);
  const reference = text(".p-boarding-pass-reference strong");
  line(reference, 34, 700, "#202330", true);
  y += 25;

  let map;
  for (const row of ticket.querySelectorAll(".p-boarding-pass-facts > div")) {
    const label = row.querySelector("dt")?.textContent ?? "";
    const details = row.querySelector("dd");
    if (!details) continue;
    const value = Array.from(details.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent?.trim() ?? "").join(" ");
    line(label.toUpperCase(), 22, 700, "#626875");
    line(value, 31, 700);
    const link = details.querySelector<HTMLAnchorElement>("a[href]");
    if (link) {
      const top = y;
      line("Open in Google Maps", 26, 650, "#B91546");
      map = { url: link.href, top, height: y - top };
    }
    line(details.querySelector("small")?.textContent ?? "", 26);
    y += 13;
  }

  const page = document.createElement("canvas");
  page.width = width;
  page.height = y + margin;
  const pageContext = page.getContext("2d");
  if (!pageContext || page.height > canvas.height) throw new Error("The ticket could not be rendered");
  pageContext.drawImage(canvas, 0, 0);
  const jpeg = await new Promise<Blob>((resolve, reject) => {
    page.toBlob(blob => blob ? resolve(blob) : reject(new Error("The ticket could not be saved")), "image/jpeg", 0.96);
  });
  const pdf = ticketPdf(await jpeg.arrayBuffer(), width, page.height, map);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Sightseeing-Shkodra-${reference.replace(/[^\w-]/g, "-") || "ticket"}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
