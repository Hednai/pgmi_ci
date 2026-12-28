// ============================================
// features/marins/marins.service.ts
// Logique métier du dossier marin : profil, activation au guichet,
// inscription d'un élève navigant par l'ARSTM et validation DGAM.
// ============================================
import { prisma } from "../../lib/prisma.js";
import {
  MARIN_STATUS,
  REGISTRATION_SOURCE,
  EMBARKATION_STATUS,
  DOCUMENT_STATUS,
} from "../../domain/status.js";
import { genererMatricule } from "../../utils/reference.js";
import { logAction, AUDIT_ACTION } from "../../utils/auditLog.js";
import {
  notifierMarin,
  NOTIFICATION_EVENT,
} from "../../services/notification/notification.service.js";
import {
  NotFoundError,
  BusinessRuleError,
  ValidationError,
} from "../../utils/errors.js";
import { lirePagination, construireReponse } from "../../utils/pagination.js";
import { filtrePortee } from "../../domain/permissions.js";
import { storage } from "../../services/storage/storage.service.js";
import { STOCKAGE } from "../../config/constants.js";
import {
  planifierSuppression,
  supprimerMaintenant,
  MOTIF_SUPPRESSION,
} from "../../services/storage/suppressionDifferee.js";
import type { ClientSuppression } from "../../services/storage/suppressionDifferee.js";
import { joursAvantExpiration } from "../../utils/dates.js";
import { buildVerificationUrl, generateQrDataUrl } from "../../lib/qrcode.js";
import { EXPIRY_WARNING_WINDOW_DAYS } from "../../domain/rules.js";
import type { Acteur } from "../../middleware/auth.js";
import type { MajProfil, Activation, InscriptionEleve } from "./marins.validation.js";
import type { MarinSerialisable } from "./marin.serializer.js";

// Champs systématiquement chargés avec un marin
const INCLUDE_MARIN = { fonction: true } as const;

// ---- Consultation ----

export const obtenirMarin = async (marinId: string) => {
  const marin = await prisma.marin.findUnique({
    where: { id: marinId },
    include: INCLUDE_MARIN,
  });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");
  return marin;
};

// Dernière suspension d'un marin, relue du journal d'audit (ticket 103).
// La date et le motif ne sont stockés nulle part sur le dossier : ils vivent
// dans la trace MARIN_SUSPEND. Renvoie null si le marin n'a jamais été
// suspendu. Le lecteur décide d'afficher ou non selon le statut courant.
export const obtenirSuspensionMarin = async (marinId: string) => {
  const trace = await prisma.auditLog.findFirst({
    where: { action: AUDIT_ACTION.MARIN_SUSPEND, targetId: marinId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, metadata: true },
  });
  if (!trace) return null;

  // La métadonnée est stockée en chaîne JSON : on la relit prudemment, une
  // trace illisible ne doit pas priver l'agent de la date de suspension.
  let motif = "";
  if (trace.metadata) {
    try {
      const donnees = JSON.parse(trace.metadata) as { motif?: unknown };
      if (typeof donnees.motif === "string") motif = donnees.motif;
    } catch {
      motif = "";
    }
  }

  return { suspendedAt: trace.createdAt, suspensionReason: motif };
};

// Carte professionnelle vérifiable du marin.
//
// Le contenu du QR vient du serveur et non de l'écran : c'est l'adresse de
// la page publique de vérification, la même que celle imprimée sous le QR
// d'un document. L'ancien QR portait une adresse construite par le client à
// partir de son propre domaine, qui ne menait à aucune page de vérification.
//
// Sans matricule, aucune carte n'est produite : le registre ne peut rien
// certifier d'un dossier que la DGAM n'a pas encore activé (R1, R3).
export const obtenirQrMarin = async (marinId: string) => {
  const marin = await prisma.marin.findUnique({
    where: { id: marinId },
    select: { matricule: true, status: true },
  });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");

  if (!marin.matricule) {
    throw new BusinessRuleError(
      "Votre dossier doit être activé au guichet DGAM avant de recevoir une carte vérifiable.",
      "R1",
    );
  }

  return {
    code: marin.matricule,
    url: buildVerificationUrl(marin.matricule),
    image: await generateQrDataUrl(marin.matricule),
    actif: marin.status === MARIN_STATUS.ACTIVE,
  };
};

