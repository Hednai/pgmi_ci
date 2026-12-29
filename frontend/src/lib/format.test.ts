// ============================================
// lib/format.test.ts
// Tests des fonctions d'affichage pures : initiales, durée, montant.
// ============================================
import { describe, it, expect } from "vitest";
import { initiales, dureeEnJours, montant } from "./format.js";

describe("initiales", () => {
  it("prend la première lettre des deux premiers mots, en majuscule", () => {
    expect(initiales("Kouassi Yao Jean")).toBe("KY");
  });

  it("gère un nom d'un seul mot", () => {
    expect(initiales("Aminata")).toBe("A");
  });

  it("renvoie une chaîne vide pour un nom vide", () => {
    expect(initiales("")).toBe("");
  });
});

describe("dureeEnJours", () => {
  it("dit aujourd'hui pour zéro jour", () => {
    expect(dureeEnJours(0)).toBe("aujourd'hui");
  });

  it("accorde le singulier à un jour", () => {
    expect(dureeEnJours(1)).toBe("1 jour");
  });

  it("garde les jours sous le seuil de deux mois", () => {
    expect(dureeEnJours(45)).toBe("45 jours");
  });

  it("bascule en mois au-delà du seuil", () => {
    expect(dureeEnJours(90)).toBe("3 mois");
  });

  it("signale un délai dépassé", () => {
    expect(dureeEnJours(-3)).toBe("dépassé de 3 jours");
  });
});

describe("montant", () => {
  it("formate un entier sans décimale et conserve la valeur", () => {
    // Les séparateurs dépendent de la locale ; on vérifie les chiffres.
    expect(montant(5000, "XOF").replace(/[^\d]/g, "")).toBe("5000");
  });
});