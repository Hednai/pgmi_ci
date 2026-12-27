// ============================================
// features/documents/documents.service.ts
// Cycle de vie du document : dépôt, vérification, délivrance, remplacement,
// révocation.
//
// Deux invariants structurent ce fichier :
//   R2, un document approuvé ne se modifie plus ;
//   R12, un renouvellement remplace l'ancien document, il ne l'efface pas.
// ============================================
import { prisma } from "../../lib/prisma.js";
import {
  DOCUMENT_STATUS,
  DOCUMENT_IN_FORCE_STATUSES,
  IMMUTABLE_DOCUMENT_STATUSES,
  VERIFIABLE_DOCUMENT_STATUSES,
} from "../../domain/status.js";
import type { DocumentStatus } from "../../domain/status.js";
import {
  signQrPayload,
  QR_CIBLE,
  buildVerificationUrl,
  generateQrDataUrl,
} from "../../lib/qrcode.js";
import { attribuerCodeVerification } from "../verification/codeVerification.service.js";
import { storage } from "../../services/storage/storage.service.js";
import { logAction, AUDIT_ACTION } from "../../utils/auditLog.js";
import { NotFoundError, BusinessRuleError, ForbiddenError } from "../../utils/errors.js";
import { lirePagination, construireReponse } from "../../utils/pagination.js";
import { ajouterMois, joursAvantExpiration } from "../../utils/dates.js";
import { diffuser } from "../../services/realtime/realtime.service.js";
import { EVENEMENT } from "../../domain/evenements.js";
import type { Acteur } from "../../middleware/auth.js";
import { z } from "zod";
import type {
  depotDocumentSchema,
  verificationDocumentSchema,
} from "./documents.validation.js";

type DepotDocument = z.infer<typeof depotDocumentSchema>;
type VerificationDocument = z.infer<typeof verificationDocumentSchema>;

const INCLUDE_DOCUMENT = {
  certificateType: true,
  verifiedBy: { select: { firstName: true, lastName: true } },
} as const;

// L'attribution du code vit dans son propre service : depuis que les
// mouvements portent eux aussi un QR, l'unicité se contrôle sur les deux
// tables et non plus sur les seuls documents.

// Statut effectif d'un document à l'instant de la lecture.
// Un certificat dont la date est dépassée est présenté comme expiré sans
// qu'une tâche planifiée ait eu besoin de le réécrire (R7).
export const statutEffectif = (document: {
  status: string;
  expiryDate: Date | null;
}): DocumentStatus => {
  if (document.status !== DOCUMENT_STATUS.VERIFIED &&
      document.status !== DOCUMENT_STATUS.OFFICIAL_DIGITAL) {
    return document.status as DocumentStatus;
  }
  if (document.expiryDate && document.expiryDate.getTime() < Date.now()) {
    return DOCUMENT_STATUS.EXPIRED;
  }
  return document.status as DocumentStatus;
};

// ---- Lecture ----

export const listerDocumentsMarin = async (marinId: string, filtres: Record<string, unknown>) => {
  const documents = await prisma.document.findMany({
    where: {
      marinId,
      // Un document retiré par le marin ne figure plus dans son espace ; il
      // reste en base pour le registre et le QR.
      hiddenByMarinAt: null,
      ...(filtres.status ? { status: String(filtres.status) } : {}),
      ...(filtres.category
        ? { certificateType: { category: String(filtres.category) } }
        : {}),
    },
    include: INCLUDE_DOCUMENT,
    orderBy: [{ expiryDate: "asc" }, { createdAt: "desc" }],
  });

  return documents.map((document) => ({
    ...document,
    statutEffectif: statutEffectif(document),
    joursRestants: document.expiryDate ? joursAvantExpiration(document.expiryDate) : null,
  }));
};

