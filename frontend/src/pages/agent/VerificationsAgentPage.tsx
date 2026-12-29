// ============================================
// pages/agent/VerificationsAgentPage.tsx
// Files de contrôle : documents déposés et embarquements déclarés.
//
// Les deux files sont réunies sur un seul écran : c'est le même geste métier,
// contrôler une pièce et décider si elle fait foi.
//
// Les justificatifs passent par PieceJointe : la route /uploads exige un
// en-tête d'authentification et journalise chaque consultation (R14). Les
// liens HTML qui figuraient ici n'envoyaient aucun jeton et visaient le
// domaine du frontend : l'agent ne voyait jamais la pièce qu'il devait
// contrôler.
// ============================================
import { useEffect, useState } from "react";
import { t } from "../../i18n/index.js";
import { api } from "../../lib/apiClient.js";
import { repartirErreurs, AUCUNE_ERREUR } from "../../lib/erreursFormulaire.js";
import { Card, EtatVide } from "../../components/atoms/Card.js";
import { Button } from "../../components/atoms/Button.js";
import { InputField } from "../../components/atoms/Field.js";
import { Alerte, EtatChargement } from "../../components/atoms/Feedback.js";
import { Icone } from "../../components/atoms/Icone.js";
import { EnteteAgent, BarreFiltres } from "../../components/layouts/EnteteAgent.js";
import { PieceJointe } from "../../components/molecules/PieceJointe.js";
import { useFluxTempsReel } from "../../hooks/useFluxTempsReel.js";
import { EVENEMENTS_ECRAN } from "../../lib/evenements.js";
import { dateCourte, initiales, nomComplet } from "../../lib/format.js";
import type { DocumentMaritime, Embarquement, Pagine } from "../../types/api.js";

type Onglet = "documents" | "embarquements";

