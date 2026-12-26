// ============================================
// __tests__/paiementCanal.test.ts
// Canaux de reglement acceptes par l'API.
//
// Le frontend envoyait ESPECES la ou le schema n'accepte que CASH : le
// reglement au guichet repartait en 400 sans qu'aucun test ne le voie. Le
// schema est teste seul, sans base de donnees.
// ============================================
import { describe, it, expect } from "vitest";
import { reglementSchema } from "../services/payment/payment.validation.js";
import { PAYMENT_CHANNEL } from "../domain/status.js";

describe("Schema de reglement, canaux acceptes", () => {
  // Le defaut du ticket 66 : un code de canal inconnu du serveur.
  it("refuse ESPECES, qui n'est pas un canal du serveur", () => {
    expect(reglementSchema.safeParse({ canal: "ESPECES" }).success).toBe(false);
  });

  // Cas nominal du reglement au guichet : aucun operateur n'est attendu.
  it("accepte CASH sans operateur", () => {
    expect(reglementSchema.safeParse({ canal: PAYMENT_CHANNEL.CASH }).success).toBe(true);
  });

  // Mobile Money sans operateur : la demande est incomplete, le refus doit
  // porter sur le champ operateur pour que l'ecran sache quoi signaler.
  it("refuse MOBILE_MONEY sans operateur", () => {
    const resultat = reglementSchema.safeParse({ canal: PAYMENT_CHANNEL.MOBILE_MONEY });
    expect(resultat.success).toBe(false);
    if (!resultat.success) {
      expect(resultat.error.issues[0].path).toEqual(["operateur"]);
    }
  });

  // Cas nominal du Mobile Money.
  it("accepte MOBILE_MONEY avec un operateur connu", () => {
    const resultat = reglementSchema.safeParse({
      canal: PAYMENT_CHANNEL.MOBILE_MONEY,
      operateur: "ORANGE_MONEY",
      telephonePayeur: "+2250701020304",
    });
    expect(resultat.success).toBe(true);
  });

  // Un operateur hors liste ne doit jamais atteindre le fournisseur.
  it("refuse un operateur inconnu", () => {
    const resultat = reglementSchema.safeParse({
      canal: PAYMENT_CHANNEL.MOBILE_MONEY,
      operateur: "BITCOIN",
    });
    expect(resultat.success).toBe(false);
  });
});