// Retrait d'un document de la liste du marin (suppression douce). La ligne
// reste en base : le registre la conserve et le QR de l'ancien exemplaire
// reste opposable à un contrôle. Seul un document déjà remplacé peut être
// retiré, jamais une pièce qui fait foi.
export const masquerDocumentMarin = async (marinId: string, documentId: string) => {
  const document = await prisma.document.findFirst({
    where: { id: documentId, marinId },
    select: { id: true, status: true },
  });
  if (!document) throw new NotFoundError("Document introuvable.");

  if (document.status !== DOCUMENT_STATUS.REPLACED) {
    throw new BusinessRuleError("Seul un document remplacé peut être retiré de la liste.", "R12");
  }

  await prisma.document.update({
    where: { id: documentId },
    data: { hiddenByMarinAt: new Date() },
  });

  return { documentId };
};

export const listerDocumentsAVerifier = async (filtres: Record<string, unknown>) => {
  const pagination = lirePagination(filtres);
  const where = { status: DOCUMENT_STATUS.SCANNED };

  const [items, total] = await Promise.all([
    prisma.document.findMany({
      where,
      include: {
        ...INCLUDE_DOCUMENT,
        marin: { select: { id: true, firstName: true, lastName: true, matricule: true } },
      },
      orderBy: { createdAt: "asc" },
      skip: pagination.skip,
      take: pagination.taille,
    }),
    prisma.document.count({ where }),
  ]);

  return construireReponse(items, total, pagination);
};

export const obtenirDocument = async (documentId: string) => {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      ...INCLUDE_DOCUMENT,
      marin: { select: { id: true, firstName: true, lastName: true, matricule: true } },
    },
  });
  if (!document) throw new NotFoundError("Document introuvable.");
  return document;
};

// ---- Dépôt par le marin ----

// Le document déposé est en SCANNED : il n'a aucune valeur probante tant
// qu'un agent DGAM ne l'a pas contrôlé.
export const deposerDocument = async (marinId: string, donnees: DepotDocument) => {
  const type = await prisma.certificateType.findUnique({
    where: { id: donnees.certificateTypeId },
  });
  if (!type?.isActive) throw new NotFoundError("Type de certificat inconnu.");

  let fileUrl: string | null = null;
  if (donnees.fichier) {
    const stocke = await storage.enregistrer(`marins/${marinId}/documents`, donnees.fichier);
    fileUrl = stocke.url;
  }

  const document = await prisma.document.create({
    data: {
      marinId,
      certificateTypeId: type.id,
      number: donnees.number ?? null,
      issueDate: donnees.issueDate ?? null,
      // Si le marin ne connaît pas la date d'expiration, elle est déduite de
      // la durée de validité du référentiel.
      expiryDate:
        donnees.expiryDate ??
        (donnees.issueDate && type.validityMonths
          ? ajouterMois(donnees.issueDate, type.validityMonths)
          : null),
      issuedPlace: donnees.issuedPlace ?? null,
      status: DOCUMENT_STATUS.SCANNED,
      fileUrl,
    },
    include: INCLUDE_DOCUMENT,
  });

  await logAction({
    actorType: "MARIN",
    actorId: marinId,
    action: AUDIT_ACTION.DOCUMENT_UPLOAD,
    targetType: "Document",
    targetId: document.id,
    metadata: { certificat: type.code },
  });

  // La file de contrôle des agents se remplit en direct.
  diffuser({
    evenement: EVENEMENT.DOCUMENT_DEPOSE,
    donnees: { documentId: document.id, certificat: type.code },
    marinId,
  });

  return document;
};

// ---- Vérification par un agent DGAM ----