// Synthèse du dossier affichée sur l'écran d'accueil du marin.
// Une seule requête par indicateur, pas de chargement de toutes les lignes :
// l'écran doit s'ouvrir vite sur une connexion 3G.
export const obtenirSyntheseMarin = async (marinId: string) => {
  const [marin, nbDocuments, joursVerifies, joursEnAttente, demandesEnCours, prochainesExpirations] =
    await Promise.all([
      obtenirMarin(marinId),
      prisma.document.count({ where: { marinId } }),
      prisma.embarkation.aggregate({
        where: { marinId, status: EMBARKATION_STATUS.VERIFIED },
        _sum: { days: true },
      }),
      prisma.embarkation.aggregate({
        where: { marinId, status: { in: [EMBARKATION_STATUS.DECLARED, EMBARKATION_STATUS.SUBMITTED] } },
        _sum: { days: true },
      }),
      prisma.renewalRequest.count({
        where: {
          marinId,
          status: { notIn: ["DOCUMENT_AVAILABLE", "REJECTED", "CANCELLED"] },
        },
      }),
      prisma.document.findMany({
        where: {
          marinId,
          expiryDate: { not: null },
          status: { in: [DOCUMENT_STATUS.VERIFIED, DOCUMENT_STATUS.OFFICIAL_DIGITAL] },
        },
        include: { certificateType: true },
        orderBy: { expiryDate: "asc" },
        take: 3,
      }),
    ]);

  // Alertes affichées en tête d'écran : uniquement les certificats entrés
  // dans leur dernière année de validité (R16).
  const alertes = prochainesExpirations
    .filter((doc) => doc.expiryDate !== null)
    .map((doc) => ({
      documentId: doc.id,
      certificat: doc.certificateType.label,
      code: doc.certificateType.code,
      expiryDate: doc.expiryDate,
      joursRestants: joursAvantExpiration(doc.expiryDate as Date),
      requiresTraining: doc.certificateType.requiresTraining,
    }))
    .filter((alerte) => alerte.joursRestants <= EXPIRY_WARNING_WINDOW_DAYS);

  return {
    marin,
    statistiques: {
      documents: nbDocuments,
      joursVerifies: joursVerifies._sum.days ?? 0,
      joursEnAttente: joursEnAttente._sum.days ?? 0,
      demandesEnCours,
    },
    alertes,
  };
};

// ---- Profil ----

export const majProfil = async (marinId: string, donnees: MajProfil) => {
  return prisma.marin.update({
    where: { id: marinId },
    data: {
      email: donnees.email && donnees.email.length > 0 ? donnees.email : null,
      region: donnees.region ?? undefined,
      shipCategory: donnees.shipCategory ?? undefined,
      fonctionId: donnees.fonctionId ?? undefined,
    },
    include: INCLUDE_MARIN,
  });
};

// ---- Photo de profil (remarque PGMI-02) ----

// Types acceptés pour une photo. Le PDF est exclu : une photo d'identité
// doit s'afficher directement sur la page publique de vérification.
const MIME_PHOTO = ["image/jpeg", "image/png", "image/webp"];

