// ============================================
// __tests__/demanderPiecesMarin.test.ts
// Demande de pièces complémentaires au marin : la date de demande et le
// message sont conservés sur le dossier, l'action est journalisée et le
// marin est notifié. Prisma et les services annexes sont mockés : le test
// porte sur la logique, pas sur l'accès réel à la base.
// ============================================
import { describe, it, expect, vi, beforeEach } from "vitest";

const findUnique = vi.fn();
const update = vi.fn();

vi.mock("../lib/prisma.js", () => ({
  prisma: { marin: { findUnique, update } },
}));

const logAction = vi.fn();
vi.mock("../utils/auditLog.js", () => ({
  logAction,
  AUDIT_ACTION: { MARIN_PIECES_REQUESTED: "MARIN_PIECES_REQUESTED" },
}));

const notifierMarin = vi.fn();
vi.mock("../services/notification/notification.service.js", () => ({
  notifierMarin,
  NOTIFICATION_EVENT: { PIECES_REQUESTED: "PIECES_REQUESTED" },
}));

const acteur = { id: "agent-1", label: "Agent Test", role: "DGAM_AGENT", authorityId: "a1" };

describe("demanderPiecesMarin", () => {
  beforeEach(() => {
    findUnique.mockReset();
    update.mockReset();
    logAction.mockReset();
    notifierMarin.mockReset();
  });

  it("refuse un dossier marin introuvable", async () => {
    findUnique.mockResolvedValue(null);
    const { demanderPiecesMarin } = await import("../features/marins/marins.service.js");

    await expect(
      demanderPiecesMarin("inconnu", "Merci de fournir votre pièce d'identité.", acteur as never),
    ).rejects.toThrow("Dossier marin introuvable.");
    expect(update).not.toHaveBeenCalled();
    expect(notifierMarin).not.toHaveBeenCalled();
  });

  it("enregistre le message et la date de demande sur le dossier", async () => {
    findUnique.mockResolvedValue({ id: "m1", status: "PENDING" });
    update.mockResolvedValue({ id: "m1", status: "PENDING" });
    const { demanderPiecesMarin } = await import("../features/marins/marins.service.js");

    await demanderPiecesMarin("m1", "Pièce d'identité recto verso.", acteur as never);

    expect(update).toHaveBeenCalledTimes(1);
    const args = update.mock.calls[0][0];
    expect(args.where).toEqual({ id: "m1" });
    expect(args.data.pieceRequestMessage).toBe("Pièce d'identité recto verso.");
    expect(args.data.pieceRequestedAt).toBeInstanceOf(Date);
  });

  it("journalise l'action avec le statut du marin au moment de la demande", async () => {
    findUnique.mockResolvedValue({ id: "m2", status: "ACTIVE" });
    update.mockResolvedValue({ id: "m2", status: "ACTIVE" });
    const { demanderPiecesMarin } = await import("../features/marins/marins.service.js");

    await demanderPiecesMarin("m2", "Attestation de formation.", acteur as never);

    expect(logAction).toHaveBeenCalledTimes(1);
    const entree = logAction.mock.calls[0][0];
    expect(entree.action).toBe("MARIN_PIECES_REQUESTED");
    expect(entree.targetId).toBe("m2");
    expect(entree.metadata).toMatchObject({
      message: "Attestation de formation.",
      statutMarin: "ACTIVE",
    });
  });

  it("notifie le marin avec forçage SMS et le message de l'agent", async () => {
    findUnique.mockResolvedValue({ id: "m3", status: "PENDING" });
    update.mockResolvedValue({ id: "m3", status: "PENDING" });
    const { demanderPiecesMarin } = await import("../features/marins/marins.service.js");

    await demanderPiecesMarin("m3", "Justificatif de domicile.", acteur as never);

    expect(notifierMarin).toHaveBeenCalledTimes(1);
    const notif = notifierMarin.mock.calls[0][0];
    expect(notif.marinId).toBe("m3");
    expect(notif.evenement).toBe("PIECES_REQUESTED");
    expect(notif.forcerSms).toBe(true);
    expect(notif.contenu).toContain("Justificatif de domicile.");
  });
});