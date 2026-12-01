import React, { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import {
  buildCertificatePrintableHtml,
  type BuiltCertificate,
} from '../utils/certificates';
import { BrandLogo } from './BrandLogo';
import { FOUNDER_NAME } from '../utils/cardioDomain';

interface CertificateCardPreviewProps {
  certificate: BuiltCertificate;
  compact?: boolean;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawDoubleHeartCrest(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number
) {
  ctx.save();
  ctx.translate(centerX - 36, topY);
  ctx.scale(0.8, 0.8);

  const drawHeart = (
    offsetX: number,
    offsetY: number,
    scale: number,
    fill: string,
    strokeWidth: number
  ) => {
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(40, 73);
    ctx.bezierCurveTo(18, 59, 6, 45, 6, 29);
    ctx.bezierCurveTo(6, 17, 15, 10, 25, 10);
    ctx.bezierCurveTo(32, 10, 37, 14, 40, 19);
    ctx.bezierCurveTo(43, 14, 48, 10, 55, 10);
    ctx.bezierCurveTo(65, 10, 74, 17, 74, 29);
    ctx.bezierCurveTo(74, 45, 62, 59, 40, 73);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = '#4E2E1D';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  };

  drawHeart(0, 0, 1, '#FB95AF', 5.5);
  drawHeart(28, 10, 0.82, '#D43B35', 5.5);
  ctx.restore();
}

export function downloadCertificateHtmlFile(cert: BuiltCertificate) {
  const html = buildCertificatePrintableHtml(cert);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${cert.suggestedFileBase}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCertificatePngFile(cert: BuiltCertificate) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm parchment matte outer background
  ctx.fillStyle = '#F6EBDC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer espresso-brown certificate border
  ctx.strokeStyle = '#4E2E1D';
  ctx.lineWidth = 18;
  ctx.strokeRect(42, 42, canvas.width - 84, canvas.height - 84);

  // Middle warm bronze accent border
  ctx.strokeStyle = '#9E734B';
  ctx.lineWidth = 4;
  ctx.strokeRect(64, 64, canvas.width - 128, canvas.height - 128);

  // Inner ivory parchment sheet
  ctx.fillStyle = '#FBF4E8';
  ctx.fillRect(78, 78, canvas.width - 156, canvas.height - 156);
  ctx.strokeStyle = '#C7A680';
  ctx.lineWidth = 2;
  ctx.strokeRect(78, 78, canvas.width - 156, canvas.height - 156);

  // Top double-heart crest
  drawDoubleHeartCrest(ctx, canvas.width / 2, 114);

  // Organization subtitle
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6E4427';
  ctx.font = '700 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.organizationName.toUpperCase(), canvas.width / 2, 220);

  // Certificate Title
  ctx.fillStyle = '#2E1A10';
  ctx.font = '700 58px Georgia, "Times New Roman", serif';
  ctx.fillText(cert.badgeTitle, canvas.width / 2, 298);

  // Ornamental divider beneath title
  ctx.strokeStyle = '#9E734B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 120, 326);
  ctx.lineTo(canvas.width / 2 + 120, 326);
  ctx.stroke();

  // Lead-in
  ctx.fillStyle = '#6D4C37';
  ctx.font = '600 24px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.leadIn.toUpperCase(), canvas.width / 2, 386);

  // Recipient Name
  ctx.fillStyle = '#4A2816';
  ctx.font = '700 66px Georgia, "Times New Roman", serif';
  const recipientLines = wrapCanvasText(ctx, cert.primaryRecipient, 1160).slice(
    0,
    2
  );
  let cursorY = 472;
  for (const line of recipientLines) {
    ctx.fillText(line, canvas.width / 2, cursorY);
    cursorY += 72;
  }

  // Underline rule beneath recipient
  ctx.strokeStyle = '#8B5E3C';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(410, cursorY - 38);
  ctx.lineTo(1190, cursorY - 38);
  ctx.stroke();

  cursorY += 18;

  // Optional Chapter Leader block
  if (cert.leaderName) {
    ctx.fillStyle = '#6D4C37';
    ctx.font = '500 24px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(
      cert.leaderEyebrow || 'Founder & Chapter President:',
      canvas.width / 2,
      cursorY
    );
    cursorY += 48;
    ctx.fillStyle = '#4A2816';
    ctx.font = '700 42px Georgia, "Times New Roman", serif';
    ctx.fillText(cert.leaderName, canvas.width / 2, cursorY);
    cursorY += 54;
  }

  // Body copy
  ctx.fillStyle = '#382216';
  ctx.font = '500 29px "Plus Jakarta Sans", Arial, sans-serif';
  const bodyLines = wrapCanvasText(ctx, cert.bodyText, 1120);
  for (const line of bodyLines) {
    ctx.fillText(line, canvas.width / 2, cursorY);
    cursorY += 42;
  }

  if (cert.secondaryText) {
    cursorY += 10;
    ctx.fillStyle = '#5E4231';
    ctx.font = '400 24px "Plus Jakarta Sans", Arial, sans-serif';
    const secLines = wrapCanvasText(ctx, cert.secondaryText, 1080);
    for (const line of secLines) {
      ctx.fillText(line, canvas.width / 2, cursorY);
      cursorY += 36;
    }
  }

  // Footer signature and date columns
  const footerY = 930;
  // Left: Date Issued
  ctx.fillStyle = '#2E1A10';
  ctx.font = '600 26px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.dateIssued, 440, footerY - 22);
  ctx.strokeStyle = '#5C3A21';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(260, footerY);
  ctx.lineTo(620, footerY);
  ctx.stroke();
  ctx.fillStyle = '#6D4C37';
  ctx.font = '600 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.dateLabel.toUpperCase(), 440, footerY + 32);

  // Right: Founder Signature
  ctx.fillStyle = '#4A2816';
  ctx.font = 'italic 700 40px Georgia, "Times New Roman", serif';
  ctx.fillText(FOUNDER_NAME, 1140, footerY - 20);
  ctx.strokeStyle = '#5C3A21';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(920, footerY);
  ctx.lineTo(1360, footerY);
  ctx.stroke();
  ctx.fillStyle = '#6D4C37';
  ctx.font = '600 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.signatureLine, 1140, footerY + 32);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${cert.suggestedFileBase}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

export const CertificateCardPreview: React.FC<CertificateCardPreviewProps> = ({
  certificate,
  compact = false,
}) => {
  const [downloadedNote, setDownloadedNote] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div
        data-testid={`certificate-preview-${certificate.templateId}`}
        className="bg-[#F6EBDC] border-4 border-[#4E2E1D] rounded-xl p-2 sm:p-2.5 shadow-sm"
      >
        <div className="border-2 border-[#9E734B] rounded-lg p-1.5 bg-[#F6EBDC]">
          <div
            className={`bg-[#FBF4E8] border border-[#C7A680] rounded-md text-center ${
              compact ? 'px-5 py-6 sm:px-8 sm:py-8' : 'px-6 py-8 sm:px-12 sm:py-10'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5 mb-3">
              <BrandLogo className="w-8 h-8" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6E4427]">
                {certificate.organizationName}
              </span>
            </div>

            <h4
              className={`font-serif font-semibold text-[#2E1A10] ${
                compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {certificate.badgeTitle}
            </h4>
            <div className="w-24 h-0.5 bg-[#9E734B] mx-auto mt-2" />

            <p className="mt-4 text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-[#6D4C37]">
              {certificate.leadIn}
            </p>

            <div className="mt-2 mx-auto max-w-xl pb-2 border-b-2 border-[#8B5E3C]">
              <p
                className={`font-serif font-semibold text-[#4A2816] ${
                  compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                {certificate.primaryRecipient}
              </p>
            </div>

            {certificate.leaderName && (
              <div className="mt-3">
                <p className="text-xs text-[#6D4C37]">
                  {certificate.leaderEyebrow ||
                    'Under the leadership of Founder & Chapter President:'}
                </p>
                <p className="font-serif text-xl sm:text-2xl font-semibold text-[#4A2816] mt-0.5">
                  {certificate.leaderName}
                </p>
              </div>
            )}

            <p className="mt-4 mx-auto max-w-xl text-sm sm:text-base text-[#382216] font-medium leading-relaxed">
              {certificate.bodyText}
            </p>

            {certificate.secondaryText && (
              <p className="mt-2 mx-auto max-w-lg text-xs sm:text-sm text-[#5E4231] leading-relaxed">
                {certificate.secondaryText}
              </p>
            )}

            <div className="mt-8 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
              <div className="text-center">
                <p className="text-sm font-semibold text-[#2E1A10] pb-1 border-b border-[#5C3A21] max-w-[200px] mx-auto">
                  {certificate.dateIssued}
                </p>
                <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#6D4C37]">
                  {certificate.dateLabel}
                </p>
              </div>

              <div className="text-center">
                <p className="font-serif italic text-xl font-semibold text-[#4A2816] pb-1 border-b border-[#5C3A21] max-w-[240px] mx-auto">
                  {FOUNDER_NAME}
                </p>
                <p className="mt-1.5 text-[10px] font-semibold tracking-wide text-[#6D4C37]">
                  {certificate.signatureLine}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              downloadCertificatePngFile(certificate);
              setDownloadedNote(`Downloaded PNG certificate for "${certificate.primaryRecipient}".`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#5C3A21] text-[#FCF7EE] text-xs font-semibold rounded-lg hover:bg-[#432917] transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Certificate (PNG)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadCertificateHtmlFile(certificate);
              setDownloadedNote(`Downloaded printable certificate for "${certificate.primaryRecipient}".`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FBF4E8] border border-[#C7A680] text-[#2E1A10] text-xs font-semibold rounded-lg hover:bg-[#F6EBDC] transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[#5C3A21]" aria-hidden="true" />
            <span>Download Printable / PDF Sheet</span>
          </button>
        </div>

        {downloadedNote && (
          <p className="text-xs font-medium text-[#14532D]">{downloadedNote}</p>
        )}
      </div>
    </div>
  );
};
