// ============================================
// pages/agent/DemandesAgentPage.tsx
// File d'instruction des demandes et actions de décision.
// ============================================
import { useEffect, useState } from "react";
import { t, libelle } from "../../i18n/index.js";
import { api, ErreurApi } from "../../lib/apiClient.js";
import { repartirErreurs, AUCUNE_ERREUR } from "../../lib/erreursFormulaire.js";
import { Card, EtatVide } from "../../components/atoms/Card.js";
import { BadgeStatut } from "../../components/atoms/Badge.js";
import { Button } from "../../components/atoms/Button.js";
import { SelectField, TextAreaField } from "../../components/atoms/Field.js";
import { Alerte, EtatChargement } from "../../components/atoms/Feedback.js";
import { EnteteAgent, BarreFiltres, PanneauTraitement } from "../../components/layouts/EnteteAgent.js";
import { PieceJointe } from "../../components/molecules/PieceJointe.js";
import { useFluxTempsReel } from "../../hooks/useFluxTempsReel.js";
import { EVENEMENTS_ECRAN } from "../../lib/evenements.js";
import { actionsAgent, conditionsPropositionManquantes, MOTIFS_REJET, MOTIF_REJET_AUTRE } from "../../lib/demandes.js";
import { useAuthStore } from "../../stores/authStore.js";
import { dateCourte, initiales, montant } from "../../lib/format.js";
import type { Demande, Pagine } from "../../types/api.js";

const FILTRES = [
  { valeur: "", libelle: t.commun.voirTout },
  { valeur: "SUBMITTED", libelle: t.demandes.statut.SUBMITTED },
  { valeur: "ASSIGNED", libelle: t.demandes.statut.ASSIGNED },
  { valeur: "IN_REVIEW", libelle: t.demandes.statut.IN_REVIEW },
  { valeur: "PENDING_APPROVAL", libelle: t.demandes.statut.PENDING_APPROVAL },
  { valeur: "AWAITING_PAYMENT", libelle: t.demandes.statut.AWAITING_PAYMENT },
];

