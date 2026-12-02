import React, { useEffect, useState } from 'react';
import { ShieldCheck, Scale, AlertTriangle, X, CheckCircle2, Ban } from 'lucide-react';
import {
  LEGAL_POLICY_SECTIONS,
  LegalPolicyTabId,
  PolicyConsentDecision,
  getPolicySection,
} from '../utils/legalPolicies';
import { ADMIN_EMAIL } from '../utils/cardioDomain';

interface LegalPoliciesModalProps {
  isOpen: boolean;
  initialTab: LegalPolicyTabId;
  consentDecision: PolicyConsentDecision;
  onAccept: () => void;
  onDecline: () => void;
  onClose: () => void;
}

export const LegalPoliciesModal: React.FC<LegalPoliciesModalProps> = ({
  isOpen,
  initialTab,
  consentDecision,
  onAccept,
  onDecline,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalPolicyTabId>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const section = getPolicySection(activeTab);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D1716]/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policies-title"
    >
      <div className="bg-white border border-[#EBD8CE] rounded-2xl shadow-xl max-w-4xl w-full max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#FFF0E7] border-b border-[#EBD8CE] flex items-start justify-between gap-3 sm:gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#EBD8CE] flex items-center justify-center shrink-0 mt-0.5">
              <Scale className="w-4 h-4 text-[#801824]" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-widest font-semibold text-[#801824]">
                Platform Governance &amp; Legal Protection
              </p>
              <h2
                id="legal-policies-title"
                className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716]"
              >
                Terms, Policies &amp; Liability Agreements
              </h2>
              <p className="text-xs text-[#5E514C] mt-0.5">
                Last updated {section.lastUpdated} · Applies to all visitors, members, volunteers, and chapter applicants.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policies"
            className="p-1.5 rounded-lg text-[#5E514C] hover:text-[#1D1716] hover:bg-white/80 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stop-use notice banner */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#FDF2EC] border-b border-[#EBD8CE] flex items-start gap-2.5 text-xs text-[#1D1716]">
          <AlertTriangle className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <span className="font-semibold">Mandatory Condition of Use:</span> By accessing or using this platform, you agree to every term below.{' '}
            <span className="font-semibold text-[#801824]">
              If you disagree with any policy or disclaimer, you must stop using our service immediately.
            </span>
          </p>
        </div>

        {/* Policy Category Tabs */}
        <div
          className="px-4 sm:px-6 pt-3 border-b border-[#EBD8CE] flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar gap-1 sm:gap-2 bg-white"
          role="tablist"
          aria-label="Legal policy sections"
        >
          {LEGAL_POLICY_SECTIONS.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(item.id)}
                className={`px-3 sm:px-3.5 py-2 min-h-[40px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#801824] text-[#801824]'
                    : 'border-transparent text-[#5E514C] hover:text-[#1D1716]'
                }`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          <div className="space-y-1">
            <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
              {section.title}
            </h3>
            <p className="text-sm text-[#5E514C] leading-relaxed">{section.summary}</p>
          </div>

          <div className="space-y-4">
            {section.clauses.map((clause) => (
              <div
                key={clause.heading}
                className="p-4 rounded-xl bg-[#FDF9F6] border border-[#EBD8CE]/80 space-y-1.5"
              >
                <h4 className="text-sm font-semibold text-[#1D1716]">{clause.heading}</h4>
                <p className="text-xs sm:text-sm text-[#4A3F3B] leading-relaxed">{clause.body}</p>
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-[#FFF6F2] border border-[#EBD8CE] text-[11px] text-[#5E514C] leading-relaxed">
            <span className="font-semibold text-[#1D1716]">Legal &amp; Compliance Notice:</span>{' '}
            Questions, copyright/takedown requests, privacy inquiries, or formal pre-dispute notices must be sent in writing to{' '}
            <a
              href={`mailto:${ADMIN_EMAIL}`}
              className="text-[#801824] font-semibold hover:underline underline-offset-4"
            >
              {ADMIN_EMAIL}
            </a>
            . These terms govern platform usage; for entity-specific legal filings or state-by-state charitable compliance, consult licensed legal counsel.
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-4 bg-[#FDF9F6] border-t border-[#EBD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#5E514C]">
            <ShieldCheck className="w-4 h-4 text-[#801824] shrink-0" aria-hidden="true" />
            <span>
              Status:{' '}
              <strong className="text-[#1D1716]">
                {consentDecision === 'accepted'
                  ? 'Agreed & Accepted'
                  : consentDecision === 'declined'
                    ? 'Declined (Service Access Restricted)'
                    : 'Active by Continued Use'}
              </strong>
            </span>
          </div>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={onDecline}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold rounded-lg border border-[#EBD8CE] bg-white text-[#801824] hover:bg-[#FDF2EC] transition-colors"
            >
              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Disagree &amp; Stop Using Service</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-lg bg-[#801824] text-white hover:bg-[#63111B] transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>I Agree &amp; Continue</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
