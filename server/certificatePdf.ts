import PDFDocument from 'pdfkit';
import type { BuiltCertificate } from '../src/utils/certificates.ts';

function drawCornerFlourish(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  flipX: number,
  flipY: number
): void {
  doc.save();
  doc.translate(x, y);
  doc.scale(flipX, flipY);

  // Subtle gold corner bracket and scroll motif
  doc.strokeColor('#B8925A').lineWidth(1.4);
  doc.moveTo(0, 44).lineTo(0, 0).lineTo(44, 0).stroke();

  doc.strokeColor('#CEAD74').lineWidth(0.9);
  doc.moveTo(7, 36).lineTo(7, 7).lineTo(36, 7).stroke();

  // Small ornate diamond + curls
  doc.fillColor('#C29B59');
  doc.moveTo(14, 14).lineTo(18, 10).lineTo(22, 14).lineTo(18, 18).closePath().fill();

  doc.strokeColor('#B8925A').lineWidth(1);
  doc
    .moveTo(7, 26)
    .bezierCurveTo(18, 26, 20, 18, 26, 18)
    .stroke();
  doc
    .moveTo(26, 7)
    .bezierCurveTo(26, 18, 18, 20, 18, 26)
    .stroke();

  doc.restore();
}

function drawDualHeartsLogo(doc: PDFKit.PDFDocument, cx: number, cy: number): void {
  doc.save();
  doc.translate(cx - 28, cy - 22);
  doc.scale(0.6, 0.6);

  // Back pink heart
  doc
    .path(
      'M29 66C14 55 6 43 6 29C6 18 14.5 10 25 10C31.5 10 37 13.5 40 19C43 13.5 48.5 10 55 10C65.5 10 74 18 74 29C74 43 66 55 51 66L40 73L29 66Z'
    )
    .fillAndStroke('#F49CB2', '#6E3238');

  // Front crimson heart
  doc
    .lineWidth(3)
    .path(
      'M51 63C40 54 34 45 34 34C34 25.5 40.5 19.5 48.5 19.5C53.5 19.5 58 22 60.5 26.5C63 22 67.5 19.5 72.5 19.5C80.5 19.5 87 25.5 87 34C87 45 81 54 70 63L60.5 69L51 63Z'
    )
    .fillAndStroke('#C82834', '#6E1E24');

  doc.restore();
}

function drawGoldSeal(doc: PDFKit.PDFDocument, cx: number, cy: number): void {
  doc.save();
  const teeth = 28;
  const outerR = 31;
  const innerR = 27.5;

  // Scalloped starburst edge
  doc.moveTo(cx + outerR, cy);
  for (let i = 1; i <= teeth * 2; i += 1) {
    const angle = (i * Math.PI) / teeth;
    const r = i % 2 === 0 ? outerR : innerR;
    doc.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  doc.closePath().fillAndStroke('#C9A14A', '#9A742B');

  // Concentric embossed rings
  doc.circle(cx, cy, 24).fillAndStroke('#DDBB6E', '#A88234');
  doc.lineWidth(0.9).circle(cx, cy, 19.5).stroke('#9A742B');
  doc.lineWidth(0.6).circle(cx, cy, 16.5).stroke('#F3DFAA');

  doc
    .font('Times-Bold')
    .fontSize(6.5)
    .fillColor('#5C4014')
    .text('OFFICIAL', cx - 22, cy - 8, { width: 44, align: 'center', lineBreak: false });
  doc
    .font('Times-Bold')
    .fontSize(7.5)
    .fillColor('#4D3410')
    .text('SEAL', cx - 22, cy - 0.5, { width: 44, align: 'center', lineBreak: false });
  doc
    .font('Times-Italic')
    .fontSize(5.5)
    .fillColor('#5C4014')
    .text('AHU Health', cx - 22, cy + 7.5, { width: 44, align: 'center', lineBreak: false });

  doc.restore();
}

function drawPdSignature(doc: PDFKit.PDFDocument, x: number, y: number): void {
  doc.save();
  doc.translate(x, y);
  doc.strokeColor('#231815').lineWidth(2.1).lineCap('round').lineJoin('round');

  // Stylized cursive "P"
  doc.moveTo(10, 30).bezierCurveTo(13, 18, 17, 7, 19, 2).stroke();
  doc
    .moveTo(4, 11)
    .bezierCurveTo(14, 1, 35, 1, 34, 11)
    .bezierCurveTo(33, 18, 22, 20, 14, 18)
    .stroke();
  // Period after P
  doc.circle(32, 27, 1.4).fill('#231815');

  // Stylized cursive "D"
  doc.moveTo(46, 30).bezierCurveTo(49, 17, 53, 8, 56, 3).stroke();
  doc
    .moveTo(41, 10)
    .bezierCurveTo(54, 1, 74, 2, 73, 14)
    .bezierCurveTo(72, 26, 56, 31, 41, 29)
    .stroke();
  // Period after D
  doc.circle(78, 27, 1.4).fill('#231815');

  doc.restore();
}

function formatNumericIssueDate(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  }
  return trimmed;
}

