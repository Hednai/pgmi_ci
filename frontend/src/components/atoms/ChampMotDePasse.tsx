// ============================================
// components/atoms/ChampMotDePasse.tsx
// Champ mot de passe avec bascule afficher/masquer.
// Partagé par la connexion marin, l'inscription et la réinitialisation.
// ============================================
import { useId, useState } from "react";
import { t } from "../../i18n/index.js";
import { Icone } from "./Icone.js";

interface ProprietesChampMotDePasse {
  label: string;
  aide?: string;
  erreur?: string;
  value: string;
  autoComplete?: string;
  obligatoire?: boolean;
  onChange: (evenement: React.ChangeEvent<HTMLInputElement>) => void;
  onKeyDown?: (evenement: React.KeyboardEvent<HTMLInputElement>) => void;
}

export function ChampMotDePasse({
  label,
  aide,
  erreur,
  value,
  autoComplete,
  obligatoire,
  onChange,
  onKeyDown,
}: ProprietesChampMotDePasse) {
  const [visible, setVisible] = useState(false);
  // Libellé associé au champ par un identifiant unique, comme dans Field.tsx :
  // cliquer le libellé cible le champ et le lecteur d'écran l'annonce.
  const identifiant = useId();

  return (
    <div>
      <label htmlFor={identifiant} className="text-sm font-semibold text-navy">
        {label} {obligatoire && <span className="text-erreur">*</span>}
      </label>

      {/* Bordure rouge en cas d'erreur, alignée sur InputField */}
      <div className={`mt-1.5 flex items-center gap-2 rounded-xl bg-fond px-3.5 py-3 ${erreur ? "border border-erreur" : ""}`}>
        <input
          id={identifiant}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          aria-invalid={Boolean(erreur)}
          className="w-full bg-transparent text-sm font-medium text-navy outline-none"
        />
        <button
          type="button"
          onClick={function () {
            setVisible(!visible);
          }}
          className="shrink-0 text-ardoise transition-colors hover:text-navy"
          aria-label={visible ? t.auth.masquerMotDePasse : t.auth.afficherMotDePasse}
        >
          {/* L'icône seule : la phrase occupait la moitié du champ sur un
              écran de téléphone et poussait la saisie hors de vue. Le
              libellé reste porté par aria-label pour les lecteurs d'écran. */}
          <Icone nom={visible ? "oeilFerme" : "oeilOuvert"} taille={18} />
        </button>
      </div>

      {/* L'aide s'efface au profit de l'erreur quand il y en a une */}
      {aide && !erreur && <p className="mt-1.5 text-xs text-ardoise">{aide}</p>}
      {erreur && <p className="mt-1.5 text-xs font-medium text-erreur">{erreur}</p>}
    </div>
  );
}