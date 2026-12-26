// ============================================
// lib/paiement.ts
// Canaux de reglement acceptes par l'API.
//
// Les codes ci-dessous sont ceux du schema de validation du serveur
// (domain/status.ts, PAYMENT_CHANNEL). Ils etaient recopies en clair dans
// chaque ecran de paiement : l'ecran des demandes envoyait ESPECES quand le
// serveur n'accepte que CASH, et le reglement partait en 400. Un code ecrit
// a un seul endroit ne peut plus diverger d'un ecran a l'autre.
// ============================================

// Canaux de reglement, alignes sur PAYMENT_CHANNEL cote serveur
export const CANAL_PAIEMENT = {
  MOBILE_MONEY: "MOBILE_MONEY",
  CASH: "CASH",
} as const;

export type CanalPaiement = (typeof CANAL_PAIEMENT)[keyof typeof CANAL_PAIEMENT];

// Moyens de paiement servis par GET /api/demandes/moyens-paiement.
// Partages par l'ecran des demandes et le reglement des prestations.
export interface MoyensPaiement {
  canaux: string[];
  operateurs: string[];
  modeBacASable: boolean;
  guichet: string;
}