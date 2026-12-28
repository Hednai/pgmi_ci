// ============================================
// __tests__/serialiserPieceMarin.test.ts
// Frontière de visibilité des pièces complémentaires : l'agent reçoit le
// fileUrl pour consulter le fichier, le marin ne le reçoit pas.
// ============================================
import { describe, it, expect } from "vitest";
import {
  serialiserPieceMarin,
  serialiserPieceMarinAgent,
} from "../features/marins/marin.serializer.js";

const piece = {
  id: "p1",
  fileName: "cni.jpg",
  fileUrl: "/uploads/marins/m1/pieces/cni.jpg",
  mimeType: "image/jpeg",
  size: 1234,
  uploadedAt: new Date("2026-12-28T00:00:00.000Z"),
};

describe("sérialiseurs de pièce complémentaire", () => {
  it("la vue marin n'expose pas l'URL interne du fichier", () => {
    const vue = serialiserPieceMarin(piece);
    expect(vue).not.toHaveProperty("fileUrl");
    expect(vue).toMatchObject({ id: "p1", fileName: "cni.jpg", mimeType: "image/jpeg", size: 1234 });
  });

  it("la vue agent expose le fileUrl pour la consultation", () => {
    const vue = serialiserPieceMarinAgent(piece);
    expect(vue.fileUrl).toBe("/uploads/marins/m1/pieces/cni.jpg");
    expect(vue).toMatchObject({ id: "p1", fileName: "cni.jpg", mimeType: "image/jpeg", size: 1234 });
  });
});