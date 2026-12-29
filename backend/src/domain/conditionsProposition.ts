// ============================================
// domain/conditionsProposition.ts
// Conditions à réunir avant qu'un dossier puisse être proposé à
// l'approbation (fiche de poste DGAMP, ticket 110).
//
// Sur le modèle de piecesServiceMer.ts : cette liste est la seule source de
// vérité. Le serveur refuse une proposition incomplète, le client désactive
// le bouton « Proposer » avec la même explication. Les deux ne peuvent donc
// pas diverger.
//
// L'authenticité des pièces n'est pas évaluée ici : une pièce jointe à une
// demande n'a pas de statut de vérification dans le modèle, contrairement à
// un document officiel. Seule leur présence est contrôlée.
// ============================================
import { REQUEST_TYPE, REQUEST_STATUS } from "./status.js";

export const CONDITION_PROPOSITION = {
  // Frais en ligne dus mais non payés et confirmés
  FRAIS_NON_REGLES: "FRAIS_NON_REGLES",
  // Renouvellement, duplicata ou revalorisation sans document source rattaché
  DOCUMENT_SOURCE_MANQUANT: "DOCUMENT_SOURCE_MANQUANT",
  // Première délivrance sans aucune pièce justificative
  PIECE_MANQUANTE: "PIECE_MANQUANTE",
  // Pièces complémentaires demandées au marin, encore en attente
  MANQUEMENT_OUVERT: "MANQUEMENT_OUVERT",
} as const;

export type ConditionProposition =
  (typeof CONDITION_PROPOSITION)[keyof typeof CONDITION_PROPOSITION];

// Types de demande qui renouvellent ou remplacent un document existant : le
// document source en est alors la pièce obligatoire. La première délivrance,
// qui ne découle d'aucun document, exige à la place une pièce justificative.
export const TYPES_AVEC_DOCUMENT_SOURCE: string[] = [
  REQUEST_TYPE.RENEWAL,
  REQUEST_TYPE.DUPLICATE,
  REQUEST_TYPE.UPGRADE,
];

export interface EtatProposition {
  type: string;
  status: string;
  feeAmount: number;
  // Frais nuls, ou au moins un paiement confirmé
  fraisRegles: boolean;
  sourceDocumentId: string | null;
  nombrePieces: number;
}

// Conditions non réunies, dans l'ordre où elles sont expliquées à l'agent.
// Une liste vide signifie que le dossier peut être proposé.
export const conditionsPropositionManquantes = (
  dossier: EtatProposition,
): ConditionProposition[] => {
  const manquantes: ConditionProposition[] = [];

  // Frais en ligne payés et confirmés (R8)
  if (dossier.feeAmount > 0 && !dossier.fraisRegles) {
    manquantes.push(CONDITION_PROPOSITION.FRAIS_NON_REGLES);
  }

  // Pièce obligatoire selon le type de demande
  if (TYPES_AVEC_DOCUMENT_SOURCE.includes(dossier.type)) {
    if (!dossier.sourceDocumentId) {
      manquantes.push(CONDITION_PROPOSITION.DOCUMENT_SOURCE_MANQUANT);
    }
  } else if (dossier.nombrePieces === 0) {
    manquantes.push(CONDITION_PROPOSITION.PIECE_MANQUANTE);
  }

  // Aucun manquement ouvert : un dossier en attente de pièces complémentaires
  // doit d'abord être repris en instruction.
  if (dossier.status === REQUEST_STATUS.INFO_REQUESTED) {
    manquantes.push(CONDITION_PROPOSITION.MANQUEMENT_OUVERT);
  }

  return manquantes;
};

// Libellé serveur de chaque condition, assemblé dans le message d'erreur si
// une proposition incomplète est tentée directement par l'API. Le frontend a
// ses propres libellés dans l'i18n.
export const LIBELLE_CONDITION: Record<ConditionProposition, string> = {
  [CONDITION_PROPOSITION.FRAIS_NON_REGLES]:
    "les frais en ligne doivent être payés et confirmés",
  [CONDITION_PROPOSITION.DOCUMENT_SOURCE_MANQUANT]:
    "le document à renouveler doit être rattaché à la demande",
  [CONDITION_PROPOSITION.PIECE_MANQUANTE]:
    "au moins une pièce justificative doit être jointe",
  [CONDITION_PROPOSITION.MANQUEMENT_OUVERT]:
    "les pièces complémentaires demandées doivent être reçues, reprenez l'instruction",
};