export function buildCertificatePdfBuffer(cert: BuiltCertificate): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'LETTER',
        layout: 'landscape',
        margin: 0,
        info: {
          Title: `${cert.badgeTitle} — ${cert.primaryRecipient}`,
          Author: 'All Hearts United for Health',
          Subject: cert.badgeTitle,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = 792;
      const H = 612;

      // Parchment outer background
      doc.rect(0, 0, W, H).fill('#EFE3CF');

      // Subtle warm top-left & bottom-right corner washes
      doc.save();
      doc.opacity(0.28).fillColor('#DEC79E');
      doc.moveTo(0, 0).lineTo(220, 0).lineTo(0, 180).closePath().fill();
      doc.moveTo(W, H).lineTo(W - 220, H).lineTo(W, H - 180).closePath().fill();
      doc.restore();

      // Main certificate inner sheet
      doc.rect(28, 28, W - 56, H - 56).fill('#F9F3E7');

      // Double gold borders
      doc.strokeColor('#B8925A').lineWidth(2.4).rect(28, 28, W - 56, H - 56).stroke();
      doc.strokeColor('#D4B47C').lineWidth(1).rect(38, 38, W - 76, H - 76).stroke();

      // Ornate gold corner flourishes
      drawCornerFlourish(doc, 46, 46, 1, 1);
      drawCornerFlourish(doc, W - 46, 46, -1, 1);
      drawCornerFlourish(doc, 46, H - 46, 1, -1);
      drawCornerFlourish(doc, W - 46, H - 46, -1, -1);

      // Brand mark (dual hearts)
      drawDualHeartsLogo(doc, W / 2, 108);

      // Organization title
      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#5B3E2B')
        .text((cert.organizationName || 'ALL HEARTS UNITED FOR HEALTH').toUpperCase(), 80, 146, {
          width: W - 160,
          align: 'center',
          characterSpacing: 2.2,
        });

      // Certificate main heading
      doc
        .font('Times-Bold')
        .fontSize(36)
        .fillColor('#2E1A10')
        .text(cert.badgeTitle, 80, 174, {
          width: W - 160,
          align: 'center',
        });

      // Delicate gold rule divider
      doc
        .strokeColor('#C49E62')
        .lineWidth(1.2)
        .moveTo(W / 2 - 75, 224)
        .lineTo(W / 2 + 75, 224)
        .stroke();

      // Lead-in text
      doc
        .font('Times-Italic')
        .fontSize(15)
        .fillColor('#5E4432')
        .text(cert.leadIn.replace(/:$/, ''), 80, 240, {
          width: W - 160,
          align: 'center',
        });

      // Recipient name (scaled slightly if very long)
      const recipient = cert.primaryRecipient || 'Official Volunteer';
      const nameSize = recipient.length > 34 ? 28 : recipient.length > 24 ? 34 : 40;
      doc
        .font('Times-Bold')
        .fontSize(nameSize)
        .fillColor('#422516')
        .text(recipient, 80, 268, {
          width: W - 160,
          align: 'center',
        });

      // Underline beneath name
      doc
        .strokeColor('#9E7A47')
        .lineWidth(1.2)
        .moveTo(W / 2 - 190, 322)
        .lineTo(W / 2 + 190, 322)
        .stroke();

      // Optional chapter leader line
      let bodyY = 342;
      if (cert.leaderName) {
        doc
          .font('Times-Italic')
          .fontSize(12.5)
          .fillColor('#6D4C37')
          .text(
            `${cert.leaderEyebrow || 'Founder & Chapter President:'} ${cert.leaderName}`,
            96,
            bodyY,
            { width: W - 192, align: 'center' }
          );
        bodyY += 24;
      }

      // Main body message
      doc
        .font('Times-Roman')
        .fontSize(14.5)
        .fillColor('#382216')
        .text(cert.bodyText, 110, bodyY, {
          width: W - 220,
          align: 'center',
          lineGap: 3,
        });

      if (cert.secondaryText) {
        doc
          .font('Times-Roman')
          .fontSize(13)
          .fillColor('#5E4231')
          .text(cert.secondaryText, 110, bodyY + 46, {
            width: W - 220,
            align: 'center',
            lineGap: 2,
          });
      }

      // Footer row: Date | Gold Seal | Signature (P.D.)
      const footerLineY = 502;

      // Left: Date issued
      const dateStr = formatNumericIssueDate(cert.dateIssued);
      doc
        .font('Times-Roman')
        .fontSize(13)
        .fillColor('#382216')
        .text(dateStr, 108, footerLineY - 22, { width: 170, align: 'center' });
      doc
        .strokeColor('#8E6E46')
        .lineWidth(0.9)
        .moveTo(118, footerLineY)
        .lineTo(268, footerLineY)
        .stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#6D4C37')
        .text((cert.dateLabel || 'DATE ISSUED').toUpperCase(), 108, footerLineY + 7, {
          width: 170,
          align: 'center',
          characterSpacing: 1.2,
        });

      // Center: Gold embossed seal
      drawGoldSeal(doc, W / 2, footerLineY - 12);

      // Right: Pari Desai signature ("P.D.")
      drawPdSignature(doc, W - 238, footerLineY - 38);
      doc
        .strokeColor('#8E6E46')
        .lineWidth(0.9)
        .moveTo(W - 268, footerLineY)
        .lineTo(W - 118, footerLineY)
        .stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#6D4C37')
        .text('PARI DESAI · FOUNDER & PRESIDENT', W - 294, footerLineY + 7, {
          width: 202,
          align: 'center',
          characterSpacing: 0.7,
        });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function buildCertificatePdfAttachment(
  cert: BuiltCertificate
): Promise<{ filename: string; content: Buffer; contentType: string }> {
  const buffer = await buildCertificatePdfBuffer(cert);
  const safeBase =
    String(cert.suggestedFileBase || 'AHU_Health_Certificate')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'AHU_Health_Certificate';
  return {
    filename: `${safeBase}.pdf`,
    content: buffer,
    contentType: 'application/pdf',
  };
}
