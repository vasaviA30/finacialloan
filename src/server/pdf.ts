/**
 * Minimal Standards-Compliant PDF 1.4 Generator (Zero External Dependencies)
 * ------------------------------------------------------------------------
 * Generates crisp, valid downloadable PDF documents for loan agreements,
 * repayment receipts, synthetic sample documents, and audit summaries.
 */

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(line: string, maxChars = 84): string[] {
  if (line.length <= maxChars) return [line];
  const words = line.split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars) {
      if (current) out.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) out.push(current.trim());
  return out;
}

export function generateSimplePdf(params: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; lines: string[] }>;
  footer?: string;
}): Buffer {
  const commands: string[] = [];
  // Navy header bar
  commands.push('0.043 0.114 0.224 rg');
  commands.push('40 735 515 68 re f');
  // Gold thin accent rule beneath header
  commands.push('0.784 0.588 0.180 rg');
  commands.push('40 732 515 3 re f');

  // Header text
  commands.push('1 1 1 rg');
  commands.push('BT /F2 17 Tf 56 773 Td (' + escapePdfText('TRUSTLEND  |  ' + params.title) + ') Tj ET');
  commands.push('0.82 0.89 0.96 rg');
  commands.push('BT /F1 10 Tf 56 752 Td (' + escapePdfText(params.subtitle) + ') Tj ET');

  let y = 706;
  for (const sec of params.sections) {
    if (y < 95) break;
    commands.push('0.051 0.463 0.431 rg');
    commands.push(`BT /F2 11 Tf 44 ${y} Td (${escapePdfText(sec.heading)}) Tj ET`);
    y -= 6;
    commands.push('0.84 0.87 0.91 RG 0.6 w 44 ' + y + ' m 551 ' + y + ' l S');
    y -= 15;
    commands.push('0.09 0.14 0.22 rg');
    for (const rawLine of sec.lines) {
      for (const line of wrapLine(rawLine, 88)) {
        if (y < 76) break;
        commands.push(`BT /F1 9.5 Tf 44 ${y} Td (${escapePdfText(line)}) Tj ET`);
        y -= 13.5;
      }
    }
    y -= 10;
  }

  // Footer
  commands.push('0.84 0.87 0.91 RG 0.6 w 44 58 m 551 58 l S');
  commands.push('0.38 0.45 0.54 rg');
  const footerText =
    params.footer ??
    'TrustLend | Dept. of CSE, Lakireddy Bali Reddy College of Engineering | Simulated Demonstration Document';
  commands.push(`BT /F1 8 Tf 44 43 Td (${escapePdfText(footerText)}) Tj ET`);
  commands.push(`BT /F1 8 Tf 440 43 Td (${escapePdfText('Generated: ' + new Date().toISOString().slice(0, 10))}) Tj ET`);

  const streamContent = commands.join('\n');
  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj',
    `6 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >> stream\n${streamContent}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
