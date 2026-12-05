import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BadgeCheck,
  Calculator,
  Download,
  History,
  Landmark,
  Percent,
  Plus,
  Save,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv } from '../../lib/adminCsv';
import { formatDateTime, formatXaf } from '../../lib/format';
import type {
  AdminAnalyticsResponse,
  AnalyticsPeriod,
  BeneficiaryHistoryEntry,
  Course,
  FeeHistoryEntry,
  FeeRule,
  PaymentBeneficiary,
  Product,
} from '../../types/platform';

type ApiFetchFn = <T = unknown>(
  url: string,
  init?: RequestInit & { requireAuth?: boolean }
) => Promise<T>;
type ToastFn = (msg: string, tone?: 'info' | 'success' | 'error') => void;

/* ============================================================================
 * 1. CONFIGURATION DES MOYENS DE PAIEMENT (Mobile Money provisoire + futur marchand)
 * ============================================================================ */
interface BeneficiariesPanelProps {
  items: PaymentBeneficiary[];
  history: BeneficiaryHistoryEntry[];
  apiFetch: ApiFetchFn;
  onRefresh: () => Promise<void>;
  showToast: ToastFn;
}

export function AdminBeneficiariesPanel({
  items,
  history,
  apiFetch,
  onRefresh,
  showToast,
}: BeneficiariesPanelProps) {
  const [drafts, setDrafts] = useState<Record<number, Partial<PaymentBeneficiary> & { note?: string }>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [showNew, setShowNew] = useState(false);

  const [newMethod, setNewMethod] = useState<'mobile_money' | 'bank_transfer' | 'bank_card' | 'other'>('mobile_money');
  const [newOperator, setNewOperator] = useState('Opérateur à vérifier');
  const [newKind, setNewKind] = useState<'personal_provisional' | 'merchant_official'>('personal_provisional');
  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newBankName, setNewBankName] = useState('');
  const [newAccountNumber, setNewAccountNumber] = useState('');
  const [newIban, setNewIban] = useState('');
  const [newSwiftBic, setNewSwiftBic] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [newInstructions, setNewInstructions] = useState('');

  const patchDraft = (id: number, patch: Partial<PaymentBeneficiary> & { note?: string }) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const handleSave = async (
    item: PaymentBeneficiary,
    extra?: { markVerified?: boolean; migrateToMerchant?: boolean; isActive?: boolean; note?: string }
  ) => {
    const d = drafts[item.id] || {};
    const operatorName = (d.operatorName ?? item.operatorName).trim();
    if (extra?.markVerified && operatorName.toLowerCase().includes('vérifier')) {
      showToast('Sélectionnez d’abord le véritable opérateur (Airtel Money, Moov Money ou banque) avant de valider.', 'error');
      return;
    }
    setSavingId(item.id);
    try {
      await apiFetch(`/api/admin/beneficiaries/${item.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          operatorName,
          beneficiaryName: d.beneficiaryName ?? item.beneficiaryName,
          receptionNumber: d.receptionNumber ?? item.receptionNumber,
          bankName: d.bankName ?? item.bankName ?? '',
          accountNumber: d.accountNumber ?? item.accountNumber ?? '',
          iban: d.iban ?? item.iban ?? '',
          swiftBic: d.swiftBic ?? item.swiftBic ?? '',
          branchName: d.branchName ?? item.branchName ?? '',
          instructions: d.instructions ?? item.instructions,
          isActive: extra?.isActive ?? d.isActive ?? item.isActive,
          accountKind: d.accountKind ?? item.accountKind,
          apiIntegrationStatus: d.apiIntegrationStatus ?? item.apiIntegrationStatus,
          markVerified: extra?.markVerified,
          migrateToMerchant: extra?.migrateToMerchant,
          note: extra?.note || d.note || 'Mise à jour depuis le back-office',
        }),
      });
      showToast(`Moyen de paiement ${item.code} mis à jour.`, 'success');
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de mise à jour.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/beneficiaries', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          methodType: newMethod,
          operatorName: newOperator,
          operatorVerified: false,
          accountKind: newKind,
          beneficiaryName: newName,
          receptionNumber: newNumber || newAccountNumber || newIban,
          bankName: newMethod === 'bank_transfer' ? newBankName || newOperator : '',
          accountNumber: newMethod === 'bank_transfer' ? newAccountNumber : '',
          iban: newMethod === 'bank_transfer' ? newIban : '',
          swiftBic: newMethod === 'bank_transfer' ? newSwiftBic : '',
          branchName: newMethod === 'bank_transfer' ? newBranchName : '',
          instructions: newInstructions,
          isActive: Boolean(newNumber.trim() || newAccountNumber.trim() || newIban.trim()),
          note: 'Ajout manuel administrateur',
        }),
      });
      setShowNew(false);
      setNewName('');
      setNewNumber('');
      setNewBankName('');
      setNewAccountNumber('');
      setNewIban('');
      setNewSwiftBic('');
      setNewBranchName('');
      setNewInstructions('');
      showToast('Nouveau moyen de paiement ajouté.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur création.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B132B]">
            CONFIGURATION DES MOYENS DE PAIEMENT
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Gestion des comptes bénéficiaires Mobile Money, virement bancaire et migration future vers comptes marchands / API officielles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold whitespace-nowrap self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Ajouter un moyen de paiement
        </button>
      </div>

      {/* Prominent provisional personal numbers notice */}
      <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-[#FFFDF4] p-4 sm:p-5 flex items-start gap-3.5 text-xs text-amber-950">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-bold text-sm text-amber-950">
            Compte de réception personnel – Configuration provisoire
          </p>
          <p>
            LUDO_CONSULTING ne dispose pas encore de comptes marchands officiels Airtel Money ou Moov Money. Les numéros personnels provisoires{' '}
            <span className="font-mono font-bold">077022306</span> et{' '}
            <span className="font-mono font-bold">062641120</span> sont enregistrés{' '}
            <strong>sans attribution automatique d’opérateur</strong>. Associez manuellement chaque numéro à son véritable opérateur après vérification, puis utilisez{' '}
            <em>« Basculer en compte marchand officiel »</em> dès contractualisation (sans modifier l’architecture).
          </p>
        </div>
      </div>

      {showNew && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs"
        >
          <h2 className="font-display text-base font-bold text-[#0B132B]">
            Nouveau compte de réception
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Type de moyen</label>
              <select
                value={newMethod}
                onChange={(e) => setNewMethod(e.target.value as typeof newMethod)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="mobile_money">Mobile Money</option>
                <option value="bank_transfer">Virement bancaire</option>
                <option value="bank_card">Carte bancaire (agrégateur)</option>
                <option value="other">Autre moyen futur</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Opérateur / Banque *</label>
              <input
                type="text"
                required
                value={newOperator}
                onChange={(e) => setNewOperator(e.target.value)}
                placeholder="Ex. Airtel Money, Moov Money, BGFI..."
                className="w-full h-9 px-3 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Nature du compte</label>
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as typeof newKind)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="personal_provisional">Compte personnel (provisoire)</option>
                <option value="merchant_official">Compte marchand officiel</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Nom du bénéficiaire *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Titulaire officiel du compte"
                className="w-full h-9 px-3 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold mb-1">Numéro de réception / RIB</label>
              <input
                type="text"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                placeholder="Laisser vide si non encore attribué"
                className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          {newMethod === 'bank_transfer' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold mb-1">Nom de la banque</label>
                <input
                  type="text"
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  placeholder="Ex. BGFI Bank, UGB, Orabank..."
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Numéro de compte</label>
                <input
                  type="text"
                  value={newAccountNumber}
                  onChange={(e) => setNewAccountNumber(e.target.value)}
                  placeholder="N° de compte / RIB"
                  className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">IBAN</label>
                <input
                  type="text"
                  value={newIban}
                  onChange={(e) => setNewIban(e.target.value)}
                  placeholder="GA21 ..."
                  className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Code SWIFT / BIC</label>
                <input
                  type="text"
                  value={newSwiftBic}
                  onChange={(e) => setNewSwiftBic(e.target.value)}
                  placeholder="Ex. BGFIGALI"
                  className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold mb-1">Agence / Guichet</label>
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="Ex. Agence Centrale, Libreville"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}
          <div className="text-xs">
            <label className="block font-semibold mb-1">Instructions affichées au client</label>
            <textarea
              rows={2}
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
            >
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="h-9 px-4 rounded-lg border border-slate-300 text-xs font-medium cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      {/* Beneficiary cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {items.map((item) => {
          const d = drafts[item.id] || {};
          const operatorVal = d.operatorName ?? item.operatorName;
          const nameVal = d.beneficiaryName ?? item.beneficiaryName;
          const numVal = d.receptionNumber ?? item.receptionNumber;
          const instrVal = d.instructions ?? item.instructions;
          const apiStatus = d.apiIntegrationStatus ?? item.apiIntegrationStatus;
          const isProvisional = item.accountKind === 'personal_provisional';

          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-5 shadow-xs space-y-4 ${
                isProvisional ? 'border-amber-200' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${
                      item.methodType === 'mobile_money'
                        ? 'bg-[#EEF4FF] text-[#2563EB]'
                        : 'bg-slate-100 text-[#0B132B]'
                    }`}
                  >
                    {item.methodType === 'mobile_money' ? (
                      <Smartphone className="w-5 h-5" />
                    ) : (
                      <Landmark className="w-5 h-5" />
                    )}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0B132B]">
                        {item.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                          item.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {item.isActive ? 'Actif' : 'Désactivé'}
                      </span>
                      {item.operatorVerified ? (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700">
                          <BadgeCheck className="w-3.5 h-3.5" />
                          Opérateur vérifié
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Opérateur à vérifier
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11px] mt-1 font-medium ${
                        isProvisional ? 'text-amber-700' : 'text-[#2563EB]'
                      }`}
                    >
                      {isProvisional
                        ? 'Compte de réception personnel – Configuration provisoire'
                        : 'Compte marchand / bancaire officiel'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingId === item.id}
                  onClick={() =>
                    void handleSave(item, {
                      isActive: !item.isActive,
                      note: !item.isActive ? 'Activation du moyen' : 'Désactivation du moyen',
                    })
                  }
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    item.isActive
                      ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                      : 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                  }`}
                >
                  {item.isActive ? 'Désactiver' : 'Activer'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Opérateur / Banque
                  </label>
                  {item.methodType === 'mobile_money' ? (
                    <select
                      value={operatorVal}
                      onChange={(e) => patchDraft(item.id, { operatorName: e.target.value })}
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white font-medium text-[#0B132B]"
                    >
                      <option value="Opérateur à vérifier">Opérateur à vérifier (non attribué)</option>
                      <option value="Airtel Money">Airtel Money</option>
                      <option value="Moov Money">Moov Money</option>
                      <option value="Autre Mobile Money">Autre Mobile Money</option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={operatorVal}
                      onChange={(e) => patchDraft(item.id, { operatorName: e.target.value })}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Numéro de réception
                  </label>
                  <input
                    type="text"
                    value={numVal}
                    onChange={(e) => patchDraft(item.id, { receptionNumber: e.target.value })}
                    placeholder="Non renseigné"
                    className="w-full h-9 px-3 font-mono font-bold text-[#0B132B] border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Nom du bénéficiaire
                  </label>
                  <input
                    type="text"
                    value={nameVal}
                    onChange={(e) => patchDraft(item.id, { beneficiaryName: e.target.value })}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Mode intégration API future
                  </label>
                  <select
                    value={apiStatus}
                    onChange={(e) =>
                      patchDraft(item.id, {
                        apiIntegrationStatus: e.target.value as PaymentBeneficiary['apiIntegrationStatus'],
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="manual">Manuel (vérification admin)</option>
                    <option value="sandbox">API officielle — Sandbox</option>
                    <option value="live">API officielle — Production</option>
                  </select>
                </div>
              </div>

              {item.methodType === 'bank_transfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-3 border-t border-slate-100">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Nom de la banque
                    </label>
                    <input
                      type="text"
                      value={d.bankName ?? item.bankName ?? ''}
                      onChange={(e) => patchDraft(item.id, { bankName: e.target.value })}
                      placeholder="Ex. BGFI Bank, UGB..."
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Numéro de compte / RIB
                    </label>
                    <input
                      type="text"
                      value={d.accountNumber ?? item.accountNumber ?? ''}
                      onChange={(e) => patchDraft(item.id, { accountNumber: e.target.value })}
                      placeholder="Affiché avec bouton Copier"
                      className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">IBAN</label>
                    <input
                      type="text"
                      value={d.iban ?? item.iban ?? ''}
                      onChange={(e) => patchDraft(item.id, { iban: e.target.value })}
                      placeholder="GA21 ..."
                      className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Code SWIFT / BIC
                    </label>
                    <input
                      type="text"
                      value={d.swiftBic ?? item.swiftBic ?? ''}
                      onChange={(e) => patchDraft(item.id, { swiftBic: e.target.value })}
                      placeholder="Ex. BGFIGALI"
                      className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-600 mb-1">
                      Agence / Guichet
                    </label>
                    <input
                      type="text"
                      value={d.branchName ?? item.branchName ?? ''}
                      onChange={(e) => patchDraft(item.id, { branchName: e.target.value })}
                      placeholder="Ex. Agence Centrale, Libreville"
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="text-xs">
                <label className="block font-semibold text-slate-600 mb-1">
                  Instructions de paiement
                </label>
                <textarea
                  rows={2}
                  value={instrVal}
                  onChange={(e) => patchDraft(item.id, { instructions: e.target.value })}
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-slate-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                <span>
                  Dernière vérification :{' '}
                  <strong className="text-slate-700">
                    {item.lastVerifiedAt ? formatDateTime(item.lastVerifiedAt, 'fr') : 'Jamais vérifié'}
                  </strong>
                </span>

                <div className="flex flex-wrap gap-2">
                  {!item.operatorVerified && (
                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() =>
                        void handleSave(item, {
                          markVerified: true,
                          note: `Opérateur vérifié manuellement : ${operatorVal}`,
                        })
                      }
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      Valider opérateur
                    </button>
                  )}
                  {isProvisional && (
                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() =>
                        void handleSave(item, {
                          migrateToMerchant: true,
                          note: 'Migration compte personnel provisoire -> compte marchand officiel',
                        })
                      }
                      className="h-8 px-3 rounded-lg border border-[#C5A059] text-[#8F6B28] hover:bg-[#F7F1E3] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Passer en marchand
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingId === item.id}
                    onClick={() => void handleSave(item)}
                    className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Enregistrer
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modification history */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B132B] mb-3">
          <History className="w-4 h-4 text-[#C5A059]" />
          Historique des modifications des bénéficiaires
        </h2>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            Aucune modification enregistrée pour l’instant. Chaque changement sera automatiquement tracé ici.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3">Administrateur</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Note / Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(h.createdAt, 'fr')}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#0B132B]">{h.changedByEmail}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#2563EB]">{h.action}</td>
                    <td className="py-2.5 px-3 text-slate-600">{h.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. CONFIGURATION DES FRAIS DE SERVICE (strictement 5 % à 10 %, calcul serveur)
 * ============================================================================ */
interface FeesPanelProps {
  summary: {
    totalBaseXaf: number;
    totalFeesCollectedXaf: number;
    totalGrossXaf: number;
    netCollectedXaf: number;
    pendingFeesXaf: number;
    paidCount: number;
  };
  rules: FeeRule[];
  history: FeeHistoryEntry[];
  courses: Course[];
  products: Product[];
  apiFetch: ApiFetchFn;
  onRefresh: () => Promise<void>;
  showToast: ToastFn;
}

export function AdminFeesPanel({
  summary,
  rules,
  history,
  courses,
  products,
  apiFetch,
  onRefresh,
  showToast,
}: FeesPanelProps) {
  const [rateDrafts, setRateDrafts] = useState<Record<number, string>>({});
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, string>>({});

  // New rule state
  const [scopeType, setScopeType] = useState<'course' | 'product' | 'payment_method'>('course');
  const [targetId, setTargetId] = useState<string>('');
  const [targetKey, setTargetKey] = useState<string>('airtel_money');
  const [newRate, setNewRate] = useState<string>('6');
  const [newReason, setNewReason] = useState<string>('');

  // Server-side simulator state
  const [simBase, setSimBase] = useState<string>('50000');
  const [simMethod, setSimMethod] = useState<string>('airtel_money');
  const [simCourseId, setSimCourseId] = useState<string>('');
  const [simResult, setSimResult] = useState<{
    baseAmount: number;
    feeRatePercent: number;
    serviceFeeAmount: number;
    totalAmount: number;
    appliedRuleLabel: string;
  } | null>(null);

  const handleSaveRule = async (rule: FeeRule, toggleActive?: boolean) => {
    const raw = rateDrafts[rule.id];
    const parsedRate = raw !== undefined ? Number(raw) : rule.rateBps / 100;
    if (Number.isNaN(parsedRate) || parsedRate < 5 || parsedRate > 10) {
      showToast('Le taux des frais de service doit être compris entre 5 % et 10 %.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/fees/${rule.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          ratePercent: parsedRate,
          isActive: toggleActive !== undefined ? toggleActive : rule.isActive,
          reason: reasonDrafts[rule.id] || 'Ajustement administratif',
        }),
      });
      showToast(`Règle « ${rule.label} » mise à jour (${parsedRate.toFixed(1)} %).`, 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur mise à jour frais.', 'error');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(newRate);
    if (Number.isNaN(rate) || rate < 5 || rate > 10) {
      showToast('Taux invalide : autorisé uniquement entre 5 % et 10 %.', 'error');
      return;
    }
    let label = '';
    let scopeTargetId: number | null = null;
    let scopeTargetKey: string | null = null;
    if (scopeType === 'course') {
      const c = courses.find((x) => String(x.id) === targetId);
      if (!c) {
        showToast('Sélectionnez une formation.', 'error');
        return;
      }
      label = `Formation : ${c.title}`;
      scopeTargetId = c.id;
    } else if (scopeType === 'product') {
      const p = products.find((x) => String(x.id) === targetId);
      if (!p) {
        showToast('Sélectionnez un produit.', 'error');
        return;
      }
      label = `Produit : ${p.title}`;
      scopeTargetId = p.id;
    } else {
      const map: Record<string, string> = {
        airtel_money: 'Airtel Money',
        moov_money: 'Moov Money',
        bank_transfer: 'Virement bancaire',
        bank_card: 'Carte bancaire',
      };
      label = `Moyen : ${map[targetKey] || targetKey}`;
      scopeTargetKey = targetKey;
    }

    try {
      await apiFetch('/api/admin/fees', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          scopeType,
          scopeTargetId,
          scopeTargetKey,
          label,
          ratePercent: rate,
          isActive: true,
          reason: newReason || 'Création règle spécifique',
        }),
      });
      setNewReason('');
      showToast('Règle de frais enregistrée.', 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur création règle.', 'error');
    }
  };

  const handleDeleteRule = async (id: number) => {
    try {
      await apiFetch(`/api/admin/fees/${id}`, { method: 'DELETE', requireAuth: true });
      showToast('Règle supprimée.', 'info');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
    }
  };

  const handleSimulate = async () => {
    try {
      const res = await apiFetch<NonNullable<typeof simResult>>('/api/admin/fees/simulate', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          baseAmount: Math.max(0, Number(simBase) || 0),
          paymentMethod: simMethod,
          courseId: simCourseId ? Number(simCourseId) : null,
        }),
      });
      setSimResult(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur simulation serveur.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B132B]">CONFIGURATION DES FRAIS</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Frais de service strictement encadrés entre <strong>5 % et 10 %</strong>. Tous les calculs sont effectués et vérifiés côté serveur.
        </p>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] text-slate-500">Prix initial cumulé</p>
          <p className="font-display text-base font-bold text-[#0B132B] tabular-nums mt-1">
            {formatXaf(summary.totalBaseXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] text-slate-500">Frais appliqués (payés)</p>
          <p className="font-display text-base font-bold text-[#A9833C] tabular-nums mt-1">
            {formatXaf(summary.totalFeesCollectedXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] text-slate-500">Montant total payé</p>
          <p className="font-display text-base font-bold text-[#2563EB] tabular-nums mt-1">
            {formatXaf(summary.totalGrossXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] text-slate-500">Net encaissé (hors frais)</p>
          <p className="font-display text-base font-bold text-emerald-700 tabular-nums mt-1">
            {formatXaf(summary.netCollectedXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] text-slate-500">Frais en attente</p>
          <p className="font-display text-base font-bold text-amber-700 tabular-nums mt-1">
            {formatXaf(summary.pendingFeesXaf, 'fr')}
          </p>
        </div>
      </div>

      {/* Existing rules table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B132B]">
            <Percent className="w-4 h-4 text-[#2563EB]" />
            Règles de frais actives (priorité : Formation/Produit → Moyen de paiement → Global)
          </h2>
        </div>

        <div className="divide-y divide-slate-100">
          {rules.map((r) => {
            const pctStr = rateDrafts[r.id] ?? (r.rateBps / 100).toFixed(1);
            return (
              <div
                key={r.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10.5px] uppercase text-slate-600">
                      {r.scopeType}
                    </span>
                    <span className="font-semibold text-[#0B132B] text-sm">{r.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        r.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {r.isActive ? 'Activé' : 'Désactivé'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Mis à jour le {formatDateTime(r.updatedAt, 'fr')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5">
                    <input
                      type="range"
                      min={5}
                      max={10}
                      step={0.5}
                      value={Number(pctStr) || 5}
                      onChange={(e) => setRateDrafts({ ...rateDrafts, [r.id]: e.target.value })}
                      className="w-24 accent-[#2563EB]"
                    />
                    <input
                      type="number"
                      min={5}
                      max={10}
                      step={0.1}
                      value={pctStr}
                      onChange={(e) => setRateDrafts({ ...rateDrafts, [r.id]: e.target.value })}
                      className="w-16 h-8 px-2 font-mono font-bold text-center border border-slate-300 rounded-lg tabular-nums"
                    />
                    <span className="font-mono font-semibold text-slate-600">%</span>
                  </div>
                  <input
                    type="text"
                    placeholder="Motif (facultatif)"
                    value={reasonDrafts[r.id] || ''}
                    onChange={(e) => setReasonDrafts({ ...reasonDrafts, [r.id]: e.target.value })}
                    className="h-8 px-2.5 w-36 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveRule(r)}
                    className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
                  >
                    Appliquer
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveRule(r, !r.isActive)}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-medium cursor-pointer"
                  >
                    {r.isActive ? 'Désactiver' : 'Activer'}
                  </button>
                  {r.scopeType !== 'global' && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteRule(r.id)}
                      title="Supprimer la règle"
                      className="h-8 w-8 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two-col: Add specific rule + Live Server Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleCreateRule}
          className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3 text-xs"
        >
          <h3 className="font-display text-sm font-bold text-[#0B132B]">
            Ajouter un taux spécifique (5 % – 10 %)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Portée</label>
              <select
                value={scopeType}
                onChange={(e) => {
                  setScopeType(e.target.value as typeof scopeType);
                  setTargetId('');
                }}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="course">Par formation</option>
                <option value="product">Par produit</option>
                <option value="payment_method">Par moyen de paiement</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Taux (%) — 5 à 10</label>
              <input
                type="number"
                required
                min={5}
                max={10}
                step={0.5}
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
                className="w-full h-9 px-3 font-mono font-bold border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {scopeType === 'course' && (
            <div>
              <label className="block font-semibold mb-1">Formation ciblée</label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">— Choisir une formation —</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scopeType === 'product' && (
            <div>
              <label className="block font-semibold mb-1">Produit ciblé</label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">— Choisir un produit —</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scopeType === 'payment_method' && (
            <div>
              <label className="block font-semibold mb-1">Moyen de paiement</label>
              <select
                value={targetKey}
                onChange={(e) => setTargetKey(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="airtel_money">Airtel Money</option>
                <option value="moov_money">Moov Money</option>
                <option value="bank_transfer">Virement bancaire</option>
                <option value="bank_card">Carte bancaire</option>
              </select>
            </div>
          )}

          <input
            type="text"
            placeholder="Motif du changement (journalisé)"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            className="w-full h-9 px-3 border border-slate-300 rounded-lg"
          />

          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-[#0B132B] hover:bg-[#131E3E] text-white font-semibold cursor-pointer"
          >
            Créer la règle
          </button>
        </form>

        {/* Server-side calculator */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3 text-xs">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B132B]">
            <Calculator className="w-4 h-4 text-[#C5A059]" />
            Simulateur de calcul serveur
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Prix initial (FCFA)</label>
              <input
                type="number"
                min={0}
                value={simBase}
                onChange={(e) => setSimBase(e.target.value)}
                className="w-full h-9 px-3 font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Moyen de paiement</label>
              <select
                value={simMethod}
                onChange={(e) => setSimMethod(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="airtel_money">Airtel Money</option>
                <option value="moov_money">Moov Money</option>
                <option value="bank_transfer">Virement bancaire</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Formation (facultatif)</label>
            <select
              value={simCourseId}
              onChange={(e) => setSimCourseId(e.target.value)}
              className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Aucune formation spécifique</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void handleSimulate()}
            className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
          >
            Calculer via le serveur
          </button>

          {simResult && (
            <div className="mt-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-[11px] text-slate-500">
                Règle appliquée : <strong className="text-[#0B132B]">{simResult.appliedRuleLabel}</strong>
              </p>
              <div className="flex justify-between">
                <span>Prix initial</span>
                <span className="font-mono font-semibold">{formatXaf(simResult.baseAmount, 'fr')}</span>
              </div>
              <div className="flex justify-between text-[#A9833C]">
                <span>Frais de service ({simResult.feeRatePercent.toFixed(1)} %)</span>
                <span className="font-mono font-semibold">{formatXaf(simResult.serviceFeeAmount, 'fr')}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-[#0B132B]">
                <span>Total à payer</span>
                <span className="font-mono">{formatXaf(simResult.totalAmount, 'fr')}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fee history */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B132B] mb-3">
          <History className="w-4 h-4 text-[#C5A059]" />
          Historique des changements de frais
        </h2>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">Aucune modification enregistrée.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3">Règle</th>
                  <th className="py-2 px-3">Ancien → Nouveau</th>
                  <th className="py-2 px-3">Admin</th>
                  <th className="py-2 px-3">Motif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(h.createdAt, 'fr')}
                    </td>
                    <td className="py-2 px-3 font-medium text-[#0B132B]">{h.scopeLabel}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#2563EB] whitespace-nowrap">
                      {h.previousRateBps !== null ? `${(h.previousRateBps / 100).toFixed(1)}%` : '—'} →{' '}
                      {(h.newRateBps / 100).toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-slate-600">{h.changedByEmail}</td>
                    <td className="py-2 px-3 text-slate-500">{h.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. RAPPORTS FINANCIERS — 7 graphiques analytiques réels + export CSV
 * ============================================================================ */
interface ReportsPanelProps {
  analytics: AdminAnalyticsResponse | null;
  period: AnalyticsPeriod;
  customFrom: string;
  customTo: string;
  onChangePeriod: (p: AnalyticsPeriod) => void;
  onChangeCustomFrom: (v: string) => void;
  onChangeCustomTo: (v: string) => void;
  onApplyCustom: () => void;
  showToast: ToastFn;
}

export function AdminReportsPanel({
  analytics,
  period,
  customFrom,
  customTo,
  onChangePeriod,
  onChangeCustomFrom,
  onChangeCustomTo,
  onApplyCustom,
  showToast,
}: ReportsPanelProps) {
  if (!analytics) return null;

  const { kpis, timeSeries, paymentBreakdown, revenueByCourse } = analytics;
  const hasBreakdown = paymentBreakdown.some((b) => b.count > 0 || b.amountXaf > 0);
  const donutData = hasBreakdown
    ? paymentBreakdown
    : [{ key: 'empty', label: 'Aucune donnée', amountXaf: 0, count: 0, percent: 100, color: '#E2E8F0' }];

  const periodTabs: Array<{ id: AnalyticsPeriod; label: string }> = [
    { id: 'today', label: "Aujourd'hui" },
    { id: 'week', label: 'Cette semaine' },
    { id: 'month', label: 'Ce mois' },
    { id: 'quarter', label: '3 derniers mois' },
    { id: 'year', label: 'Cette année' },
    { id: 'custom', label: 'Personnalisée' },
  ];

  const handleExportFinancialCsv = () => {
    downloadCsv(
      `ludo-rapport-financier-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Période',
        'Chiffre d’affaires encaissé (FCFA)',
        'Frais de service (FCFA)',
        'Commandes',
        'Inscriptions',
        'Transactions confirmées',
        'Transactions refusées',
      ],
      timeSeries.map((r) => [
        r.label,
        r.revenueXaf,
        r.feesXaf,
        r.orders,
        r.enrollments,
        r.confirmedCount,
        r.refusedCount,
      ])
    );
    showToast('Rapport financier exporté en CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B132B]">Rapports Financiers</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            7 analyses interactives calculées en temps réel à partir des données PostgreSQL vérifiées.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportFinancialCsv}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0B132B] hover:bg-[#131E3E] text-white text-xs font-semibold cursor-pointer self-start"
        >
          <Download className="w-4 h-4 text-[#C5A059]" />
          Exporter rapport CSV
        </button>
      </div>

      {/* Period filter bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-2">
        {periodTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangePeriod(t.id)}
            className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              period === t.id
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 ml-auto text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => onChangeCustomFrom(e.target.value)}
              className="h-8 px-2 border border-slate-300 rounded-lg"
            />
            <span>→</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => onChangeCustomTo(e.target.value)}
              className="h-8 px-2 border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={onApplyCustom}
              className="h-8 px-3 rounded-lg bg-[#0B132B] text-white font-semibold cursor-pointer"
            >
              Appliquer
            </button>
          </div>
        )}
      </div>

      {/* Headline financial totals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">CA encaissé (période)</p>
          <p className="font-display text-xl font-bold text-[#2563EB] tabular-nums mt-1">
            {formatXaf(kpis.periodRevenueXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">CA total cumulé</p>
          <p className="font-display text-xl font-bold text-[#0B132B] tabular-nums mt-1">
            {formatXaf(kpis.totalRevenueXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Frais collectés (période)</p>
          <p className="font-display text-xl font-bold text-[#A9833C] tabular-nums mt-1">
            {formatXaf(kpis.periodServiceFeesXaf, 'fr')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net encaissé (hors frais)</p>
          <p className="font-display text-xl font-bold text-emerald-700 tabular-nums mt-1">
            {formatXaf(kpis.netCollectedXaf, 'fr')}
          </p>
        </div>
      </div>

      {/* 7 Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Évolution du chiffre d'affaires */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            1. Évolution du chiffre d&apos;affaires (FCFA)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries}>
                <defs>
                  <linearGradient id="rptRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 10.5 }} />
                <Tooltip formatter={(v: unknown) => [formatXaf(Number(v || 0), 'fr'), 'CA']} />
                <Area type="monotone" dataKey="revenueXaf" stroke="#2563EB" strokeWidth={2.5} fill="url(#rptRev)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Évolution des commandes */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            2. Évolution des commandes
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10.5 }} />
                <Tooltip />
                <Bar dataKey="orders" name="Commandes" fill="#7C3AED" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Répartition des paiements par moyen */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            3. Répartition par moyen de paiement
          </h2>
          <div className="h-56 flex items-center gap-4">
            <div className="w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donutData} dataKey="percent" nameKey="label" innerRadius={48} outerRadius={70} strokeWidth={0}>
                    {donutData.map((d) => (
                      <Cell key={d.key} fill={d.color} />
                    ))}
                  </Pie>
                  {hasBreakdown && <Tooltip formatter={(v: unknown) => `${v}%`} />}
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-2.5 text-xs">
              {paymentBreakdown.map((b) => (
                <div key={b.key} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-[#0B132B]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                    {b.label}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {b.percent.toFixed(1)}% ({b.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Revenus par formation */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            4. Revenus par formation (LUDO ACADEMY)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueByCourse.map((c) => ({
                  name: c.title.length > 22 ? `${c.title.slice(0, 22)}…` : c.title,
                  revenueXaf: c.revenueXaf,
                }))}
                layout="vertical"
                margin={{ left: 10, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="name" type="category" width={135} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: unknown) => [formatXaf(Number(v || 0), 'fr'), 'Revenus']} />
                <Bar dataKey="revenueXaf" fill="#0B132B" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Frais de service collectés */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            5. Frais de service collectés (FCFA)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries}>
                <defs>
                  <linearGradient id="rptFees" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C5A059" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#C5A059" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 10.5 }} />
                <Tooltip formatter={(v: unknown) => [formatXaf(Number(v || 0), 'fr'), 'Frais']} />
                <Area type="monotone" dataKey="feesXaf" stroke="#C5A059" strokeWidth={2.5} fill="url(#rptFees)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Évolution des inscriptions */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            6. Évolution des inscriptions (LUDO ACADEMY)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10.5 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="enrollments"
                  name="Inscriptions"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 7. Transactions confirmées vs refusées */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-sm font-bold text-[#0B132B] mb-3">
            7. Transactions confirmées vs refusées
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10.5 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="confirmedCount" name="Confirmées" fill="#16A34A" radius={[5, 5, 0, 0]} />
                <Bar dataKey="refusedCount" name="Refusées / annulées" fill="#DC2626" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