// Passage SCANNED vers VERIFIED. Le QR code n'est généré qu'ici : un
// document non contrôlé ne peut pas produire de preuve vérifiable.
export const verifierDocument = async (
  documentId: string,
  donnees: VerificationDocument,
  acteur: Acteur,
) => {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: { certificateType: true },
  });
  if (!document) throw new NotFoundError("Document introuvable.");

  if (IMMUTABLE_DOCUMENT_STATUSES.includes(document.status as DocumentStatus)) {
    throw new BusinessRuleError("Ce document est déjà traité et ne peut plus être modifié.", "R2");
  }

  const code = document.verificationCode ?? (await attribuerCodeVerification());

  const actualise = await prisma.document.update({
    where: { id: documentId },
    data: {
      status: DOCUMENT_STATUS.VERIFIED,
      number: donnees.number ?? document.number,
      issueDate: donnees.issueDate ?? document.issueDate,
      expiryDate: donnees.expiryDate ?? document.expiryDate,
      verificationCode: code,
      qrToken: signQrPayload({ cible: QR_CIBLE.DOCUMENT, cibleId: documentId, code, issuedAt: Date.now() }),
      verifiedById: acteur.id,
      verifiedAt: new Date(),
    },
    include: INCLUDE_DOCUMENT,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.DOCUMENT_VERIFY,
    targetType: "Document",
    targetId: documentId,
    metadata: { methode: donnees.methode, code },
  });

  // Le marin voit son document passer en vérifié sans recharger, et les
  // autres agents voient la pièce sortir de la file de contrôle.
  diffuser({
    evenement: EVENEMENT.DOCUMENT_STATUT,
    donnees: { documentId, statut: DOCUMENT_STATUS.VERIFIED },
    marinId: actualise.marinId,
  });

  return actualise;
};

export const rejeterDocument = async (documentId: string, motif: string, acteur: Acteur) => {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) throw new NotFoundError("Document introuvable.");

  if (IMMUTABLE_DOCUMENT_STATUSES.includes(document.status as DocumentStatus)) {
    throw new BusinessRuleError("Ce document ne peut plus être modifié.", "R2");
  }

  const actualise = await prisma.document.update({
    where: { id: documentId },
    data: { status: DOCUMENT_STATUS.REJECTED, revokedReason: motif },
    include: INCLUDE_DOCUMENT,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.DOCUMENT_REJECT,
    targetType: "Document",
    targetId: documentId,
    metadata: { motif },
  });

  diffuser({
    evenement: EVENEMENT.DOCUMENT_STATUT,
    donnees: { documentId, statut: DOCUMENT_STATUS.REJECTED },
    marinId: actualise.marinId,
  });

  return actualise;
};

// Révocation d'un document déjà valide. Le document n'est jamais supprimé :
// son QR code continue de répondre, en annonçant la révocation.
export const revoquerDocument = async (documentId: string, motif: string, acteur: Acteur) => {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) throw new NotFoundError("Document introuvable.");

  if (!VERIFIABLE_DOCUMENT_STATUSES.includes(document.status as DocumentStatus)) {
    throw new BusinessRuleError("Seul un document valide peut être révoqué.");
  }

  const actualise = await prisma.document.update({
    where: { id: documentId },
    data: { status: DOCUMENT_STATUS.REVOKED, revokedReason: motif },
    include: INCLUDE_DOCUMENT,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.DOCUMENT_REVOKE,
    targetType: "Document",
    targetId: documentId,
    metadata: { motif },
  });

  return actualise;
};

// ---- Délivrance à l'issue d'une demande approuvée ----

