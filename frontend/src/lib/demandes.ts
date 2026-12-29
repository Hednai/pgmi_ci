// ============================================
// lib/demandes.ts
// Actions ouvertes à un agent sur une demande, selon son état.
//
// Miroir de REQUEST_TRANSITIONS de backend/src/domain/status.ts, sur le
// même principe que lib/evenements.ts. Les trois listes de statuts qui
// vivaient dans l'écran avaient divergé de la matrice : un dossier en
// attente de pièces complémentaires n'ouvrait plus aucun bouton, alors que
// le serveur accepte d'en reprendre l'instruction ou de le rejeter.
//
// Le serveur reste seul juge : ce fichier ne sert qu'à ne pas proposer un
// geste qui serait refusé, et à ne pas cacher un geste qui serait accepté.
// ============================================
import type { Demande } from "../types/api.js";

// Statuts d'une demande, recopiés du domaine serveur.
export const REQUEST_STATUS = {
  SUBMITTED: "SUBMITTED",
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  ASSIGNED: "ASSIGNED",
  IN_REVIEW: "IN_REVIEW",
  INFO_REQUESTED: "INFO_REQUESTED",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  DOCUMENT_AVAILABLE: "DOCUMENT_AVAILABLE",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

// Motifs de rejet, recopiés de backend/src/domain/motifsRejet.ts (ticket 108).
// Le libellé lisible vit dans l'i18n (t.agent.motifsRejet), ce fichier ne
// porte que les codes, comme pour les statuts.
export const MOTIFS_REJET: string[] = [
  "PIECES_ILLISIBLES",
  "PIECES_NON_CONFORMES",
  "DOCUMENT_SOURCE_INVALIDE",
  "IDENTITE_INCOHERENTE",
  "CONDITIONS_NON_REMPLIES",
  "DOUBLON",
  "AUTRE",
];

// « Autre » exige un détail obligatoire, à l'image de la validation serveur.
export const MOTIF_REJET_AUTRE = "AUTRE";

// Matrice des transitions autorisées, recopiée du domaine serveur.
export const TRANSITIONS_DEMANDE: Record<string, string[]> = {
  SUBMITTED: ["AWAITING_PAYMENT", "ASSIGNED", "CANCELLED"],
  AWAITING_PAYMENT: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_REVIEW", "INFO_REQUESTED", "REJECTED"],
  IN_REVIEW: ["INFO_REQUESTED", "PENDING_APPROVAL", "REJECTED"],
  INFO_REQUESTED: ["IN_REVIEW", "REJECTED", "CANCELLED"],
  PENDING_APPROVAL: ["APPROVED", "IN_REVIEW", "REJECTED"],
  APPROVED: ["DOCUMENT_AVAILABLE"],
  DOCUMENT_AVAILABLE: [],
  REJECTED: [],
  CANCELLED: [],
};

// Statuts depuis lesquels le serveur accepte d'entrer ou de revenir en
// instruction. SUBMITTED et AWAITING_PAYMENT passent d'abord par ASSIGNED,
// le serveur parcourt l'étape manquante lui-même.
const STATUTS_VERS_INSTRUCTION: string[] = [
  REQUEST_STATUS.SUBMITTED,
  REQUEST_STATUS.AWAITING_PAYMENT,
  REQUEST_STATUS.ASSIGNED,
  REQUEST_STATUS.INFO_REQUESTED,
];

// Statuts depuis lesquels une décision finale est proposée. Le dossier a
// été ouvert par un agent, les pièces ont pu être examinées.
const STATUTS_DECISION: string[] = [
  REQUEST_STATUS.ASSIGNED,
  REQUEST_STATUS.IN_REVIEW,
  REQUEST_STATUS.INFO_REQUESTED,
];

// Conditions de proposition, recopiées de backend/src/domain/conditionsProposition.ts
// (ticket 110). Le libellé vit dans l'i18n (t.agent.blocageProposition).
export const CONDITION_PROPOSITION = {
  FRAIS_NON_REGLES: "FRAIS_NON_REGLES",
  DOCUMENT_SOURCE_MANQUANT: "DOCUMENT_SOURCE_MANQUANT",
  PIECE_MANQUANTE: "PIECE_MANQUANTE",
  MANQUEMENT_OUVERT: "MANQUEMENT_OUVERT",
} as const;

// Types de demande qui renouvellent ou remplacent un document : le document
// source en est la pièce obligatoire. La première délivrance exige à la
// place une pièce justificative jointe.
const TYPES_AVEC_DOCUMENT_SOURCE: string[] = ["RENEWAL", "DUPLICATE", "UPGRADE"];

// Conditions non réunies pour proposer ce dossier. Liste vide : proposable.
// Même logique que le serveur, qui refuse une proposition incomplète.
export const conditionsPropositionManquantes = (demande: Demande): string[] => {
  const manquantes: string[] = [];

  if (demande.feeAmount > 0 && !fraisRegles(demande)) {
    manquantes.push(CONDITION_PROPOSITION.FRAIS_NON_REGLES);
  }

  if (TYPES_AVEC_DOCUMENT_SOURCE.includes(demande.type)) {
    if (!demande.sourceDocumentId) {
      manquantes.push(CONDITION_PROPOSITION.DOCUMENT_SOURCE_MANQUANT);
    }
  } else if (demande.attachments.length === 0) {
    manquantes.push(CONDITION_PROPOSITION.PIECE_MANQUANTE);
  }

  if (demande.status === REQUEST_STATUS.INFO_REQUESTED) {
    manquantes.push(CONDITION_PROPOSITION.MANQUEMENT_OUVERT);
  }

  return manquantes;
};

export interface ActionsAgent {
  // Prendre en charge le dossier, ou reprendre son examen
  instruire: boolean;
  // Demander des pièces complémentaires au marin
  demanderComplement: boolean;
  // Rejeter le dossier, motif obligatoire
  rejeter: boolean;
  // Proposer la validation au superviseur (l'instructeur ne délivre pas)
  proposer: boolean;
  // Approuver une demande proposée et délivrer le document (superviseur)
  approuver: boolean;
  // Encaisser les frais au guichet
  encaisser: boolean;
  // Aucun geste possible : le dossier est définitivement traité
  clos: boolean;
}

// Les frais dus bloquent l'instruction et la décision (R8). Une demande
// gratuite n'est jamais bloquée.
export const fraisRegles = (demande: Demande): boolean =>
  demande.feeAmount <= 0 ||
  demande.payments.some((paiement) => paiement.status === "PAID");

const peutAller = (statut: string, cible: string): boolean =>
  (TRANSITIONS_DEMANDE[statut] ?? []).includes(cible);

export const actionsAgent = (demande: Demande): ActionsAgent => {
  const statut = demande.status;
  const regle = fraisRegles(demande);
  const cibles = TRANSITIONS_DEMANDE[statut] ?? [];

  // Un dossier dont aucune transition ne dépend encore d'un agent est clos.
  // APPROVED n'ouvre que sur DOCUMENT_AVAILABLE, produit par la plateforme.
  const clos =
    cibles.length === 0 || statut === REQUEST_STATUS.APPROVED;

  return {
    instruire: !clos && regle && STATUTS_VERS_INSTRUCTION.includes(statut),
    demanderComplement:
      !clos && regle && peutAller(statut, REQUEST_STATUS.INFO_REQUESTED),
    rejeter: !clos && peutAller(statut, REQUEST_STATUS.REJECTED),
    // La proposition reste réservée aux dossiers déjà pris en charge. Le
    // bouton reste visible même quand une condition manque : il est alors
    // désactivé avec l'explication (ticket 110), plutôt que caché. Les
    // conditions elles-mêmes sont calculées par conditionsPropositionManquantes.
    proposer: !clos && STATUTS_DECISION.includes(statut),
    // L'approbation finale n'est ouverte que sur un dossier déjà proposé. La
    // réserve au superviseur se fait dans l'écran, à partir de son rôle.
    approuver: !clos && statut === REQUEST_STATUS.PENDING_APPROVAL,
    encaisser: !clos && !regle,
    clos,
  };
};