// ============================================
// __tests__/documentsAVerifier.test.ts
// Avertissement a l'agent : un document du meme type fait deja foi.
//
// Verifier un document depose remplace l'exemplaire officiel en vigueur du
// meme type (R12). L'agent n'est pas bloque, mais la file de verification lui
// signale les depots concernes. Le marquage est teste seul, sans base.
// ============================================
import { describe, it, expect, vi } from "vitest";

// Le service importe Prisma au chargement. Le double evite d'exiger une
// connexion pour tester une fonction qui n'en touche aucune.
vi.mock("../lib/prisma.js", () => ({ prisma: {} }));

const { marquerDocumentEnVigueur } = await import(
  "../features/documents/documents.service.js"
);

describe("Marquage des documents a verifier", () => {
  const aVerifier = [
    { id: "d1", marinId: "marin-1", certificateTypeId: "livret" },
    { id: "d2", marinId: "marin-1", certificateTypeId: "medical" },
    { id: "d3", marinId: "marin-2", certificateTypeId: "livret" },
  ];

  // Le coeur de l'extension : un depot dont le type fait deja foi est signale.
  it("signale un document dont le type est deja en vigueur", () => {
    const enVigueur = [{ marinId: "marin-1", certificateTypeId: "livret" }];

    const marques = marquerDocumentEnVigueur(aVerifier, enVigueur);

    expect(marques.find((d) => d.id === "d1")?.documentEnVigueurExiste).toBe(true);
    expect(marques.find((d) => d.id === "d2")?.documentEnVigueurExiste).toBe(false);
  });

  // La cle porte sur le marin ET le type : un meme type chez un autre marin ne
  // doit pas declencher l'avertissement.
  it("ne confond pas deux marins de meme type", () => {
    const enVigueur = [{ marinId: "marin-1", certificateTypeId: "livret" }];

    const marques = marquerDocumentEnVigueur(aVerifier, enVigueur);

    expect(marques.find((d) => d.id === "d3")?.documentEnVigueurExiste).toBe(false);
  });

  // Aucun document en vigueur : aucun avertissement, premiere delivrance.
  it("ne signale rien quand aucun document ne fait foi", () => {
    const marques = marquerDocumentEnVigueur(aVerifier, []);

    expect(marques.every((d) => d.documentEnVigueurExiste === false)).toBe(true);
  });

  // Les champs d'origine sont conserves, seul l'indicateur est ajoute.
  it("conserve les champs d'origine du document", () => {
    const marques = marquerDocumentEnVigueur(aVerifier, []);

    expect(marques[0].id).toBe("d1");
    expect(marques[0].marinId).toBe("marin-1");
  });
});