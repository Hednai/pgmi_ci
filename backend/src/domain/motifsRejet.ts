// ============================================
// domain/motifsRejet.ts
// Motifs de rejet d'une demande (fiche de poste DGAMP, ticket 108).
//
// Le décideur choisit un motif dans cette liste, puis précise un détail. La
// liste cadre la décision et pourra alimenter des statistiques ; le détail
// explique le cas particulier au marin. Source unique : le frontend recopie
// les mêmes codes.
// ============================================

export const MOTIF_REJET = {
  PIECES_ILLISIBLES: "PIECES_ILLISIBLES",
  PIECES_NON_CONFORMES: "PIECES_NON_CONFORMES",
  DOCUMENT_SOURCE_INVALIDE: "DOCUMENT_SOURCE_INVALIDE",
  IDENTITE_INCOHERENTE: "IDENTITE_INCOHERENTE",
  CONDITIONS_NON_REMPLIES: "CONDITIONS_NON_REMPLIES",
  DOUBLON: "DOUBLON",
  AUTRE: "AUTRE",
} as const;

export type MotifRejet = (typeof MOTIF_REJET)[keyof typeof MOTIF_REJET];

export const MOTIFS_REJET = Object.values(MOTIF_REJET) as MotifRejet[];

// Libellé lisible de chaque motif, envoyé au marin en tête du message de
// rejet. La validation en amont interdit un code hors liste.
export const LIBELLE_MOTIF_REJET: Record<MotifRejet, string> = {
  [MOTIF_REJET.PIECES_ILLISIBLES]: "Pièces justificatives illisibles",
  [MOTIF_REJET.PIECES_NON_CONFORMES]: "Pièces justificatives non conformes",
  [MOTIF_REJET.DOCUMENT_SOURCE_INVALIDE]: "Document à renouveler invalide ou expiré",
  [MOTIF_REJET.IDENTITE_INCOHERENTE]: "Identité incohérente avec le dossier",
  [MOTIF_REJET.CONDITIONS_NON_REMPLIES]: "Conditions réglementaires non remplies",
  [MOTIF_REJET.DOUBLON]: "Demande en doublon",
  [MOTIF_REJET.AUTRE]: "Autre motif",
};

// Lecture défensive : un code inconnu retombe sur lui-même plutôt que de
// produire « undefined » dans le message envoyé au marin.
export const libelleMotifRejet = (code: string): string =>
  LIBELLE_MOTIF_REJET[code as MotifRejet] ?? code;

// Assemble le message de rejet : le libellé du motif, suivi du détail s'il
// a été précisé. Le détail est obligatoire pour « Autre », ce que la
// validation garantit.
export const composerMotifRejet = (code: string, detail?: string): string => {
  const libelle = libelleMotifRejet(code);
  const precision = detail?.trim();
  return precision ? `${libelle} : ${precision}` : libelle;
};