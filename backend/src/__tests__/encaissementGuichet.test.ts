// ============================================
// __tests__/encaissementGuichet.test.ts
// Règlement en espèces au guichet, différé jusqu'à l'encaissement.
//
// Le marin qui choisit « espèces au guichet » ne règle rien à l'écran : le
// paiement reste en attente. Le Mobile Money, lui, reste confirmé à
// l'initiation. Les deux fournisseurs sont testés seuls, sans base.
// ============================================
import { describe, it, expect } from "vitest";
import { cashDeskProvider, sandboxMobileMoneyProvider } from "../services/payment/SandboxProviders.js";

const DEMANDE = {
  reference: "REN-TEST-0001",
  montant: 30000,
  devise: "XOF",
  description: "Frais de dossier",
};

describe("Règlement au guichet, paiement différé", () => {
  // Le défaut du ticket : le guichet était confirmé à l'initiation, la
  // demande avançait sans qu'aucune espèce n'ait été remise.
  it("laisse le règlement au guichet en attente", async () => {
    const resultat = await cashDeskProvider.initier(DEMANDE);
    expect(resultat.statut).toBe("PENDING");
  });

  // Mobile Money n'est pas touché : il reste confirmé tout de suite.
  it("confirme le Mobile Money à l'initiation", async () => {
    const resultat = await sandboxMobileMoneyProvider.initier({
      ...DEMANDE,
      operateur: "ORANGE_MONEY",
    });
    expect(resultat.statut).toBe("PAID");
  });
});