export function VerificationsAgentPage() {
  const [onglet, setOnglet] = useState<Onglet>("documents");
  const [documents, setDocuments] = useState<Pagine<DocumentMaritime> | null>(null);
  const [embarquements, setEmbarquements] = useState<Pagine<Embarquement> | null>(null);
  const [methode, setMethode] = useState("");
  const [erreur, setErreur] = useState("");
  // Erreurs de validation du serveur rattachées à leur champ
  const [erreursChamps, setErreursChamps] = useState(AUCUNE_ERREUR.parChamp);
  const [action, setAction] = useState<string | null>(null);

  const charger = async () => {
    const [listeDocuments, listeEmbarquements] = await Promise.all([
      api.get<Pagine<DocumentMaritime>>("/api/documents/a-verifier"),
      api.get<Pagine<Embarquement>>("/api/sea-service/a-verifier"),
    ]);
    setDocuments(listeDocuments);
    setEmbarquements(listeEmbarquements);
  };

  useEffect(() => {
    charger().catch(() => setErreur(t.commun.erreurReseau));
  }, []);

  // Un dépôt de document ou une soumission d'embarquement remplit la file
  // pendant que l'agent y travaille, sans rechargement de l'écran.
  useFluxTempsReel({
    evenements: EVENEMENTS_ECRAN.VERIFICATIONS_AGENT,
    surEvenement: function () { void charger(); },
  });

  const agir = async (chemin: string, identifiant: string, corps?: unknown) => {
    setErreur("");
    setErreursChamps(AUCUNE_ERREUR.parChamp);
    setAction(identifiant);
    try {
      await api.post(chemin, corps);
      setMethode("");
      await charger();
    } catch (err) {
      // Une erreur de champ du serveur se pose sous le champ saisi, le reste
      // (règle métier, réseau) reste dans le bandeau.
      const erreurs = repartirErreurs(err, t.commun.erreurReseau);
      setErreursChamps(erreurs.parChamp);
      setErreur(erreurs.global);
    } finally {
      setAction(null);
    }
  };

  if (!documents || !embarquements) return <EtatChargement erreur={erreur} surReessai={() => void charger()} />;

  return (
    <div>
      <EnteteAgent titre={t.navigation.verifications}
        sousTitre={`${documents.total + embarquements.total} ${t.agent.piecesAControler}`}
        icone="verifications" />

      <div className="space-y-4">
        <BarreFiltres
          filtres={[
            { valeur: "documents", libelle: t.navigation.documents, compte: documents.total },
            { valeur: "embarquements", libelle: t.navigation.serviceMer, compte: embarquements.total },
          ]}
          actif={onglet}
          onChange={function (valeur) { setOnglet(valeur as Onglet); }}
        />

        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

        {onglet === "documents" && (
          documents.items.length === 0 ? <EtatVide message={t.commun.aucunResultat} /> : (
            <div className="space-y-2">
              <InputField label={t.agent.methodeVerification} aide={t.agent.methodeAide}
                erreur={erreursChamps.methode ?? erreursChamps.reason}
                value={methode} onChange={(e) => setMethode(e.target.value)} />

              {/* Les boutons restent désactivés tant que la méthode n'est pas
                  saisie : sans ce rappel, l'agent ne voit pas pourquoi. */}
              {methode.trim().length < 3 && (
                <p className="text-[11px] font-medium text-orange-ci">{t.agent.methodeRequise}</p>
              )}

              {documents.items.map((document) => (
                <Card key={document.id} className="space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-[10px] font-bold text-white">
                      {initiales(nomComplet(document.marin))}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy">{document.certificateType.label}</p>
                      <p className="mt-0.5 truncate text-xs text-ardoise">
                        {nomComplet(document.marin)}
                        {document.marin?.matricule ? `, ${document.marin.matricule}` : ""}
                      </p>
                      <p className="matricule mt-0.5 text-xs text-ardoise">
                        {document.number ?? "\u2014"}, {dateCourte(document.expiryDate)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ardoise">
                        {t.agent.deposeLe} {dateCourte(document.createdAt)}
                      </p>
                    </div>
                  </div>

                  {/* Un document du même type fait déjà foi : le vérifier le
                      remplacerait. L'agent est averti mais garde la main. */}
                  {document.documentEnVigueurExiste && (
                    <p className="rounded-lg bg-alerte-soft/40 px-3 py-2 text-[11px] font-medium text-orange-ci">
                      {t.agent.documentDejaEnVigueur}
                    </p>
                  )}

                  <PieceJointe
                    fileUrl={document.fileUrl}
                    nom={`${document.certificateType.code}-${document.number ?? document.id}`}
                    libelleLien={t.documents.fichier}
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <Button variante="succes" taille="sm" chargement={action === document.id}
                      disabled={methode.trim().length < 3}
                      onClick={() => agir(`/api/documents/${document.id}/verification`, document.id, { methode })}>
                      {t.agent.verifier}
                    </Button>
                    <Button variante="danger" taille="sm" chargement={action === document.id}
                      disabled={methode.trim().length < 5}
                      onClick={() => agir(`/api/documents/${document.id}/rejet`, document.id, { reason: methode })}>
                      {t.agent.rejeter}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )
        )}

        {onglet === "embarquements" && (
          embarquements.items.length === 0 ? <EtatVide message={t.commun.aucunResultat} /> : (
            <div className="space-y-2">
              {/* Un seul champ pour les deux gestes écrits : le motif de
                  rejet et le message de pièces complémentaires. */}
              <InputField label={t.agent.messageComplement} aide={t.agent.messageComplementAide}
                erreur={erreursChamps.methode ?? erreursChamps.reason}
                value={methode} onChange={(e) => setMethode(e.target.value)} />

              {embarquements.items.map((embarquement) => (
                <Card key={embarquement.id} className="space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-sea text-white">
                      <Icone nom="navire" taille={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy">{embarquement.vesselName}</p>
                      <p className="mt-0.5 truncate text-xs text-ardoise">
                        {nomComplet(embarquement.marin)}
                        {embarquement.marin?.matricule ? `, ${embarquement.marin.matricule}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-ardoise">
                        {dateCourte(embarquement.startDate)} au{" "}
                        {dateCourte(embarquement.endDate)}, {embarquement.days} {t.commun.jours}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ardoise">
                        {t.agent.declareLe} {dateCourte(embarquement.createdAt)}
                      </p>
                    </div>
                  </div>

                  {/* Toutes les pièces du dossier, et non la seule pièce
                      historique : l'agent décide sur l'ensemble de ce que le
                      marin a déposé. */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-navy">{t.pieces.titreDossier}</p>

                    {(embarquement.proofs ?? []).map(function afficherPiece(piece) {
                      return <PieceJointe key={piece.id} fileUrl={piece.fileUrl} nom={piece.fileName} />;
                    })}

                    {/* Pièce antérieure à la gestion multi-pièces */}
                    {embarquement.proofUrl && (embarquement.proofs ?? []).length === 0 && (
                      <PieceJointe fileUrl={embarquement.proofUrl} libelleLien={t.serviceMer.joindrePreuve} />
                    )}

                    {!embarquement.proofUrl && (embarquement.proofs ?? []).length === 0 && (
                      <p className="text-[11px] text-ardoise">{t.pieces.aucunFichier}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button variante="succes" taille="sm" chargement={action === embarquement.id}
                      onClick={() => agir(`/api/sea-service/${embarquement.id}/verification`, embarquement.id)}>
                      {t.agent.verifier}
                    </Button>
                    <Button variante="danger" taille="sm" chargement={action === embarquement.id}
                      disabled={methode.trim().length < 5}
                      onClick={() => agir(`/api/sea-service/${embarquement.id}/rejet`, embarquement.id, { reason: methode })}>
                      {t.agent.rejeter}
                    </Button>
                  </div>

                  {/* Troisième issue : le dossier revient au marin sans être
                      refusé. Un justificatif illisible ne mérite pas un rejet,
                      qui oblige le marin à tout reprendre. Le message exige
                      dix caractères, il est envoyé tel quel. */}
                  <Button variante="discret" taille="sm" pleineLargeur
                    chargement={action === embarquement.id}
                    disabled={methode.trim().length < 10}
                    onClick={() => agir(`/api/sea-service/${embarquement.id}/complement`, embarquement.id, { reason: methode })}>
                    {t.agent.demanderComplement}
                  </Button>

                  <p className="text-[11px] leading-relaxed text-ardoise">
                    {t.agent.rejetRecours}
                  </p>
                </Card>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}