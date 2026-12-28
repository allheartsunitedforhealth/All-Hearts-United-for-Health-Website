import React, { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';

interface PdfAttachmentPreviewProps {
  filename: string;
  base64: string;
}

function base64ToPdfBlobUrl(base64: string): string | null {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export const PdfAttachmentPreview: React.FC<PdfAttachmentPreviewProps> = ({
  filename,
  base64,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    const url = base64ToPdfBlobUrl(base64);
    setBlobUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [base64]);

  if (!blobUrl) return null;

  return (
    <div className="rounded-xl border border-[#C7A680] bg-[#FBF4E8] overflow-hidden space-y-2">
      <div className="px-3.5 py-2.5 bg-[#F6EBDC] border-b border-[#C7A680] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#4A2816] min-w-0">
          <FileText className="w-4 h-4 text-[#801824] shrink-0" aria-hidden="true" />
          <span className="truncate">Attached PDF Certificate: {filename}</span>
        </div>
        <a
          href={blobUrl}
          download={filename}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#801824] text-white text-[11px] font-semibold hover:bg-[#63111B] shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Download PDF</span>
        </a>
      </div>
      <iframe
        title={`PDF Certificate Preview: ${filename}`}
        src={blobUrl}
        className="w-full h-[380px] bg-white border-0"
      />
    </div>
  );
};
