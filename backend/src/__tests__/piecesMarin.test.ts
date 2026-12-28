// ============================================
// __tests__/piecesMarin.test.ts
// Dépôt et retrait des pièces complémentaires du marin. Le stockage et la
// base sont mockés : on vérifie l'enchaînement stockage puis base, la
// compensation si la base refuse, et la suppression différée au retrait.
// ============================================
import { describe, it, expect, vi, beforeEach } from "vitest";

const create = vi.fn();
const findMany = vi.fn();
const findUnique = vi.fn();
const del = vi.fn();
// $transaction exécute le rappel avec un client exposant marinPiece.delete.
const $transaction = vi.fn(async (fn: (tx: unknown) => unknown) =>
  fn({ marinPiece: { delete: del } }),
);

vi.mock("../lib/prisma.js", () => ({
  prisma: { marinPiece: { create, findMany, findUnique, delete: del }, $transaction },
}));

const enregistrer = vi.fn();
vi.mock("../services/storage/storage.service.js", () => ({
  storage: { enregistrer },
}));

const planifierSuppression = vi.fn();
const supprimerMaintenant = vi.fn();
vi.mock("../services/storage/suppressionDifferee.js", () => ({
  planifierSuppression,
  supprimerMaintenant,
  MOTIF_SUPPRESSION: { COMPENSATION: "COMPENSATION", RETRAIT: "RETRAIT" },
}));

const fichier = { nom: "cni.jpg", mimeType: "image/jpeg", contenuBase64: "AAAA" };

describe("deposerPieceMarin", () => {
  beforeEach(() => {
    create.mockReset();
    findMany.mockReset();
    enregistrer.mockReset();
    supprimerMaintenant.mockReset();
  });

  it("stocke le fichier puis crée la ligne, et renvoie la liste", async () => {
    enregistrer.mockResolvedValue({
      url: "marins/m1/pieces/cni.jpg",
      nom: "cni.jpg",
      mimeType: "image/jpeg",
      taille: 1234,
    });
    create.mockResolvedValue({ id: "p1" });
    findMany.mockResolvedValue([{ id: "p1", fileName: "cni.jpg" }]);
    const { deposerPieceMarin } = await import("../features/marins/marins.service.js");

    const liste = await deposerPieceMarin("m1", fichier);

    expect(enregistrer).toHaveBeenCalledWith("marins/m1/pieces", fichier);
    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      marinId: "m1",
      fileUrl: "marins/m1/pieces/cni.jpg",
      fileName: "cni.jpg",
      mimeType: "image/jpeg",
      size: 1234,
    });
    expect(supprimerMaintenant).not.toHaveBeenCalled();
    expect(liste).toEqual([{ id: "p1", fileName: "cni.jpg" }]);
  });

  it("supprime le fichier déposé si la base refuse (compensation)", async () => {
    enregistrer.mockResolvedValue({
      url: "marins/m1/pieces/cni.jpg",
      nom: "cni.jpg",
      mimeType: "image/jpeg",
      taille: 1234,
    });
    create.mockRejectedValue(new Error("db down"));
    const { deposerPieceMarin } = await import("../features/marins/marins.service.js");

    await expect(deposerPieceMarin("m1", fichier)).rejects.toThrow("db down");
    expect(supprimerMaintenant).toHaveBeenCalledWith("marins/m1/pieces/cni.jpg", "COMPENSATION");
  });
});

describe("retirerPieceMarin", () => {
  beforeEach(() => {
    findUnique.mockReset();
    del.mockReset();
    findMany.mockReset();
    planifierSuppression.mockReset();
    $transaction.mockClear();
  });

  it("refuse le retrait d'une pièce qui n'appartient pas au marin", async () => {
    findUnique.mockResolvedValue({ id: "p9", marinId: "autre", fileUrl: "u" });
    const { retirerPieceMarin } = await import("../features/marins/marins.service.js");

    await expect(retirerPieceMarin("m1", "p9")).rejects.toThrow("Pièce introuvable.");
    expect(del).not.toHaveBeenCalled();
    expect(planifierSuppression).not.toHaveBeenCalled();
  });

  it("supprime la ligne et programme la suppression différée du fichier", async () => {
    findUnique.mockResolvedValue({ id: "p1", marinId: "m1", fileUrl: "marins/m1/pieces/cni.jpg" });
    findMany.mockResolvedValue([]);
    const { retirerPieceMarin } = await import("../features/marins/marins.service.js");

    const liste = await retirerPieceMarin("m1", "p1");

    expect(del).toHaveBeenCalledWith({ where: { id: "p1" } });
    expect(planifierSuppression).toHaveBeenCalledWith(
      "marins/m1/pieces/cni.jpg",
      "RETRAIT",
      expect.anything(),
    );
    expect(liste).toEqual([]);
  });
});