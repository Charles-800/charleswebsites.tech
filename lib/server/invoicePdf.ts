import type { ClientInvoice, ClientProject, PublicClientPortalAccount } from './clientPortalStore';

function sanitizePdfText(value: string): string {
  return String(value || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

function formatMoney(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w.slice(0, maxChars);
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w.slice(0, maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function generateInvoicePdfBuffer(params: {
  invoice: ClientInvoice;
  account: PublicClientPortalAccount;
  project?: ClientProject;
}): Buffer {
  const { invoice, account, project } = params;
  const cmds: string[] = [];

  const text = (
    x: number,
    y: number,
    str: string,
    options?: { font?: 'F1' | 'F2' | 'F3'; size?: number; color?: [number, number, number] }
  ) => {
    const font = options?.font || 'F1';
    const size = options?.size || 10;
    const [r, g, b] = options?.color || [0.08, 0.08, 0.08];
    cmds.push(
      `BT /${font} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x} ${y} Tm (${sanitizePdfText(
        str
      )}) Tj ET`
    );
  };

  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    fill?: [number, number, number],
    stroke?: [number, number, number]
  ) => {
    if (fill) {
      cmds.push(`${fill[0].toFixed(3)} ${fill[1].toFixed(3)} ${fill[2].toFixed(3)} rg`);
    }
    if (stroke) {
      cmds.push(`${stroke[0].toFixed(3)} ${stroke[1].toFixed(3)} ${stroke[2].toFixed(3)} RG 0.7 w`);
    }
    const op = fill && stroke ? 'B' : fill ? 'f' : 'S';
    cmds.push(`${x} ${y} ${w} ${h} re ${op}`);
  };

  const line = (x1: number, y1: number, x2: number, y2: number, color: [number, number, number] = [0.9, 0.9, 0.93]) => {
    cmds.push(`${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} RG 0.7 w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Header Dark Band (A4 width 595 x 842)
  rect(0, 740, 595, 102, [0.067, 0.067, 0.067]);
  rect(0, 736, 595, 4, [0.443, 0.216, 0.847]);

  text(44, 800, 'CHARLES WEBSITES', { font: 'F2', size: 18, color: [1, 1, 1] });
  text(44, 782, 'Web Development, E-Commerce & AI Engineering', { font: 'F1', size: 9.5, color: [0.78, 0.78, 0.82] });
  text(44, 766, 'https://charleswebsites.tech  |  info@charleswebsites.tech  |  +254 184 648 538', {
    font: 'F1',
    size: 8.5,
    color: [0.68, 0.68, 0.74],
  });

  text(430, 800, 'INVOICE', { font: 'F2', size: 20, color: [1, 1, 1] });
  text(430, 780, invoice.invoiceNumber, { font: 'F3', size: 10.5, color: [0.769, 0.647, 1] });
  text(430, 764, `STATUS: ${invoice.status.toUpperCase()}`, {
    font: 'F2',
    size: 9.5,
    color:
      invoice.status === 'Paid'
        ? [0.29, 0.87, 0.5]
        : invoice.status === 'Overdue'
        ? [0.98, 0.44, 0.52]
        : [0.99, 0.82, 0.35],
  });

  // Bill To & Invoice Metadata Row
  text(44, 704, 'BILL TO', { font: 'F2', size: 8.5, color: [0.44, 0.44, 0.48] });
  text(44, 688, account.fullName, { font: 'F2', size: 11.5 });
  let leftY = 673;
  if (account.company) {
    text(44, leftY, account.company, { font: 'F1', size: 9.5, color: [0.3, 0.3, 0.35] });
    leftY -= 14;
  }
  text(44, leftY, account.email, { font: 'F1', size: 9.5, color: [0.3, 0.3, 0.35] });
  leftY -= 14;
  text(44, leftY, account.phone, { font: 'F3', size: 9, color: [0.3, 0.3, 0.35] });

  text(340, 704, 'INVOICE DETAILS', { font: 'F2', size: 8.5, color: [0.44, 0.44, 0.48] });
  text(340, 688, `Project: ${project ? `${project.title} (${project.code})` : 'Client Project'}`, {
    font: 'F1',
    size: 9.5,
  });
  text(340, 673, `Issue Date: ${invoice.issueDate}`, { font: 'F3', size: 9.5, color: [0.25, 0.25, 0.3] });
  text(340, 658, `Due Date:   ${invoice.dueDate}`, { font: 'F3', size: 9.5, color: [0.25, 0.25, 0.3] });
  if (invoice.paidAt) {
    text(340, 643, `Paid On:    ${invoice.paidAt.slice(0, 10)}`, { font: 'F3', size: 9.5, color: [0.09, 0.55, 0.28] });
  } else if (invoice.paymentMethod) {
    text(340, 643, `Method: ${invoice.paymentMethod}`, { font: 'F1', size: 9, color: [0.3, 0.3, 0.35] });
  }

  // Line Items Table Header
  let y = 605;
  rect(44, y, 507, 24, [0.968, 0.968, 0.976], [0.91, 0.91, 0.93]);
  text(54, y + 8, 'DESCRIPTION', { font: 'F2', size: 8.5, color: [0.35, 0.35, 0.4] });
  text(335, y + 8, 'QTY', { font: 'F2', size: 8.5, color: [0.35, 0.35, 0.4] });
  text(390, y + 8, 'UNIT PRICE', { font: 'F2', size: 8.5, color: [0.35, 0.35, 0.4] });
  text(480, y + 8, 'AMOUNT', { font: 'F2', size: 8.5, color: [0.35, 0.35, 0.4] });

  y -= 18;
  for (const item of invoice.lineItems) {
    const descLines = wrapText(item.description, 46);
    const rowHeight = Math.max(24, descLines.length * 13 + 10);
    if (y - rowHeight < 170) break;

    descLines.forEach((dl, idx) => {
      text(54, y - idx * 13, dl, { font: idx === 0 ? 'F2' : 'F1', size: 9.5 });
    });
    text(338, y, String(item.quantity), { font: 'F3', size: 9.5 });
    text(385, y, formatMoney(item.unitPrice, invoice.currency), { font: 'F3', size: 9 });
    text(472, y, formatMoney(item.amount, invoice.currency), { font: 'F3', size: 9.5 });

    y -= rowHeight - 6;
    line(44, y, 551, y);
    y -= 14;
  }

  // Summary Block
  const sumY = Math.max(y - 12, 195);
  rect(330, sumY - 64, 221, 78, [0.968, 0.968, 0.976], [0.91, 0.91, 0.93]);
  text(344, sumY - 4, 'Subtotal', { font: 'F1', size: 9.5, color: [0.35, 0.35, 0.4] });
  text(452, sumY - 4, formatMoney(invoice.subtotalAmount, invoice.currency), { font: 'F3', size: 9.5 });

  text(344, sumY - 22, 'Tax / VAT', { font: 'F1', size: 9.5, color: [0.35, 0.35, 0.4] });
  text(452, sumY - 22, formatMoney(invoice.taxAmount, invoice.currency), { font: 'F3', size: 9.5 });

  line(342, sumY - 34, 539, sumY - 34, [0.82, 0.82, 0.86]);
  text(344, sumY - 52, 'Total', { font: 'F2', size: 11 });
  text(442, sumY - 52, formatMoney(invoice.totalAmount, invoice.currency), {
    font: 'F2',
    size: 11,
    color: [0.443, 0.216, 0.847],
  });

  // Notes / Payment Instructions
  const notesY = sumY - 4;
  text(44, notesY, 'NOTES & PAYMENT INSTRUCTIONS', { font: 'F2', size: 8.5, color: [0.44, 0.44, 0.48] });
  const noteLines = wrapText(
    invoice.notes ||
      'Please reference the invoice number on M-Pesa or bank transfer payments. Reach our team inside the Client Portal for billing assistance.',
    48
  );
  noteLines.slice(0, 4).forEach((nl, i) => {
    text(44, notesY - 16 - i * 13, nl, { font: 'F1', size: 9, color: [0.28, 0.28, 0.32] });
  });

  // Footer
  line(44, 62, 551, 62);
  text(44, 44, 'Charles Websites Client Portal  |  Generated securely for ' + account.email, {
    font: 'F1',
    size: 8.5,
    color: [0.45, 0.45, 0.5],
  });
  text(440, 44, 'charleswebsites.tech', { font: 'F2', size: 8.5, color: [0.443, 0.216, 0.847] });

  const streamContent = cmds.join('\n');
  const streamByteLen = Buffer.byteLength(streamContent, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `7 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