// Déposer ou remplacer la photo. L'ancienne est supprimée du stockage après
// l'écriture de la nouvelle : si l'enregistrement échoue, le marin garde
// une photo valide plutôt que de se retrouver sans rien.
export const majPhotoProfil = async (
  marinId: string,
  fichier: { nom: string; mimeType: string; contenuBase64: string },
) => {
  if (!MIME_PHOTO.includes(fichier.mimeType)) {
    throw new ValidationError("Photo acceptée aux formats JPG, PNG ou WebP.");
  }

  const marin = await prisma.marin.findUnique({
    where: { id: marinId },
    select: { photoUrl: true },
  });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");

  // La photo est lisible par la page publique de vérification : elle est
  // donc stockée dans l'espace public, à l'inverse des certificats.
  const stocke = await storage.enregistrer(
    `${STOCKAGE.PREFIXE_PUBLIC}marins/${marinId}`,
    fichier,
  );

  let actualise;
  try {
    actualise = await prisma.marin.update({
      where: { id: marinId },
      data: { photoUrl: stocke.url },
      include: INCLUDE_MARIN,
    });
  } catch (err) {
    // L'écriture en base a échoué : le fichier qui vient d'être déposé ne sera
    // référencé par personne, il est retiré du stockage avant de propager
    // l'erreur. Le marin conserve sa photo précédente.
    //
    // supprimerMaintenant plutôt qu'un appel direct : si le stockage refuse
    // aussi, le fichier est inscrit à la file de nettoyage au lieu de
    // rester orphelin en silence.
    await supprimerMaintenant(stocke.url, MOTIF_SUPPRESSION.COMPENSATION);
    throw err;
  }

  // L'ancienne photo n'est retirée qu'une fois la nouvelle enregistrée en
  // base. Un échec de suppression ne doit pas faire échouer la mise à jour
  // de la photo : la file de nettoyage rattrape.
  if (marin.photoUrl) {
    await supprimerMaintenant(marin.photoUrl, MOTIF_SUPPRESSION.REMPLACEMENT);
  }

  await logAction({
    actorType: "MARIN",
    actorId: marinId,
    action: AUDIT_ACTION.MARIN_PHOTO_UPDATE,
    targetType: "Marin",
    targetId: marinId,
    metadata: { remplacement: Boolean(marin.photoUrl), taille: stocke.taille },
  });

  return actualise;
};

// Supprimer la photo de profil
export const supprimerPhotoProfil = async (marinId: string) => {
  const marin = await prisma.marin.findUnique({
    where: { id: marinId },
    select: { photoUrl: true },
  });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");

  if (!marin.photoUrl) {
    throw new BusinessRuleError("Aucune photo à supprimer.");
  }

  // Le retrait de la référence et l'inscription du fichier à la file de
  // suppression sont atomiques : la photo ne peut pas disparaître du
  // dossier sans que son fichier soit programmé pour l'être aussi.
  const photoRetiree = marin.photoUrl;

  const actualise = await prisma.$transaction(async function (tx) {
    const marinActualise = await tx.marin.update({
      where: { id: marinId },
      data: { photoUrl: null },
      include: INCLUDE_MARIN,
    });

    await planifierSuppression(
      photoRetiree,
      MOTIF_SUPPRESSION.RETRAIT,
      tx as unknown as ClientSuppression,
    );

    return marinActualise;
  });

  await logAction({
    actorType: "MARIN",
    actorId: marinId,
    action: AUDIT_ACTION.MARIN_PHOTO_DELETE,
    targetType: "Marin",
    targetId: marinId,
  });

  return actualise;
};

// Le SMS n'est pas modifiable : il reste vrai en base quoi qu'envoie le client (R17)
export const majPreferences = async (
  marinId: string,
  preferences: { whatsapp: boolean; email: boolean },
) => {
  const marin = await prisma.marin.findUnique({
    where: { id: marinId },
    select: { email: true },
  });

  if (preferences.email && !marin?.email) {
    throw new ValidationError(
      "Renseignez une adresse email avant d'activer les notifications par email.",
    );
  }

  return prisma.marin.update({
    where: { id: marinId },
    data: {
      notifySms: true,
      notifyWhatsapp: preferences.whatsapp,
      notifyEmail: preferences.email,
    },
    include: INCLUDE_MARIN,
  });
};

