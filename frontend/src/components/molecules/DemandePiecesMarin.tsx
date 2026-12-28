// ============================================
// components/molecules/DemandePiecesMarin.tsx
// Pièces complémentaires demandées au marin par un agent.
//
// Le marin lit ce que la DGAM lui demande, dépose les fichiers attendus et
// peut retirer une pièce tant qu'elle n'a pas été traitée. La demande reste
// affichée tant qu'elle n'est pas levée côté agent.
// ============================================
import { useEffect, useState } from "react";
import { t } from "../../i18n/index.js";
import { api, lireFichier, ErreurApi } from "../../lib/apiClient.js";
import { dateCourte } from "../../lib/format.js";
import {
  obtenirContraintesDepot,
  tailleLisible,
} from "../../lib/contraintesDepot.js";
import type { ContraintesDepot } from "../../lib/contraintesDepot.js";
import { Icone } from "../atoms/Icone.js";
import { Alerte } from "../atoms/Feedback.js";
import type { PieceMarin } from "../../types/api.js";

interface Proprietes {
  // Message et date de la demande, lus sur le dossier du marin.
  message: string;
  demandeeLe: string | null;
}

export function DemandePiecesMarin({ message, demandeeLe }: Proprietes) {
  const [pieces, setPieces] = useState<PieceMarin[] | null>(null);
  const [contraintes, setContraintes] = useState<ContraintesDepot | null>(null);
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(function charger() {
    Promise.all([
      api.get<PieceMarin[]>("/api/marins/me/pieces"),
      obtenirContraintesDepot(),
    ])
      .then(function ([liste, limites]) {
        setPieces(liste);
        setContraintes(limites);
      })
      .catch(function () {
        setErreur(t.commun.erreurReseau);
      });
  }, []);

  async function deposer(fichier: File) {
    setErreur("");
    setEnCours(true);
    try {
      const liste = await api.post<PieceMarin[]>("/api/marins/me/pieces", {
        fichier: await lireFichier(fichier),
      });
      setPieces(liste);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : t.commun.erreurReseau);
    } finally {
      setEnCours(false);
    }
  }

  async function retirer(pieceId: string) {
    setErreur("");
    try {
      const liste = await api.delete<PieceMarin[]>(`/api/marins/me/pieces/${pieceId}`);
      setPieces(liste);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : t.commun.erreurReseau);
    }
  }

  return (
    <section className="rounded-carte border border-bordure bg-alerte-soft/40 p-4">
      <div className="flex items-start gap-2">
        <Icone nom="documents" taille={16} className="mt-0.5 shrink-0 text-orange-ci" />
        <div className="min-w-0 flex-1">
          <p className="font-titre text-sm font-semibold text-navy">{t.demandePieces.titre}</p>
          <p className="mt-1 text-xs leading-relaxed text-ardoise">{t.demandePieces.intro}</p>
          {/* Message exact rédigé par l'agent */}
          <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-xs text-navy">{message}</p>
          {demandeeLe && (
            <p className="mt-1 text-[11px] text-ardoise">
              {t.demandePieces.demandeeLe} {dateCourte(demandeeLe)}
            </p>
          )}
        </div>
      </div>

      {/* Pièces déjà déposées, retirables tant qu'elles n'ont pas été traitées */}
      <div className="mt-3">
        {pieces === null ? (
          <p className="text-[11px] text-ardoise">{t.commun.chargement}</p>
        ) : pieces.length === 0 ? (
          <p className="text-[11px] text-ardoise">{t.demandePieces.aucunePiece}</p>
        ) : (
          <ul className="space-y-1.5">
            {pieces.map(function (piece) {
              return (
                <li key={piece.id} className="flex items-center gap-2">
                  <Icone nom="verifie" taille={13} className="shrink-0 text-teal-sea" />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-navy-light">
                    {piece.fileName}
                    <span className="ml-1 text-ardoise">
                      {t.demandePieces.deposeeLe} {dateCourte(piece.uploadedAt)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="shrink-0 text-[11px] font-medium text-erreur underline"
                    onClick={function () { void retirer(piece.id); }}
                  >
                    {t.commun.retirer}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Champ natif masqué, piloté par un libellé placé à côté : un champ
          enveloppé dans son propre label reçoit le clic deux fois. */}
      {contraintes && (
        <div className="mt-3">
          <input
            id="depot-piece-marin"
            type="file"
            accept={contraintes.typesAcceptes.join(",")}
            disabled={enCours}
            className="hidden"
            onChange={function (evenement) {
              const fichier = evenement.target.files?.[0];
              // Remise à zéro : sans cela, redéposer le même fichier après un
              // retrait ne déclenche aucun événement de changement.
              evenement.target.value = "";
              if (fichier) { void deposer(fichier); }
            }}
          />
          <label
            htmlFor="depot-piece-marin"
            className="inline-block cursor-pointer rounded-lg border border-navy px-3 py-1.5 text-[11px] font-semibold text-navy transition-colors hover:bg-navy-soft"
          >
            {t.demandePieces.ajouterFichier}
          </label>
          <p className="mt-1 text-[10px] text-ardoise">
            {t.demandePieces.contraintes
              .replace("{formats}", contraintes.formats)
              .replace("{taille}", tailleLisible(contraintes.tailleMaxOctets))}
          </p>
        </div>
      )}

      {erreur && (
        <div className="mt-3">
          <Alerte ton="erreur">{erreur}</Alerte>
        </div>
      )}
    </section>
  );
}