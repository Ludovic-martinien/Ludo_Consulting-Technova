import { Check } from 'lucide-react';
import type { Lang } from '../../types/platform';

export type CheckoutStepNumber = 1 | 2 | 3 | 4;

interface CheckoutStepperProps {
  currentStep: CheckoutStepNumber;
  lang: Lang;
  onStepClick?: (step: CheckoutStepNumber) => void;
  maxClickableStep?: CheckoutStepNumber;
}

const STEPS: Array<{
  num: CheckoutStepNumber;
  labelFr: string;
  labelEn: string;
  subFr: string;
  subEn: string;
}> = [
  {
    num: 1,
    labelFr: 'Récapitulatif',
    labelEn: 'Summary',
    subFr: 'Articles & frais',
    subEn: 'Items & fees',
  },
  {
    num: 2,
    labelFr: 'Moyen de paiement',
    labelEn: 'Payment method',
    subFr: 'Choix sécurisé',
    subEn: 'Select method',
  },
  {
    num: 3,
    labelFr: 'Règlement & preuve',
    labelEn: 'Transfer & proof',
    subFr: 'Instructions & reçu',
    subEn: 'Details & receipt',
  },
  {
    num: 4,
    labelFr: 'Validation & reçu',
    labelEn: 'Confirmed & receipt',
    subFr: 'Suivi & accès',
    subEn: 'Tracking & access',
  },
];

export function CheckoutStepper({
  currentStep,
  lang,
  onStepClick,
  maxClickableStep,
}: CheckoutStepperProps) {
  return (
    <nav aria-label={lang === 'fr' ? 'Progression de la commande' : 'Checkout progress'} className="w-full print:hidden">
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {STEPS.map((step) => {
          const isDone = step.num < currentStep;
          const isCurrent = step.num === currentStep;
          const canClick =
            Boolean(onStepClick) &&
            maxClickableStep !== undefined &&
            step.num <= maxClickableStep &&
            step.num !== currentStep;

          const content = (
            <div
              className={`flex items-center gap-3 px-3.5 py-3 rounded-xl border transition-colors text-left ${
                isCurrent
                  ? 'bg-[#0B1537] border-[#0B1537] text-white shadow-sm'
                  : isDone
                    ? 'bg-white border-emerald-200 text-[#0B1537]'
                    : 'bg-white/70 border-slate-200 text-slate-400'
              } ${canClick ? 'hover:border-[#2563EB] cursor-pointer' : ''}`}
            >
              <span
                className={`w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                  isCurrent
                    ? 'bg-[#2563EB] text-white'
                    : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-400'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : step.num}
              </span>
              <div className="min-w-0">
                <p
                  className={`text-xs font-semibold truncate ${
                    isCurrent ? 'text-white' : isDone ? 'text-[#0B1537]' : 'text-slate-500'
                  }`}
                >
                  {lang === 'fr' ? step.labelFr : step.labelEn}
                </p>
                <p
                  className={`text-[11px] truncate ${
                    isCurrent ? 'text-blue-200' : 'text-slate-400'
                  }`}
                >
                  {lang === 'fr' ? step.subFr : step.subEn}
                </p>
              </div>
            </div>
          );

          return (
            <li key={step.num} aria-current={isCurrent ? 'step' : undefined}>
              {canClick ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(step.num)}
                  className="w-full text-left"
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