// Crée le document officiel numérique et chaîne l'ancien en REPLACED (R12).
// Appelée par le service des demandes, jamais directement par une route.
export const delivrerDocumentOfficiel = async (parametres: {
  marinId: string;
  certificateTypeId: string;
  sourceDocumentId?: string | null;
  acteur: Acteur;
  reference: string;
}) => {
  const type = await prisma.certificateType.findUnique({
    where: { id: parametres.certificateTypeId },
  });
  if (!type) throw new NotFoundError("Type de certificat inconnu.");

  const code = await attribuerCodeVerification();
  const emission = new Date();

  const document = await prisma.document.create({
    data: {
      marinId: parametres.marinId,
      certificateTypeId: type.id,
      issueDate: emission,
      expiryDate: type.validityMonths ? ajouterMois(emission, type.validityMonths) : null,
      issuedPlace: "Abidjan",
      status: DOCUMENT_STATUS.OFFICIAL_DIGITAL,
      verificationCode: code,
      verifiedById: parametres.acteur.id,
      verifiedAt: emission,
    },
    include: INCLUDE_DOCUMENT,
  });

  await prisma.document.update({
    where: { id: document.id },
    data: {
      qrToken: signQrPayload({
        cible: QR_CIBLE.DOCUMENT,
        cibleId: document.id,
        code,
        issuedAt: Date.now(),
      }),
    },
  });

  // Le coffre documentaire du marin se met à jour pendant qu'il regarde
  // l'écran, sans qu'il ait à recharger.
  diffuser({
    evenement: EVENEMENT.DOCUMENT_DELIVRE,
    donnees: { documentId: document.id, certificat: type.code, code },
    marinId: parametres.marinId,
  });

  // Un seul document en vigueur par type (R12).
  //
  // Seul le document désigné par le marin dans sa demande était retiré. S'il
  // n'en désignait aucun, ou s'il déposait deux renouvellements de suite, les
  // exemplaires s'accumulaient en vigueur côte à côte et plus rien ne disait
  // lequel faisait foi. Le retrait ne dépend donc plus de ce que le marin a
  // coché : tous les documents du même type encore en vigueur sont chaînés
  // sur le nouveau, et restent consultables au titre de R12.
  const retires = await prisma.document.findMany({
    where: {
      marinId: parametres.marinId,
      certificateTypeId: type.id,
      status: { in: DOCUMENT_IN_FORCE_STATUSES },
      id: { not: document.id },
    },
    select: { id: true },
  });

  if (retires.length > 0) {
    await prisma.document.updateMany({
      where: {
        id: {
          in: retires.map(function (ancien: { id: string }) {
            return ancien.id;
          }),
        },
      },
      data: { status: DOCUMENT_STATUS.REPLACED, replacedById: document.id },
    });

    for (const ancien of retires as { id: string }[]) {
      await logAction({
        actorType: "AGENT",
        actorId: parametres.acteur.id,
        actorLabel: parametres.acteur.label,
        action: AUDIT_ACTION.DOCUMENT_REPLACE,
        targetType: "Document",
        targetId: ancien.id,
        metadata: {
          remplacePar: document.id,
          // Document que le marin avait désigné dans sa demande, quand il en
          // a désigné un. Le retrait ne s'y limite plus : la trace conserve
          // la différence entre ce qu'il a coché et ce qui a été retiré.
          designeParLeMarin: parametres.sourceDocumentId ?? null,
        },
      });
    }
  }

  await logAction({
    actorType: "AGENT",
    actorId: parametres.acteur.id,
    actorLabel: parametres.acteur.label,
    action: AUDIT_ACTION.DOCUMENT_ISSUE,
    targetType: "Document",
    targetId: document.id,
    metadata: { certificat: type.code, demande: parametres.reference, code },
  });

  return document;
};

// ---- QR code ----

// Données du QR code d'un document, destinées à l'affichage côté marin.
export const obtenirQrDocument = async (documentId: string, marinId: string) => {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: { certificateType: true },
  });
  if (!document) throw new NotFoundError("Document introuvable.");
  if (document.marinId !== marinId) {
    throw new ForbiddenError("Ce document ne figure pas dans votre dossier.");
  }
  if (!document.verificationCode) {
    throw new BusinessRuleError("Ce document n'a pas encore été vérifié par la DGAM.");
  }

  return {
    code: document.verificationCode,
    url: buildVerificationUrl(document.verificationCode),
    image: await generateQrDataUrl(document.verificationCode),
    certificat: document.certificateType.label,
    statut: statutEffectif(document),
  };
};