export function DemandesAgentPage() {
  const [resultat, setResultat] = useState<Pagine<Demande> | null>(null);
  const [filtre, setFiltre] = useState("");
  const [selection, setSelection] = useState<Demande | null>(null);
  const [motif, setMotif] = useState("");
  // Motif de rejet choisi dans la liste (ticket 108), distinct du détail libre.
  const [motifRejet, setMotifRejet] = useState("");
  const [erreur, setErreur] = useState("");
  // Erreurs de validation du serveur rattachées à leur champ
  const [erreursChamps, setErreursChamps] = useState(AUCUNE_ERREUR.parChamp);
  const [action, setAction] = useState(false);

  // Le rôle décide des gestes ouverts : seul un superviseur approuve une
  // demande proposée (circuit maker-checker).
  const agent = useAuthStore((etat) => etat.agent);
  const estSuperviseur = agent?.role === "DGAM_SUPERVISOR";

  const charger = async (statut: string) => {
    const donnees = await api.get<Pagine<Demande>>(
      `/api/demandes${statut ? `?status=${statut}` : ""}`,
    );
    setResultat(donnees);
  };

  useEffect(() => {
    charger(filtre).catch(() => setErreur(t.commun.erreurReseau));
  }, [filtre]);

  // Un dépôt de document ou une soumission remplit la file pendant que
  // l'agent y travaille, sans rechargement de l'écran.
  useFluxTempsReel({
    evenements: EVENEMENTS_ECRAN.VERIFICATIONS_AGENT,
    surEvenement: function () { void charger(filtre); },
  });

  const executer = async (chemin: string, corps?: unknown) => {
    if (!selection) return;
    setErreur("");
    setErreursChamps(AUCUNE_ERREUR.parChamp);
    setAction(true);
    try {
      await api.post(`/api/demandes/${selection.id}/${chemin}`, corps);
      setSelection(null);
      setMotif("");
      setMotifRejet("");
      await charger(filtre);
    } catch (err) {
      // Une erreur de champ du serveur se pose sous le champ motif, le reste
      // reste dans le bandeau, avec son code de règle comme auparavant.
      const erreurs = repartirErreurs(err, t.commun.erreurReseau);
      setErreursChamps(erreurs.parChamp);
      setErreur(
        erreurs.global && err instanceof ErreurApi && err.regle
          ? `${erreurs.global} (${err.regle})`
          : erreurs.global,
      );
    } finally {
      setAction(false);
    }
  };

  if (!resultat) return <EtatChargement erreur={erreur} surReessai={() => void charger(filtre)} />;

  // Gestes ouverts sur le dossier sélectionné, déduits de la matrice de
  // transitions du serveur plutôt que de listes tenues à la main ici.
  const actions = selection ? actionsAgent(selection) : null;

  // Conditions non réunies pour proposer ce dossier (ticket 110). Tant que la
  // liste n'est pas vide, le bouton « Proposer » est désactivé avec le détail.
  const blocagesProposition = selection ? conditionsPropositionManquantes(selection) : [];

  return (
    <div>
      <EnteteAgent titre={t.navigation.demandes}
        sousTitre={`${resultat.total} ${t.agent.dossiersDansLaFile}`} icone="demandes" />

      <div className="space-y-4">
        <BarreFiltres filtres={FILTRES} actif={filtre} onChange={setFiltre} />
        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

        {resultat.items.length === 0 ? <EtatVide message={t.agent.aucuneDemande} /> : (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-bordure bg-fond text-left">
                  {[t.agent.marin, t.agent.nature, t.agent.statut, t.demandes.fraisDossier, t.agent.depot].map(function (col) {
                    return <th key={col} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-wide text-ardoise">{col}</th>;
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-bordure">
                {resultat.items.map(function afficherLigne(demande) {
                  return (
                    <tr key={demande.id} onClick={function () { setSelection(demande); setMotif(""); setMotifRejet(""); setErreur(""); setErreursChamps(AUCUNE_ERREUR.parChamp); }}
                      className="cursor-pointer transition-colors hover:bg-fond">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-[9px] font-bold text-white">
                            {initiales(demande.marin ? demande.marin.fullName : "")}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-navy">{demande.marin ? demande.marin.fullName : ""}</p>
                            <p className="matricule text-[10px] text-ardoise">{demande.marin?.matricule ?? demande.reference}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] text-navy/80">{demande.certificateType.label}</p>
                        <p className="text-[10px] text-ardoise">{libelle(t.demandes.type, demande.type)}</p>
                      </td>
                      <td className="px-4 py-3"><BadgeStatut statut={demande.status} libelle={libelle(t.demandes.statut, demande.status)} /></td>
                      <td className="px-4 py-3 text-[13px] font-medium text-navy">
                        {demande.feeAmount > 0 ? montant(demande.feeAmount, demande.currency) : t.demandes.gratuit}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-ardoise">{dateCourte(demande.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}

        {selection && actions && (
          <PanneauTraitement
            titre={selection.certificateType.label}
            sousTitre={`${selection.reference}, ${selection.marin ? selection.marin.fullName : ""}`}
            onFermer={function () { setSelection(null); }}
          >
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between border-b border-bordure pb-2">
                <dt className="text-ardoise">{t.demandes.typeDemande}</dt>
                <dd className="font-medium text-navy">{libelle(t.demandes.type, selection.type)}</dd>
              </div>
              <div className="flex justify-between border-b border-bordure pb-2">
                <dt className="text-ardoise">{t.demandes.fraisDossier}</dt>
                <dd className="font-medium text-navy">
                  {selection.feeAmount > 0 ? montant(selection.feeAmount, selection.currency) : t.demandes.gratuit}
                </dd>
              </div>
              <div className="flex justify-between border-b border-bordure pb-2">
                <dt className="text-ardoise">{t.agent.soumisePar}</dt>
                <dd className="font-medium text-navy">{selection.submittedByRole}</dd>
              </div>
            </dl>

            {selection.reason && <Alerte ton="info">{selection.reason}</Alerte>}

            {/* Commentaire laissé par le superviseur en renvoyant le dossier
                à l'instruction (ticket 109). Visible tant que le dossier est
                en examen, jamais côté marin. */}
            {selection.status === "IN_REVIEW" && selection.decisionReason && (
              <Alerte ton="alerte" titre={t.agent.renvoyeParSuperviseur}>
                {selection.decisionReason}
              </Alerte>
            )}

            {/* Pièces jointes du dossier, consultables et téléchargeables. */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-navy">{t.agent.piecesJointes}</p>
              {selection.attachments.length === 0 ? (
                <p className="text-[11px] text-ardoise">{t.agent.aucunePieceJointe}</p>
              ) : (
                selection.attachments.map(function afficherPiece(piece) {
                  return <PieceJointe key={piece.id} fileUrl={piece.fileUrl} nom={piece.fileName} />;
                })
              )}
            </div>

            {/* Motif de rejet en liste (ticket 108). Présent dès qu'un rejet
                est possible pour cet acteur ; le détail se saisit en dessous. */}
            {actions.rejeter && (selection.status !== "PENDING_APPROVAL" || estSuperviseur) && (
              <SelectField label={t.agent.motifRejet} value={motifRejet}
                onChange={(e) => setMotifRejet(e.target.value)}>
                <option value="">{t.agent.motifRejetChoisir}</option>
                {MOTIFS_REJET.map(function (code) {
                  return <option key={code} value={code}>{t.agent.motifsRejet[code]}</option>;
                })}
              </SelectField>
            )}

            {/* Champ libre partagé : détail du rejet, commentaire de renvoi,
                ou pièces demandées au marin selon le bouton actionné. */}
            <TextAreaField label={t.agent.champTraitement} aide={t.agent.champTraitementAide}
              erreur={erreursChamps.detail ?? erreursChamps.commentaire ?? erreursChamps.message ?? erreursChamps.reason}
              value={motif} onChange={(e) => setMotif(e.target.value)} />

            {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

            {/* Ce que l'agent doit faire maintenant, avant les boutons :
                l'enchaînement des étapes se lit, il ne se devine pas. */}
            <Alerte ton={actions.clos ? "info" : "alerte"}>
              {libelle(t.agent.prochaineEtapeAgent, selection.status)}
            </Alerte>

            {/* Pourquoi « Proposer » est désactivé, le cas échéant (ticket 110). */}
            {!actions.clos && actions.proposer && blocagesProposition.length > 0 && (
              <Alerte ton="alerte" titre={t.agent.propositionBloquee}>
                <ul className="list-disc space-y-0.5 pl-4">
                  {blocagesProposition.map(function (code) {
                    return <li key={code}>{t.agent.blocageProposition[code]}</li>;
                  })}
                </ul>
              </Alerte>
            )}

            {/* Condition du champ de précision, écrite au-dessus des boutons
                qu'elle bloque plutôt que laissée à deviner (ticket 74). */}
            {!actions.clos &&
              (actions.demanderComplement || (actions.approuver && estSuperviseur)) &&
              motif.trim().length < 5 && (
              <Alerte ton="info">{t.agent.motifRequisPourGestes}</Alerte>
            )}

            {actions.clos ? (
              <Alerte ton="info">{t.agent.etapeBloquee}</Alerte>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {actions.instruire && (
                  <Button variante="discret" chargement={action} onClick={() => executer("instruction")}>
                    {selection.status === "SUBMITTED"
                      ? t.agent.prendreEnCharge
                      : selection.status === "INFO_REQUESTED"
                        ? t.agent.reprendreInstruction
                        : t.agent.instruire}
                  </Button>
                )}
                {actions.demanderComplement && (
                  <Button variante="discret" chargement={action} disabled={motif.trim().length < 5}
                    onClick={() => executer("complement", { message: motif })}>
                    {t.agent.demanderPieces}
                  </Button>
                )}
                {/* Le rejet d'un dossier déjà proposé revient au superviseur.
                    Il exige un motif de la liste ; « Autre » impose un détail. */}
                {actions.rejeter && (selection.status !== "PENDING_APPROVAL" || estSuperviseur) && (
                  <Button variante="danger" chargement={action}
                    disabled={!motifRejet || (motifRejet === MOTIF_REJET_AUTRE && motif.trim().length < 5)}
                    onClick={() => executer("rejet", { motifCode: motifRejet, detail: motif.trim() || undefined })}>
                    {t.agent.rejeter}
                  </Button>
                )}
                {/* Troisième issue du superviseur : renvoyer le dossier proposé
                    à l'instructeur avec un commentaire obligatoire (ticket 109). */}
                {actions.approuver && estSuperviseur && (
                  <Button variante="secondaire" chargement={action} disabled={motif.trim().length < 5}
                    onClick={() => executer("renvoi", { commentaire: motif })}>
                    {t.agent.renvoyer}
                  </Button>
                )}
                {/* L'instructeur propose la validation, il ne délivre pas. Le
                    bouton reste désactivé tant qu'une condition manque (ticket 110). */}
                {actions.proposer && (
                  <Button variante="succes" chargement={action}
                    disabled={blocagesProposition.length > 0}
                    onClick={() => executer("proposition", { reason: motif || undefined })}>
                    {t.agent.proposer}
                  </Button>
                )}
                {/* L'approbation finale est réservée au superviseur, et jamais
                    sur un dossier qu'il a lui-même proposé (R6). */}
                {actions.approuver && estSuperviseur && selection.assignedTo?.id !== agent?.id && (
                  <Button variante="succes" chargement={action}
                    onClick={() => executer("approbation", { reason: motif || undefined })}>
                    {t.agent.approuver}
                  </Button>
                )}
              </div>
            )}

            {/* Encaissement au guichet : seul geste ouvert tant que les frais
                dus ne sont pas réglés, l'instruction étant bloquée par R8. */}
            {actions.encaisser && (
              <Button variante="secondaire" pleineLargeur chargement={action}
                onClick={() => executer("encaissement")}>
                {t.agent.encaisser}
              </Button>
            )}
          </PanneauTraitement>
        )}
      </div>
    </div>
  );
}