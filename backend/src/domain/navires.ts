// ============================================
// domain/navires.ts
// Types de navire proposés à la déclaration d'un embarquement.
//
// La liste est figée dans le domaine et servie par les référentiels : le
// formulaire marin la reçoit dans le même appel que les fonctions et les
// certificats, sans route dédiée ni valeur écrite dans l'écran. Le code est
// stocké sur l'embarquement, le libellé français reste la seule chose affichée.
// ============================================

export const TYPE_NAVIRE = {
  PORTE_CONTENEURS: "PORTE_CONTENEURS",
  VRAQUIER: "VRAQUIER",
  PETROLIER: "PETROLIER",
  CHIMIQUIER: "CHIMIQUIER",
  GAZIER: "GAZIER",
  CARGO_GENERAL: "CARGO_GENERAL",
  ROULIER: "ROULIER",
  PORTE_VOITURES: "PORTE_VOITURES",
  NAVIRE_PASSAGERS: "NAVIRE_PASSAGERS",
  FERRY: "FERRY",
  NAVIRE_PECHE: "NAVIRE_PECHE",
  REMORQUEUR: "REMORQUEUR",
  RAVITAILLEUR_OFFSHORE: "RAVITAILLEUR_OFFSHORE",
  DRAGUE: "DRAGUE",
  AUTRE: "AUTRE",
} as const;

export type CodeTypeNavire = (typeof TYPE_NAVIRE)[keyof typeof TYPE_NAVIRE];

// Libellé français de chaque type, seule forme présentée à l'utilisateur.
export const LIBELLE_TYPE_NAVIRE: Record<CodeTypeNavire, string> = {
  [TYPE_NAVIRE.PORTE_CONTENEURS]: "Porte-conteneurs",
  [TYPE_NAVIRE.VRAQUIER]: "Vraquier",
  [TYPE_NAVIRE.PETROLIER]: "Pétrolier",
  [TYPE_NAVIRE.CHIMIQUIER]: "Chimiquier",
  [TYPE_NAVIRE.GAZIER]: "Gazier (GNL, GPL)",
  [TYPE_NAVIRE.CARGO_GENERAL]: "Cargo général",
  [TYPE_NAVIRE.ROULIER]: "Roulier (Ro-Ro)",
  [TYPE_NAVIRE.PORTE_VOITURES]: "Porte-voitures",
  [TYPE_NAVIRE.NAVIRE_PASSAGERS]: "Navire à passagers",
  [TYPE_NAVIRE.FERRY]: "Ferry, transbordeur",
  [TYPE_NAVIRE.NAVIRE_PECHE]: "Navire de pêche",
  [TYPE_NAVIRE.REMORQUEUR]: "Remorqueur",
  [TYPE_NAVIRE.RAVITAILLEUR_OFFSHORE]: "Ravitailleur offshore",
  [TYPE_NAVIRE.DRAGUE]: "Drague",
  [TYPE_NAVIRE.AUTRE]: "Autre",
};

// Liste prête pour une liste déroulante : code stocké, libellé affiché.
// Dérivée de la table des libellés pour qu'aucune source ne puisse diverger.
export const LISTE_TYPES_NAVIRE: { code: CodeTypeNavire; label: string }[] =
  Object.entries(LIBELLE_TYPE_NAVIRE).map(function ([code, label]) {
    return { code: code as CodeTypeNavire, label };
  });

// Libellé français d'un code de type de navire. Retourne le code inchangé si
// le code n'est pas répertorié, et null si aucun type n'est renseigné.
export const libelleTypeNavire = (
  code: string | null | undefined,
): string | null => {
  if (!code) return null;
  return LIBELLE_TYPE_NAVIRE[code as CodeTypeNavire] ?? code;
};