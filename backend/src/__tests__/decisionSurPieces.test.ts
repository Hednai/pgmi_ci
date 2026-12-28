// ============================================
// __tests__/decisionSurPieces.test.ts
// Garde de consultation des pièces avant approbation (ticket 89).
// Teste la fonction de domaine seule, sans base de données.
// ============================================
import { describe, it, expect } from "vitest";
import { piecesNonConsultees } from "../domain/rules.js";

describe("Décision sur pièces, consultation des justificatifs", () => {
  // Aucune pièce ouverte : toutes doivent être signalées.
  it("signale toutes les pièces quand aucune n'a été ouverte", () => {
    const deposees = ["demandes/d1/a.pdf", "demandes/d1/b.pdf"];

    expect(piecesNonConsultees(deposees, [])).toEqual(deposees);
  });

  // Une seule pièce ouverte ne vaut pas consultation du dossier.
  it("signale la pièce restante quand une seule a été ouverte", () => {
    const deposees = ["demandes/d1/a.pdf", "demandes/d1/b.pdf"];

    expect(piecesNonConsultees(deposees, ["demandes/d1/a.pdf"])).toEqual([
      "demandes/d1/b.pdf",
    ]);
  });

  // Cas nominal : toutes ouvertes, la décision peut se prendre.
  it("ne signale rien quand toutes les pièces ont été ouvertes", () => {
    const deposees = ["demandes/d1/a.pdf", "demandes/d1/b.pdf"];

    expect(piecesNonConsultees(deposees, [...deposees])).toEqual([]);
  });

  // Une demande sans pièce n'a rien à consulter : la garde ne bloque pas.
  it("ne signale rien pour une demande sans pièce", () => {
    expect(piecesNonConsultees([], [])).toEqual([]);
  });

  // La lecture d'une pièce d'un autre dossier ne compte pas.
  it("ignore la lecture d'une pièce étrangère au dossier", () => {
    expect(
      piecesNonConsultees(["demandes/d1/a.pdf"], ["demandes/d2/a.pdf"]),
    ).toEqual(["demandes/d1/a.pdf"]);
  });
});