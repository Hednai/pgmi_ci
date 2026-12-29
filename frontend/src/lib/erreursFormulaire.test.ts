// ============================================
// lib/erreursFormulaire.test.ts
// Tests de la répartition d'une erreur d'API entre les champs d'un
// formulaire et le bandeau global.
// ============================================
import { describe, it, expect } from "vitest";
import { repartirErreurs, AUCUNE_ERREUR } from "./erreursFormulaire.js";
import { ErreurApi } from "./apiClient.js";

describe("repartirErreurs", () => {
  const messageReseau = "Erreur réseau";

  it("renvoie le message par défaut dans le bandeau pour une erreur non API", () => {
    const resultat = repartirErreurs(new Error("boom"), messageReseau);

    expect(resultat.parChamp).toEqual({});
    expect(resultat.global).toBe(messageReseau);
  });

  it("pose une erreur de validation sous son champ et vide le bandeau", () => {
    const erreur = new ErreurApi("Données invalides", 400, undefined, [
      { champ: "phone", message: "Numéro invalide" },
    ]);

    const resultat = repartirErreurs(erreur, messageReseau);

    expect(resultat.parChamp).toEqual({ phone: "Numéro invalide" });
    expect(resultat.global).toBe("");
  });

  it("garde une erreur métier sans champ dans le bandeau", () => {
    const erreur = new ErreurApi("Quorum non atteint", 409, "R15");

    const resultat = repartirErreurs(erreur, messageReseau);

    expect(resultat.parChamp).toEqual({});
    expect(resultat.global).toBe("Quorum non atteint");
  });

  it("ne retient que le premier message signalé pour un même champ", () => {
    const erreur = new ErreurApi("Données invalides", 400, undefined, [
      { champ: "reason", message: "Trop court" },
      { champ: "reason", message: "Obligatoire" },
    ]);

    const resultat = repartirErreurs(erreur, messageReseau);

    expect(resultat.parChamp).toEqual({ reason: "Trop court" });
  });

  it("expose une valeur neutre AUCUNE_ERREUR", () => {
    expect(AUCUNE_ERREUR.parChamp).toEqual({});
    expect(AUCUNE_ERREUR.global).toBe("");
  });
});