// ---- Guichet DGAM ----

export const listerMarins = async (
  filtres: Record<string, unknown>,
  acteur: Acteur,
) => {
  const pagination = lirePagination(filtres);
  const recherche = typeof filtres.q === "string" ? filtres.q.trim() : "";

  // Portée des données : un rôle national ne restreint rien, tout autre rôle
  // est borné aux dossiers rattachés à son autorité. Le filtre est appliqué
  // dans la requête SQL, pas après coup : aucune ligne hors périmètre ne
  // quitte la base, et la pagination reste juste.
  const where = {
    ...filtrePortee(acteur.role, acteur.authorityId ?? ""),
    ...(filtres.status ? { status: String(filtres.status) } : {}),
    ...(filtres.source ? { registrationSource: String(filtres.source) } : {}),
    ...(recherche
      ? {
          OR: [
            { firstName: { contains: recherche } },
            { lastName: { contains: recherche } },
            { matricule: { contains: recherche } },
            { phone: { contains: recherche } },
            { idNumber: { contains: recherche } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.marin.findMany({
      where,
      include: INCLUDE_MARIN,
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.taille,
    }),
    prisma.marin.count({ where }),
  ]);

  return construireReponse<MarinSerialisable>(items, total, pagination);
};

// Attribuer un matricule unique. La collision est improbable mais possible :
// quelques essais valent mieux qu'une erreur au guichet.
const attribuerMatricule = async (propose?: string): Promise<string> => {
  if (propose && propose.length > 0) {
    const existant = await prisma.marin.findUnique({ where: { matricule: propose } });
    if (existant) throw new BusinessRuleError("Ce matricule est déjà attribué.", "R3");
    return propose;
  }

  for (let essai = 0; essai < 5; essai += 1) {
    const candidat = genererMatricule();
    const existant = await prisma.marin.findUnique({ where: { matricule: candidat } });
    if (!existant) return candidat;
  }

  throw new BusinessRuleError("Impossible d'attribuer un matricule, réessayez.");
};

// Activer un dossier marin après vérification d'identité en personne (R1).
// Même opération pour un marin inscrit en ligne et pour un élève ARSTM en
// attente de validation : dans les deux cas, un agent DGAM engage sa
// responsabilité en activant le compte (R20).
export const activerMarin = async (
  marinId: string,
  donnees: Activation,
  acteur: Acteur,
) => {
  const marin = await prisma.marin.findUnique({ where: { id: marinId } });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");

  if (marin.status === MARIN_STATUS.ACTIVE) {
    throw new BusinessRuleError("Ce dossier est déjà activé.");
  }

  // Un matricule déjà attribué n'est jamais remplacé (R3)
  const matricule = marin.matricule ?? (await attribuerMatricule(donnees.matricule));

  const actualise = await prisma.marin.update({
    where: { id: marinId },
    data: {
      status: MARIN_STATUS.ACTIVE,
      matricule,
      fonctionId: donnees.fonctionId ?? marin.fonctionId,
      region: donnees.region ?? marin.region,
      validatedById: acteur.id,
      validatedAt: new Date(),
    },
    include: INCLUDE_MARIN,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.MARIN_ACTIVATE,
    targetType: "Marin",
    targetId: marinId,
    metadata: {
      matricule,
      identityCheck: donnees.identityCheck,
      sourceInscription: marin.registrationSource,
    },
  });

  if (!marin.matricule) {
    await logAction({
      actorType: "AGENT",
      actorId: acteur.id,
      actorLabel: acteur.label,
      action: AUDIT_ACTION.MATRICULE_ASSIGNED,
      targetType: "Marin",
      targetId: marinId,
      metadata: { matricule },
    });
  }

  await notifierMarin({
    marinId,
    evenement: NOTIFICATION_EVENT.ACCOUNT_ACTIVATED,
    contenu: `PGMI : votre dossier marin est activé. Matricule ${matricule}. Vous pouvez déposer vos certificats.`,
    forcerSms: true,
  });

  return actualise;
};

export const suspendreMarin = async (marinId: string, motif: string, acteur: Acteur) => {
  const marin = await prisma.marin.update({
    where: { id: marinId },
    data: { status: MARIN_STATUS.SUSPENDED },
    include: INCLUDE_MARIN,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.MARIN_SUSPEND,
    targetType: "Marin",
    targetId: marinId,
    metadata: { motif },
  });

  return marin;
};

// Demande de pièces complémentaires au marin. Vaut pour un dossier en attente
// d'activation comme pour un dossier actif : l'agent décrit les pièces
// attendues, le marin est notifié et le dossier conserve son statut. La date
// de demande est conservée sur le dossier pour l'historique des opérations.
export const demanderPiecesMarin = async (
  marinId: string,
  message: string,
  acteur: Acteur,
) => {
  const marin = await prisma.marin.findUnique({ where: { id: marinId } });
  if (!marin) throw new NotFoundError("Dossier marin introuvable.");

  const actualise = await prisma.marin.update({
    where: { id: marinId },
    data: {
      pieceRequestMessage: message,
      pieceRequestedAt: new Date(),
    },
    include: INCLUDE_MARIN,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.MARIN_PIECES_REQUESTED,
    targetType: "Marin",
    targetId: marinId,
    metadata: { message, statutMarin: marin.status },
  });

  // Dépôt gratuit : la demande ne doit pas laisser craindre de nouveaux frais.
  await notifierMarin({
    marinId,
    evenement: NOTIFICATION_EVENT.PIECES_REQUESTED,
    contenu: `PGMI : la DGAM vous demande des pièces pour votre dossier. ${message} Le dépôt est gratuit.`,
    forcerSms: true,
  });

  return actualise;
};

// Sous-dossier de stockage des pièces complémentaires du marin.
const DOSSIER_PIECES_MARIN = "pieces";

// Pièces complémentaires déposées par le marin, de la plus récente à la plus
// ancienne. La date de dépôt alimente l'historique des opérations du dossier.
export const listerPiecesMarin = (marinId: string) =>
  prisma.marinPiece.findMany({
    where: { marinId },
    orderBy: { uploadedAt: "desc" },
  });

// Dépôt d'une pièce complémentaire par le marin, en réponse à une demande de
// l'agent. Le fichier est stocké avant la création de la ligne : si la base
// refuse, le fichier déposé est aussitôt supprimé pour ne pas rester orphelin.
export const deposerPieceMarin = async (
  marinId: string,
  fichier: { nom: string; mimeType: string; contenuBase64: string },
) => {
  const stocke = await storage.enregistrer(
    `marins/${marinId}/${DOSSIER_PIECES_MARIN}`,
    fichier,
  );

  try {
    await prisma.marinPiece.create({
      data: {
        marinId,
        fileUrl: stocke.url,
        fileName: stocke.nom,
        mimeType: stocke.mimeType,
        size: stocke.taille,
      },
    });
  } catch (err) {
    // Compensation : la base a refusé après le dépôt du fichier. Sans ce
    // rattrapage, le fichier resterait orphelin dans le stockage.
    await supprimerMaintenant(stocke.url, MOTIF_SUPPRESSION.COMPENSATION);
    throw err;
  }

  return listerPiecesMarin(marinId);
};

// Retrait d'une pièce par le marin, tant que l'agent ne l'a pas consultée.
// La ligne est supprimée et le fichier inscrit à la file de suppression dans
// la même transaction : la base fait foi, le nettoyage du stockage rattrape.
export const retirerPieceMarin = async (marinId: string, pieceId: string) => {
  const piece = await prisma.marinPiece.findUnique({ where: { id: pieceId } });
  // Un marin ne retire que ses propres pièces : l'identifiant ne suffit pas,
  // on vérifie le rattachement au dossier appelant.
  if (!piece || piece.marinId !== marinId) {
    throw new NotFoundError("Pièce introuvable.");
  }

  await prisma.$transaction(async function (tx) {
    await tx.marinPiece.delete({ where: { id: pieceId } });
    await planifierSuppression(
      piece.fileUrl,
      MOTIF_SUPPRESSION.RETRAIT,
      tx as unknown as ClientSuppression,
    );
  });

  return listerPiecesMarin(marinId);
};

// ---- Module C : inscription d'un élève navigant par l'ARSTM ----

// L'ARSTM rencontre l'élève dans le cadre de sa scolarité : cette présence
// vaut vérification d'identité (R19). Le dossier est créé complet mais reste
// en PENDING_DGAM_VALIDATION, le matricule n'étant officialisé que par la
// DGAM (R20, option 2 retenue au dossier ARSTM).
export const inscrireEleveNavigant = async (
  donnees: InscriptionEleve,
  acteur: Acteur,
) => {
  const existant = await prisma.marin.findUnique({
    where: { phone: donnees.phone },
    select: { id: true },
  });
  if (existant) {
    throw new ValidationError("Un dossier existe déjà pour ce numéro de téléphone.");
  }

  // L'élève est rattaché à l'autorité nationale, pas à l'ARSTM : son dossier
  // appartient au registre national dès sa création.
  const dgam = await prisma.authority.findFirst({
    where: { level: "NATIONAL" },
    select: { id: true },
  });
  if (!dgam) throw new NotFoundError("Autorité maritime non configurée.");

  const eleve = await prisma.marin.create({
    data: {
      authorityId: dgam.id,
      phone: donnees.phone,
      email: donnees.email && donnees.email.length > 0 ? donnees.email : null,
      firstName: donnees.firstName,
      lastName: donnees.lastName,
      birthDate: donnees.birthDate,
      birthPlace: donnees.birthPlace,
      nationality: donnees.nationality,
      idNumber: donnees.idNumber,
      region: donnees.region ?? null,
      fonctionId: donnees.fonctionId ?? null,
      status: MARIN_STATUS.PENDING_DGAM_VALIDATION,
      registrationSource: REGISTRATION_SOURCE.ARSTM_ENROLLMENT,
      isCadet: true,
      createdById: acteur.id,
      notifyEmail: Boolean(donnees.email),
    },
    include: INCLUDE_MARIN,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.MARIN_CREATED_BY_ARSTM,
    targetType: "Marin",
    targetId: eleve.id,
    metadata: {
      identityCheck: donnees.identityCheck,
      source: REGISTRATION_SOURCE.ARSTM_ENROLLMENT,
      regle: "R19",
    },
  });

  await notifierMarin({
    marinId: eleve.id,
    evenement: NOTIFICATION_EVENT.CADET_REGISTERED,
    contenu:
      "PGMI : bienvenue. Votre dossier d'élève navigant a été créé par l'ARSTM. Votre matricule est en cours d'attribution par la DGAM.",
    forcerSms: true,
  });

  return eleve;
};

// File d'attente des élèves ARSTM en attente de validation DGAM.
// C'est l'écran de travail quotidien de l'agent DGAM chargé du partenariat.
export const listerValidationsEnAttente = async (filtres: Record<string, unknown>) => {
  const pagination = lirePagination(filtres);

  const where = {
    status: MARIN_STATUS.PENDING_DGAM_VALIDATION,
    registrationSource: REGISTRATION_SOURCE.ARSTM_ENROLLMENT,
  };

  const [items, total] = await Promise.all([
    prisma.marin.findMany({
      where,
      include: { ...INCLUDE_MARIN, createdBy: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "asc" },
      skip: pagination.skip,
      take: pagination.taille,
    }),
    prisma.marin.count({ where }),
  ]);

  return construireReponse<MarinSerialisable>(items, total, pagination);
};