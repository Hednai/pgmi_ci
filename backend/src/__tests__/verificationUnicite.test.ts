// ============================================
// __tests__/verificationUnicite.test.ts
// Un seul document en vigueur par type au controle direct (R12).
//
// Verifier un document depose directement par le marin le rend officiel. Les
// exemplaires du meme type encore en vigueur doivent alors etre retires au
// profit de celui-ci, comme a la delivrance d'un renouvellement, sinon deux
// officiels coexisteraient. Le retrait est partage par les deux chemins.
//
// Prisma est remplace par un double qui enregistre les appels : la regle
// porte sur ce que le service ecrit, pas sur un calcul pur.
// ============================================
import { describe, it, expect, vi, beforeEach } from "vitest";

// Appels enregistres par le double, relus par les assertions.
const appels = {
  updateMany: [] as unknown[],
  notification: [] as unknown[],
};

const TYPE = { id: "type-livret", code: "LIVRET", label: "Livret maritime", validityMonths: 60 };

// Un exemplaire officiel deja en vigueur, que le controle direct doit retirer.
const EN_VIGUEUR = [{ id: "officiel-1" }];

// Document depose par le marin, en attente de controle.
const DEPOSE = {
  id: "depose-1",
  marinId: "marin-1",
  certificateTypeId: TYPE.id,
  status: "SCANNED",
  verificationCode: "AB12CD",
  number: null,
  issueDate: null,
  expiryDate: null,
  certificateType: TYPE,
};

// Document tel qu'il ressort de la mise a jour en VERIFIED.
const VERIFIE = {
  id: "depose-1",
  marinId: "marin-1",
  certificateTypeId: TYPE.id,
  status: "VERIFIED",
  verificationCode: "AB12CD",
  certificateType: TYPE,
};

let enVigueur = EN_VIGUEUR;

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    certificateType: { findUnique: vi.fn(async () => TYPE) },
    // Interroges par l'attribution du code de verification : aucun document,
    // mouvement ou releve ne porte deja le code tire.
    embarkation: { findUnique: vi.fn(async () => null) },
    navigationRecord: { findUnique: vi.fn(async () => null) },
    auditLog: { create: vi.fn(async () => ({})) },
    marin: {
      findUnique: vi.fn(async () => ({
        phone: "+2250701020304",
        email: null,
        notifySms: true,
        notifyWhatsapp: false,
        notifyEmail: false,
      })),
    },
    marinNotification: {
      create: vi.fn(async (arguments_: unknown) => {
        appels.notification.push(arguments_);
        return {};
      }),
    },
    document: {
      // Charge par id lors du controle ; interroge par code lors de
      // l'attribution d'un code de verification, ou aucun ne doit repondre.
      findUnique: vi.fn(async (arguments_: { where?: { verificationCode?: string } }) => {
        if (arguments_?.where?.verificationCode) return null;
        return DEPOSE;
      }),
      update: vi.fn(async () => VERIFIE),
      create: vi.fn(async () => VERIFIE),
      findMany: vi.fn(async () => enVigueur),
      updateMany: vi.fn(async (arguments_: unknown) => {
        appels.updateMany.push(arguments_);
        return { count: enVigueur.length };
      }),
    },
  },
}));

const { verifierDocument, delivrerDocumentOfficiel } = await import(
  "../features/documents/documents.service.js"
);
const { DOCUMENT_STATUS } = await import("../domain/status.js");
const { NOTIFICATION_EVENT } = await import(
  "../services/notification/notification.service.js"
);

const ACTEUR = { id: "agent-1", type: "AGENT" as const, label: "Agent de test" };

beforeEach(() => {
  appels.updateMany = [];
  appels.notification = [];
  enVigueur = EN_VIGUEUR;
});

describe("Controle direct, un seul document en vigueur par type", () => {
  // Le trou laisse par le ticket 86 : verifier un document depose le passait
  // en vigueur sans retirer l'officiel deja en place.
  it("retire l'officiel en vigueur du meme type a la verification", async () => {
    await verifierDocument("depose-1", { methode: "Registre papier" } as never, ACTEUR);

    expect(appels.updateMany).toHaveLength(1);

    const ecriture = appels.updateMany[0] as {
      where: { id: { in: string[] } };
      data: { status: string; replacedById: string };
    };

    expect(ecriture.where.id.in).toEqual(["officiel-1"]);
    expect(ecriture.data.status).toBe(DOCUMENT_STATUS.REPLACED);
    // Le document verifie devient le remplacant.
    expect(ecriture.data.replacedById).toBe("depose-1");
  });

  // Le marin est prevenu que son ancien document a ete remplace.
  it("notifie le marin du remplacement", async () => {
    await verifierDocument("depose-1", { methode: "Registre papier" } as never, ACTEUR);

    expect(appels.notification).toHaveLength(1);

    const notif = appels.notification[0] as { data: { event: string } };
    expect(notif.data.event).toBe(NOTIFICATION_EVENT.DOCUMENT_REPLACED);
  });

  // Aucun officiel en vigueur : rien a retirer, aucune notification.
  it("ne retire rien et ne notifie pas si aucun officiel n'est en vigueur", async () => {
    enVigueur = [];

    await verifierDocument("depose-1", { methode: "Registre papier" } as never, ACTEUR);

    expect(appels.updateMany).toHaveLength(0);
    expect(appels.notification).toHaveLength(0);
  });
});

describe("Delivrance, retrait inchange apres factorisation", () => {
  // Controle de non-regression : la delivrance d'un renouvellement retire
  // toujours tous les exemplaires en vigueur du meme type.
  it("retire les exemplaires en vigueur a la delivrance", async () => {
    await delivrerDocumentOfficiel({
      marinId: "marin-1",
      certificateTypeId: TYPE.id,
      sourceDocumentId: "officiel-1",
      acteur: ACTEUR,
      reference: "REN-TEST-0001",
    });

    expect(appels.updateMany).toHaveLength(1);

    const ecriture = appels.updateMany[0] as {
      where: { id: { in: string[] } };
      data: { status: string; replacedById: string };
    };

    expect(ecriture.where.id.in).toEqual(["officiel-1"]);
    expect(ecriture.data.status).toBe(DOCUMENT_STATUS.REPLACED);
    expect(ecriture.data.replacedById).toBe("depose-1");
  });
});