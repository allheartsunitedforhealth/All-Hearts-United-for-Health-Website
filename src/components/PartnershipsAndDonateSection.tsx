import React, { useState } from 'react';
import { CheckCircle2, Handshake, HeartHandshake, Mail } from 'lucide-react';
import { validatePartnershipInput } from '../utils/cardioDomain';

interface PartnershipsAndDonateSectionProps {
  onSubmitPartnership: (input: {
    contactName: string;
    organizationName: string;
    email: string;
    whoTheyAre: string;
    whatTheyWantToDo: string;
    howToPartner: string;
  }) => Promise<{ deliveryStatus: 'queued' | 'emailed' }>;
}

export const PartnershipsAndDonateSection: React.FC<
  PartnershipsAndDonateSectionProps
> = ({ onSubmitPartnership }) => {
  const [contactName, setContactName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [whoTheyAre, setWhoTheyAre] = useState('');
  const [whatTheyWantToDo, setWhatTheyWantToDo] = useState('');
  const [howToPartner, setHowToPartner] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmation(null);

    const validationErr = validatePartnershipInput({
      contactName,
      organizationName,
      email,
      whoTheyAre,
      whatTheyWantToDo,
      howToPartner,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onSubmitPartnership({
        contactName,
        organizationName,
        email,
        whoTheyAre,
        whatTheyWantToDo,
        howToPartner,
      });
      setContactName('');
      setOrganizationName('');
      setEmail('');
      setWhoTheyAre('');
      setWhatTheyWantToDo('');
      setHowToPartner('');
      setConfirmation(
        result.deliveryStatus === 'emailed'
          ? 'Partnership proposal received and emailed directly to our "Partnerships" inbox at allheartsunited.official@gmail.com.'
          : 'Partnership proposal saved directly to our website "Partnerships" inbox for allheartsunited.official@gmail.com.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send partnership request.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="partnerships"
      className="scroll-mt-20 py-12 sm:py-20 bg-[#FFF9F6] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12 sm:space-y-16">
        {/* Partnerships Request Intake */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-medium uppercase tracking-widest text-[#801824]">
              08. Community &amp; Clinical Partnerships
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]">
              Partner with All Hearts United
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Schools, clinics, student organizations, local pharmacies, and civic groups can propose joint screenings, CPR workshops, or educational campaigns.
            </p>

            <div className="bg-white border border-[#EBD8CE] rounded-xl p-5 space-y-3 text-xs text-[#5E514C]">
              <div className="flex items-center gap-2 text-[#1D1716] font-semibold">
                <Mail className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                <span>Direct &ldquo;Partnerships&rdquo; Inbox Routing</span>
              </div>
              <p className="leading-relaxed">
                Every inquiry submitted here goes straight into our website <strong className="text-[#1D1716]">Partnerships</strong> inbox and notifies our team at <span className="font-mono text-[#1D1716]">allheartsunited.official@gmail.com</span>—no external forms required.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-8 space-y-4"
          >
            <div className="flex items-center gap-2 mb-1">
              <Handshake className="w-5 h-5 text-[#801824]" aria-hidden="true" />
              <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                Partnership Inquiry Form
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="partner-contact" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Name
                </label>
                <input
                  id="partner-contact"
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="partner-org" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Organization / Group
                </label>
                <input
                  id="partner-org"
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="Oakridge Health Clinic"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="partner-email" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Contact Email
                </label>
                <input
                  id="partner-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane.doe@example.com"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="partner-who" className="block text-xs font-semibold text-[#1D1716] mb-1">
                Who are you?
              </label>
              <textarea
                id="partner-who"
                rows={2}
                required
                value={whoTheyAre}
                onChange={(e) => setWhoTheyAre(e.target.value)}
                placeholder="Tell us about your organization, school chapter, clinic, or community group..."
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="partner-what" className="block text-xs font-semibold text-[#1D1716] mb-1">
                What would you like to do?
              </label>
              <textarea
                id="partner-what"
                rows={2}
                required
                value={whatTheyWantToDo}
                onChange={(e) => setWhatTheyWantToDo(e.target.value)}
                placeholder="Describe the screening event, heart workshop, resource drive, or research initiative..."
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="partner-how" className="block text-xs font-semibold text-[#1D1716] mb-1">
                How would you like to partner?
              </label>
              <textarea
                id="partner-how"
                rows={2}
                required
                value={howToPartner}
                onChange={(e) => setHowToPartner(e.target.value)}
                placeholder="Share venue support, volunteer staffing, equipment, speakers, or timeline ideas..."
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs text-[#801824]">
                {error}
              </p>
            )}
            {confirmation && (
              <div
                role="status"
                className="p-3 rounded-lg bg-[#14532D]/8 border border-[#14532D]/20 text-xs text-[#14532D] flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{confirmation}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-3 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? 'Routing to Partnerships...' : 'Submit Partnership Request'}
            </button>
          </form>
        </div>

        {/* Donate Section (Coming Soon with legal/nonprofit transparency) */}
        <div
          id="donate"
          className="scroll-mt-20 bg-[#FFF0E7]/60 border border-[#F7B99B] rounded-2xl p-5 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
        >
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-[#801824]">
              <HeartHandshake className="w-4 h-4" aria-hidden="true" />
              <span>10. Support &amp; Nonprofit Donations</span>
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
              Monetary Donations — Coming Soon
            </h3>
            <p className="text-sm text-[#5E514C] leading-relaxed">
              We are currently finalizing our nonprofit fundraising and charitable solicitation compliance before accepting financial contributions. In the meantime, the best way to support cardiovascular health is by joining for free, volunteering your hours, or starting a chapter.
            </p>
          </div>
          <div className="shrink-0">
            <span className="inline-block px-5 py-2.5 bg-white border border-[#EBD8CE] text-xs font-semibold uppercase tracking-widest text-[#5E514C] rounded-lg">
              Coming Soon
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
