import { ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function NotFoundPage() {
  const { navigate, lang } = useApp();

  return (
    <div className="bg-[#F8FAFC] py-28 px-4 text-center">
      <div className="max-w-md mx-auto space-y-5">
        <p className="text-sm font-mono font-semibold text-[#A9833C]">404</p>
        <h1 className="text-3xl font-bold text-[#0B132B]">
          {lang === 'fr' ? 'Page introuvable' : 'Page not found'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {lang === 'fr'
            ? 'L’adresse demandée n’existe pas ou a été déplacée. Revenez à l’accueil pour explorer nos trois pôles.'
            : 'The requested page does not exist or has moved. Return home to explore our three divisions.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {lang === 'fr' ? 'Retour à l’accueil' : 'Return home'}
        </button>
      </div>
    </div>
  );
}
