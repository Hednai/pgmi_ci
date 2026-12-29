// ============================================
// features/requests/requests.service.ts
// Workflow des demandes de renouvellement et de première délivrance.
//
// Le fichier applique trois garde-fous côté serveur :
//   R6, celui qui soumet ne décide jamais ;
//   R8, pas d'instruction avant confirmation du paiement ;
//   R9, un rejet sans motif est refusé.
// La matrice REQUEST_TRANSITIONS interdit tout saut d'étape.
// ============================================
import { prisma } from "../../lib/prisma.js";
import {
  REQUEST_STATUS,
  REQUEST_TYPE,
  SUBMITTED_BY_ROLE,
  PAYMENT_STATUS,
  PAYMENT_CHANNEL,
  REQUEST_TRANSITIONS,
} from "../../domain/status.js";
import { reglerDemande } from "../../services/payment/payment.service.js";
import type { RequestStatus, SubmittedByRole } from "../../domain/status.js";
import { ARSTM_ROLES, DGAM_DECISION_ROLES } from "../../domain/roles.js";
import type { AgentRole } from "../../domain/roles.js";
import { composerMotifRejet } from "../../domain/motifsRejet.js";
import {
  conditionsPropositionManquantes,
  LIBELLE_CONDITION,
} from "../../domain/conditionsProposition.js";
import { genererReferenceDemande } from "../../utils/reference.js";
import { instructionAutorisee, piecesNonConsultees } from "../../domain/rules.js";
import { STOCKAGE } from "../../config/constants.js";
import { logAction, AUDIT_ACTION } from "../../utils/auditLog.js";
import { lirePagination, construireReponse } from "../../utils/pagination.js";
import {
  NotFoundError,
  BusinessRuleError,
  ForbiddenError,
  ValidationError,
} from "../../utils/errors.js";
import { storage } from "../../services/storage/storage.service.js";
import {
  supprimerMaintenant,
  MOTIF_SUPPRESSION,
} from "../../services/storage/suppressionDifferee.js";
import {
  notifierMarin,
  NOTIFICATION_EVENT,
} from "../../services/notification/notification.service.js";
import { delivrerDocumentOfficiel } from "../documents/documents.service.js";
import { diffuser } from "../../services/realtime/realtime.service.js";
import { EVENEMENT } from "../../domain/evenements.js";
import type { Acteur } from "../../middleware/auth.js";

const INCLUDE_DEMANDE = {
  certificateType: true,
  attachments: true,
  payments: true,
  marin: {
    select: { id: true, firstName: true, lastName: true, matricule: true, phone: true, region: true, status: true, registrationSource: true, isCadet: true },
  },
  assignedTo: { select: { id: true, firstName: true, lastName: true } },
  decidedBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

// Vérifier une transition avant de l'écrire.
// Centralisé ici : aucun contrôleur ne modifie un statut directement.
const verifierTransition = (actuel: string, cible: RequestStatus) => {
  const autorisees = REQUEST_TRANSITIONS[actuel as RequestStatus] ?? [];
  if (!autorisees.includes(cible)) {
    throw new BusinessRuleError(
      `Transition refusée : une demande ${actuel} ne peut pas passer à ${cible}.`,
    );
  }
};

// Montant des frais, lu dans le barème administrable. Absence de barème
// signifie gratuité, pas erreur : certaines démarches sont exonérées.
const lireMontant = async (certificateTypeId: string, type: string) => {
  const bareme = await prisma.feeSchedule.findFirst({
    where: { certificateTypeId, requestType: type, isActive: true },
  });
  return { montant: bareme?.amount ?? 0, devise: bareme?.currency ?? "XOF" };
};

// Changement de statut tracé et notifié, utilisé par toutes les étapes
const changerStatut = async (parametres: {
  requestId: string;
  cible: RequestStatus;
  acteur: Acteur | null;
  data?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  messageMarin?: string;
  forcerSms?: boolean;
}) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: parametres.requestId },
    select: { id: true, status: true, marinId: true, reference: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  verifierTransition(demande.status, parametres.cible);

  const actualisee = await prisma.renewalRequest.update({
    where: { id: parametres.requestId },
    data: { status: parametres.cible, ...(parametres.data ?? {}) },
    include: INCLUDE_DEMANDE,
  });

  await logAction({
    actorType: parametres.acteur ? "AGENT" : "SYSTEM",
    actorId: parametres.acteur?.id ?? null,
    actorLabel: parametres.acteur?.label ?? null,
    action: AUDIT_ACTION.REQUEST_STATUS_CHANGE,
    targetType: "RenewalRequest",
    targetId: demande.id,
    metadata: { de: demande.status, vers: parametres.cible, ...(parametres.metadata ?? {}) },
  });

  // Les écrans ouverts sur ce dossier se rafraîchissent sans rechargement.
  // La diffusion suit l'écriture : rien n'est annoncé qui ne soit enregistré.
  diffuser({
    evenement: EVENEMENT.DEMANDE_STATUT,
    donnees: { demandeId: demande.id, reference: demande.reference, statut: parametres.cible },
    marinId: demande.marinId,
  });

  if (parametres.messageMarin) {
    await notifierMarin({
      marinId: demande.marinId,
      evenement: NOTIFICATION_EVENT.REQUEST_STATUS_CHANGED,
      contenu: parametres.messageMarin,
      forcerSms: parametres.forcerSms,
    });
  }

  return actualisee;
};

// ---- Soumission ----

interface DonneesSoumission {
  certificateTypeId: string;
  type: string;
  sourceDocumentId?: string;
  reason?: string;
  attachments?: { nom: string; mimeType: string; contenuBase64: string }[];
}

// Créer une demande pour un marin donné.
// submittedByRole distingue une demande du marin, d'un agent DGAM, ou de
// l'ARSTM agissant pour un élève : c'est ce champ qui sera confronté au
// décideur au moment de l'approbation (R6, R21).
export const soumettreDemande = async (parametres: {
  marinId: string;
  donnees: DonneesSoumission;
  acteur: Acteur | null;
  submittedByRole: SubmittedByRole;
}) => {
  const { marinId, donnees } = parametres;

  const [marin, type] = await Promise.all([
    prisma.marin.findUnique({ where: { id: marinId }, select: { id: true, status: true } }),
    prisma.certificateType.findUnique({ where: { id: donnees.certificateTypeId } }),
  ]);

  if (!marin) throw new NotFoundError("Dossier marin introuvable.");
  if (!type?.isActive) throw new NotFoundError("Type de certificat inconnu.");

  // Le document source doit appartenir au marin concerné (R11)
  if (donnees.sourceDocumentId) {
    const source = await prisma.document.findUnique({
      where: { id: donnees.sourceDocumentId },
      select: { marinId: true },
    });
    if (!source || source.marinId !== marinId) {
      throw new ValidationError("Le document à renouveler n'appartient pas à ce marin.");
    }
  }

  const { montant, devise } = await lireMontant(type.id, donnees.type);

  const demande = await prisma.renewalRequest.create({
    data: {
      reference: genererReferenceDemande(),
      marinId,
      certificateTypeId: type.id,
      sourceDocumentId: donnees.sourceDocumentId ?? null,
      type: donnees.type,
      reason: donnees.reason ?? null,
      feeAmount: montant,
      currency: devise,
      // Sans frais, la demande part directement en instruction (R8)
      status: montant > 0 ? REQUEST_STATUS.AWAITING_PAYMENT : REQUEST_STATUS.SUBMITTED,
      submittedById: parametres.acteur?.type === "AGENT" ? parametres.acteur.id : null,
      submittedByRole: parametres.submittedByRole,
    },
    include: INCLUDE_DEMANDE,
  });

  // Les pièces jointes sont enregistrées après la création : leur chemin de
  // stockage contient la référence de la demande.
  if (donnees.attachments?.length) {
    for (const fichier of donnees.attachments) {
      const stocke = await storage.enregistrer(`demandes/${demande.id}`, fichier);

      try {
        await prisma.requestAttachment.create({
          data: {
            requestId: demande.id,
            fileName: stocke.nom,
            fileUrl: stocke.url,
            mimeType: stocke.mimeType,
            size: stocke.taille,
          },
        });
      } catch (err) {
        // Compensation : le fichier est déposé mais la base l'a refusé. Sans
        // ce rattrapage, il resterait orphelin dans le stockage, invisible
        // de l'application mais bien présent dans le bucket.
        await supprimerMaintenant(stocke.url, MOTIF_SUPPRESSION.COMPENSATION);
        throw err;
      }
    }
  }

  await logAction({
    actorType: parametres.acteur?.type === "AGENT" ? "AGENT" : "MARIN",
    actorId: parametres.acteur?.id ?? marinId,
    actorLabel: parametres.acteur?.label ?? null,
    action: AUDIT_ACTION.REQUEST_SUBMIT,
    targetType: "RenewalRequest",
    targetId: demande.id,
    metadata: {
      reference: demande.reference,
      certificat: type.code,
      soumisPar: parametres.submittedByRole,
      montant,
    },
  });

  // La file d'instruction de la DGAM se remplit en direct.
  diffuser({
    evenement: EVENEMENT.DEMANDE_CREEE,
    donnees: { demandeId: demande.id, reference: demande.reference, montant },
    marinId,
  });

  await notifierMarin({
    marinId,
    evenement: NOTIFICATION_EVENT.REQUEST_SUBMITTED,
    contenu:
      montant > 0
        ? `PGMI : demande ${demande.reference} enregistrée. Réglez ${montant} FCFA pour lancer l'instruction.`
        : `PGMI : demande ${demande.reference} enregistrée et transmise à la DGAM.`,
  });

  return prisma.renewalRequest.findUnique({
    where: { id: demande.id },
    include: INCLUDE_DEMANDE,
  });
};

// Demande ouverte par l'ARSTM pour un élève (module D).
// Contrôle supplémentaire : l'élève doit bien être issu d'une inscription
// ARSTM, l'institut ne peut pas ouvrir de dossier pour un marin quelconque.
export const soumettreDemandePourEleve = async (parametres: {
  marinId: string;
  donnees: DonneesSoumission;
  acteur: Acteur;
}) => {
  const eleve = await prisma.marin.findUnique({
    where: { id: parametres.marinId },
    select: { id: true, isCadet: true, registrationSource: true },
  });

  if (!eleve) throw new NotFoundError("Élève introuvable.");
  if (!eleve.isCadet || eleve.registrationSource !== "ARSTM_ENROLLMENT") {
    throw new ForbiddenError(
      "Ce dossier n'est pas un élève navigant inscrit par l'ARSTM.",
      "R21",
    );
  }

  return soumettreDemande({
    marinId: parametres.marinId,
    donnees: parametres.donnees,
    acteur: parametres.acteur,
    submittedByRole: SUBMITTED_BY_ROLE.ARSTM_ENROLLMENT_AGENT,
  });
};

// ---- Paiement ----

// Appelée après confirmation du règlement : la demande entre dans la file
// d'instruction de la DGAM.
export const confirmerPaiementDemande = async (requestId: string) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    include: { payments: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  const paye = demande.payments.some((paiement) => paiement.status === PAYMENT_STATUS.PAID);
  if (!paye) throw new BusinessRuleError("Aucun paiement confirmé sur cette demande.", "R8");

  diffuser({
    evenement: EVENEMENT.PAIEMENT_CONFIRME,
    donnees: { demandeId: demande.id, reference: demande.reference },
    marinId: demande.marinId,
  });

  if (demande.status !== REQUEST_STATUS.AWAITING_PAYMENT) return demande;

  return changerStatut({
    requestId,
    cible: REQUEST_STATUS.ASSIGNED,
    acteur: null,
    metadata: { motif: "Paiement confirmé" },
    messageMarin: `PGMI : paiement reçu pour la demande ${demande.reference}. Instruction en cours.`,
  });
};

// Confirmer l'encaissement d'un règlement en espèces au guichet.
//
// Le marin qui choisit « espèces au guichet » n'encaisse rien à l'écran : un
// paiement en attente est enregistré. L'agent qui reçoit les espèces au
// comptoir le confirme, il passe alors à payé et la demande entre en
// instruction. Si aucun règlement en attente n'existe, parce que le marin
// vient payer sans l'avoir déclaré, il est créé puis confirmé dans la foulée.
export const confirmerEncaissementGuichet = async (
  requestId: string,
  agentId: string,
) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    include: { payments: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  const dejaPaye = demande.payments.some(
    (paiement) => paiement.status === PAYMENT_STATUS.PAID,
  );
  if (dejaPaye) {
    throw new BusinessRuleError("Les frais de cette demande sont déjà réglés.", "R8");
  }

  // Règlement en espèces déjà déclaré par le marin, encore en attente.
  const enAttente = demande.payments.find(
    (paiement) =>
      paiement.channel === PAYMENT_CHANNEL.CASH &&
      paiement.status === PAYMENT_STATUS.PENDING,
  );

  const paiementId = enAttente
    ? enAttente.id
    : (await reglerDemande({ requestId, canal: PAYMENT_CHANNEL.CASH, agentId })).paiement.id;

  const paiement = await prisma.payment.update({
    where: { id: paiementId },
    data: { status: PAYMENT_STATUS.PAID, paidAt: new Date() },
  });

  await logAction({
    actorType: "AGENT",
    actorId: agentId,
    action: AUDIT_ACTION.PAYMENT_CONFIRMED,
    targetType: "Payment",
    targetId: paiement.id,
    metadata: { reference: demande.reference, canal: PAYMENT_CHANNEL.CASH, guichet: true },
  });

  const demandeAJour = await confirmerPaiementDemande(requestId);
  return { paiement, demande: demandeAJour };
};

// ---- Instruction ----

export const assignerDemande = async (
  requestId: string,
  agentId: string,
  acteur: Acteur,
) => {
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    select: { id: true, role: true, isActive: true },
  });

  if (!agent?.isActive) throw new NotFoundError("Agent introuvable.");
  if (!DGAM_DECISION_ROLES.includes(agent.role as AgentRole)) {
    throw new ValidationError("Seul un agent DGAM peut instruire une demande.");
  }

  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    select: { status: true, submittedById: true, feeAmount: true, payments: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  const paiementConfirme = demande.payments.some(
    (paiement) => paiement.status === PAYMENT_STATUS.PAID,
  );
  if (!instructionAutorisee({ feeAmount: demande.feeAmount, paiementConfirme })) {
    throw new BusinessRuleError(
      "Les frais de dossier doivent être réglés avant l'instruction.",
      "R8",
    );
  }

  // Anticipation de R6 : assigner l'instruction à celui qui a soumis la
  // demande serait refusé plus tard à l'approbation, autant le bloquer ici.
  if (demande.submittedById && demande.submittedById === agentId) {
    throw new BusinessRuleError(
      "Cet agent a soumis la demande, il ne peut pas l'instruire.",
      "R6",
    );
  }

  const cible =
    demande.status === REQUEST_STATUS.ASSIGNED
      ? REQUEST_STATUS.IN_REVIEW
      : REQUEST_STATUS.ASSIGNED;

  const actualisee = await changerStatut({
    requestId,
    cible,
    acteur,
    data: { assignedToId: agentId, assignedAt: new Date() },
    metadata: { assigneA: agentId },
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.REQUEST_ASSIGN,
    targetType: "RenewalRequest",
    targetId: requestId,
    metadata: { assigneA: agentId },
  });

  return actualisee;
};

// Amener une demande jusqu'à l'instruction, en passant par les étapes que la
// matrice REQUEST_TRANSITIONS impose.
//
// Une demande SUBMITTED ne peut pas sauter directement à IN_REVIEW : la
// matrice n'autorise que SUBMITTED vers ASSIGNED, puis ASSIGNED vers
// IN_REVIEW. L'agent qui ouvrait un dossier gratuit se heurtait donc à un
// refus sur « Instruire » comme sur « Approuver », sans chemin possible.
// L'agent fait un seul geste, le service parcourt les deux transitions, et
// chacune reste tracée dans le journal.
const avancerVersInstruction = async (requestId: string, acteur: Acteur) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    select: { status: true, feeAmount: true, submittedById: true, payments: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  if (demande.status === REQUEST_STATUS.IN_REVIEW) {
    return obtenirDemande(requestId);
  }

  // R8 : les frais dus doivent être réglés avant toute entrée en instruction
  const paiementConfirme = demande.payments.some(
    (paiement) => paiement.status === PAYMENT_STATUS.PAID,
  );
  if (!instructionAutorisee({ feeAmount: demande.feeAmount, paiementConfirme })) {
    throw new BusinessRuleError(
      "Les frais de dossier doivent être réglés avant l'instruction.",
      "R8",
    );
  }

  // R6 : celui qui a soumis la demande ne l'instruit pas
  if (demande.submittedById && demande.submittedById === acteur.id) {
    throw new BusinessRuleError(
      "Vous avez soumis cette demande, vous ne pouvez pas l'instruire.",
      "R6",
    );
  }

  // Première étape : la demande est prise en charge par cet agent
  if (
    demande.status === REQUEST_STATUS.SUBMITTED ||
    demande.status === REQUEST_STATUS.AWAITING_PAYMENT
  ) {
    await changerStatut({
      requestId,
      cible: REQUEST_STATUS.ASSIGNED,
      acteur,
      data: { assignedToId: acteur.id, assignedAt: new Date() },
      metadata: { motif: "Prise en charge par l'agent instructeur" },
    });
  }

  return changerStatut({
    requestId,
    cible: REQUEST_STATUS.IN_REVIEW,
    acteur,
    data: { assignedToId: acteur.id, assignedAt: new Date() },
    messageMarin: "PGMI : votre demande est en cours d'instruction.",
  });
};

export const prendreEnInstruction = async (requestId: string, acteur: Acteur) =>
  avancerVersInstruction(requestId, acteur);

export const demanderComplement = async (
  requestId: string,
  message: string,
  acteur: Acteur,
) =>
  changerStatut({
    requestId,
    cible: REQUEST_STATUS.INFO_REQUESTED,
    acteur,
    data: { additionalInfo: message },
    metadata: { message },
    messageMarin: `PGMI : pièces complémentaires demandées. ${message}`,
    forcerSms: true,
  });

// Proposer la validation d'une demande (circuit maker-checker DGAMP).
// L'agent instructeur ne délivre rien : la demande passe en attente
// d'approbation d'un superviseur. R6 et R21 s'appliquent dès la proposition.
export const proposerValidation = async (
  requestId: string,
  motif: string | undefined,
  acteur: Acteur,
) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    // Les pièces sont comptées ici pour le contrôle de complétude (ticket 110)
    include: { certificateType: true, payments: true, attachments: { select: { id: true } } },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  // R21 : aucun rôle ARSTM n'intervient dans la décision.
  if (acteur.role && ARSTM_ROLES.includes(acteur.role)) {
    throw new ForbiddenError(
      "Une institution de formation ne peut pas proposer la validation d'un document officiel.",
      "R21",
    );
  }

  // R6 : celui qui a soumis la demande ne la propose pas.
  if (demande.submittedById && demande.submittedById === acteur.id) {
    throw new ForbiddenError(
      "Vous ne pouvez pas proposer une demande que vous avez soumise.",
      "R6",
    );
  }

  // Conditions de proposition (ticket 110) : frais en ligne payés et
  // confirmés, pièce obligatoire présente selon le type, aucun manquement
  // ouvert. La même liste désactive le bouton côté agent.
  const manquantes = conditionsPropositionManquantes({
    type: demande.type,
    status: demande.status,
    feeAmount: demande.feeAmount,
    fraisRegles:
      demande.feeAmount <= 0 ||
      demande.payments.some((paiement) => paiement.status === PAYMENT_STATUS.PAID),
    sourceDocumentId: demande.sourceDocumentId,
    nombrePieces: demande.attachments.length,
  });
  if (manquantes.length > 0) {
    const details = manquantes.map((code) => LIBELLE_CONDITION[code]).join(" ; ");
    throw new BusinessRuleError(`Conditions de proposition non réunies : ${details}.`, "R8");
  }

  // Seul l'état IN_REVIEW ouvre sur PENDING_APPROVAL. Un dossier encore
  // assigné exprime la même intention : le service parcourt l'étape
  // d'instruction manquante, chaque transition restant tracée.
  if (demande.status !== REQUEST_STATUS.IN_REVIEW) {
    await avancerVersInstruction(requestId, acteur);
  }

  // L'instructeur devient le proposeur : l'approbation du superviseur devra
  // être le fait d'un autre agent (séparation des pouvoirs).
  const proposee = await changerStatut({
    requestId,
    cible: REQUEST_STATUS.PENDING_APPROVAL,
    acteur,
    data: { assignedToId: acteur.id },
    metadata: motif ? { note: motif } : undefined,
    messageMarin: "PGMI : votre demande a été instruite et attend l'approbation finale.",
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.REQUEST_STATUS_CHANGE,
    targetType: "RenewalRequest",
    targetId: requestId,
    metadata: { reference: demande.reference, proposition: true },
  });

  return proposee;
};

// Approuver une demande proposée puis délivrer le document officiel.
// Réservé au superviseur. C'est ici que s'appliquent la séparation des
// pouvoirs (R6, approbateur différent du soumetteur et de l'instructeur) et
// la décision sur pièces (R14).
export const approuverParSuperviseur = async (
  requestId: string,
  motif: string | undefined,
  acteur: Acteur,
) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    // Les pièces sont chargées ici pour la garde de consultation plus bas
    include: {
      certificateType: true,
      payments: true,
      attachments: { select: { fileUrl: true } },
    },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  // Seule une demande proposée s'approuve : la matrice refuse tout autre état,
  // mais le message est plus clair énoncé ici.
  if (demande.status !== REQUEST_STATUS.PENDING_APPROVAL) {
    throw new BusinessRuleError(
      "Seule une demande en attente d'approbation peut être approuvée.",
    );
  }

  // R21 : aucun rôle ARSTM ne décide, quelle que soit la demande.
  if (acteur.role && ARSTM_ROLES.includes(acteur.role)) {
    throw new ForbiddenError(
      "Une institution de formation ne peut pas approuver un document officiel.",
      "R21",
    );
  }

  // R6 : celui qui a soumis la demande ne l'approuve pas.
  if (demande.submittedById && demande.submittedById === acteur.id) {
    throw new ForbiddenError("Vous ne pouvez pas approuver une demande que vous avez soumise.", "R6");
  }

  // Séparation maker-checker : l'approbateur ne peut pas être l'instructeur
  // qui a proposé la validation.
  if (demande.assignedToId && demande.assignedToId === acteur.id) {
    throw new ForbiddenError(
      "Vous avez proposé cette demande, un autre superviseur doit l'approuver.",
      "R6",
    );
  }

  // R8 : pas de délivrance sans règlement des frais dus
  if (demande.feeAmount > 0) {
    const paye = demande.payments.some((paiement) => paiement.status === PAYMENT_STATUS.PAID);
    if (!paye) throw new BusinessRuleError("Les frais de dossier ne sont pas réglés.", "R8");
  }

  // Décision sur pièces : chaque justificatif du dossier doit avoir été
  // ouvert par le superviseur qui approuve, et non seulement par
  // l'instructeur. La consultation se relit dans le journal FILE_READ (R14),
  // sans case à cocher. Une demande sans pièce n'a rien à consulter.
  //
  // Les chemins stockés portent le préfixe /uploads/, le journal FILE_READ
  // enregistre le chemin sans préfixe : on aligne les deux avant de comparer.
  const cheminsDesPieces = demande.attachments.map(function (piece: { fileUrl: string }) {
    return piece.fileUrl.replace(STOCKAGE.PREFIXE_URL, "");
  });

  if (cheminsDesPieces.length > 0) {
    const traces = await prisma.auditLog.findMany({
      where: {
        action: AUDIT_ACTION.FILE_READ,
        actorId: acteur.id,
        targetId: { in: cheminsDesPieces },
      },
      select: { targetId: true },
    });

    const manquantes = piecesNonConsultees(
      cheminsDesPieces,
      traces.map(function (trace: { targetId: string | null }) {
        return trace.targetId ?? "";
      }),
    );

    if (manquantes.length > 0) {
      throw new BusinessRuleError(
        `Ouvrez les pièces justificatives avant d'approuver cette demande. ` +
          `${manquantes.length} sur ${cheminsDesPieces.length} n'a pas été consultée.`,
      );
    }
  }

  const approuvee = await changerStatut({
    requestId,
    cible: REQUEST_STATUS.APPROVED,
    acteur,
    data: { decidedById: acteur.id, decidedAt: new Date(), decisionReason: motif ?? null },
  });

  const document = await delivrerDocumentOfficiel({
    marinId: demande.marinId,
    certificateTypeId: demande.certificateTypeId,
    sourceDocumentId: demande.sourceDocumentId,
    acteur,
    reference: demande.reference,
  });

  const finale = await changerStatut({
    requestId,
    cible: REQUEST_STATUS.DOCUMENT_AVAILABLE,
    acteur,
    metadata: { documentId: document.id },
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.REQUEST_APPROVE,
    targetType: "RenewalRequest",
    targetId: requestId,
    metadata: { reference: demande.reference, documentId: document.id },
  });

  await notifierMarin({
    marinId: demande.marinId,
    evenement: NOTIFICATION_EVENT.DOCUMENT_AVAILABLE,
    contenu: `PGMI : votre ${demande.certificateType.label} est disponible. Code de vérification ${document.verificationCode}.`,
    forcerSms: true,
  });

  return { demande: finale, document };
};

// Rejeter une demande sur un motif de la liste (ticket 108), assorti d'un
// détail facultatif. Le marin reçoit le libellé du motif suivi du détail.
export const rejeterDemande = async (
  requestId: string,
  params: { motifCode: string; detail?: string },
  acteur: Acteur,
) => {
  if (acteur.role && ARSTM_ROLES.includes(acteur.role)) {
    throw new ForbiddenError("Une institution de formation ne décide pas d'une demande.", "R21");
  }

  // Le message envoyé au marin assemble le libellé du motif et le détail.
  const motif = composerMotifRejet(params.motifCode, params.detail);

  const demande = await changerStatut({
    requestId,
    cible: REQUEST_STATUS.REJECTED,
    acteur,
    data: { decidedById: acteur.id, decidedAt: new Date(), decisionReason: motif },
    metadata: { motifCode: params.motifCode, motif },
    messageMarin: `PGMI : votre demande a été rejetée. Motif : ${motif}`,
    forcerSms: true,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.REQUEST_REJECT,
    targetType: "RenewalRequest",
    targetId: requestId,
    metadata: { motifCode: params.motifCode, motif },
  });

  return demande;
};

// Renvoyer une demande proposée à son instructeur (ticket 109).
// Troisième issue du superviseur : refuser l'approbation sans rejeter. Le
// dossier repart en instruction avec un commentaire obligatoire que l'agent
// retrouve à l'écran. Le marin n'est pas notifié d'un aller-retour interne.
export const renvoyerAInstructeur = async (
  requestId: string,
  commentaire: string,
  acteur: Acteur,
) => {
  if (!commentaire || commentaire.trim().length < 5) {
    throw new ValidationError("Un commentaire est obligatoire pour renvoyer le dossier.");
  }

  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    select: { status: true },
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");

  // Seul un dossier en attente d'approbation se renvoie : la matrice le
  // garantit déjà, le message est plus clair énoncé ici.
  if (demande.status !== REQUEST_STATUS.PENDING_APPROVAL) {
    throw new BusinessRuleError(
      "Seule une demande en attente d'approbation peut être renvoyée à l'instructeur.",
    );
  }

  // Le commentaire est porté par decisionReason. Ce champ n'est montré au
  // marin que sur un dossier rejeté : il reste interne tant que le dossier
  // est en instruction, et l'agent le lit à l'écran de traitement.
  const renvoyee = await changerStatut({
    requestId,
    cible: REQUEST_STATUS.IN_REVIEW,
    acteur,
    data: { decisionReason: commentaire.trim() },
    metadata: { renvoi: true, commentaire: commentaire.trim() },
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.REQUEST_STATUS_CHANGE,
    targetType: "RenewalRequest",
    targetId: requestId,
    metadata: { renvoi: true, commentaire: commentaire.trim() },
  });

  return renvoyee;
};

// ---- Lecture ----

export const listerDemandesMarin = async (marinId: string) =>
  prisma.renewalRequest.findMany({
    where: { marinId },
    include: INCLUDE_DEMANDE,
    orderBy: { createdAt: "desc" },
  });

export const listerDemandes = async (filtres: Record<string, unknown>, acteur: Acteur) => {
  const pagination = lirePagination(filtres);
  const recherche = typeof filtres.q === "string" ? filtres.q.trim() : "";

  const where = {
    ...(filtres.status ? { status: String(filtres.status) } : {}),
    ...(filtres.mesDossiers ? { assignedToId: acteur.id } : {}),
    ...(recherche
      ? {
          OR: [
            { reference: { contains: recherche } },
            { marin: { lastName: { contains: recherche } } },
            { marin: { matricule: { contains: recherche } } },
          ],
        }
      : {}),
  };

  const [itemsBruts, total] = await Promise.all([
    prisma.renewalRequest.findMany({
      where,
      include: INCLUDE_DEMANDE,
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.taille,
    }),
    prisma.renewalRequest.count({ where }),
  ]);

  // Ajout du champ calculé fullName attendu par le frontend
  const items = itemsBruts.map((d) => ({
    ...d,
    marin: d.marin
      ? { ...d.marin, fullName: `${d.marin.firstName} ${d.marin.lastName}` }
      : null,
  }));

  return construireReponse(items, total, pagination);
};

export const obtenirDemande = async (requestId: string) => {
  const demande = await prisma.renewalRequest.findUnique({
    where: { id: requestId },
    include: INCLUDE_DEMANDE,
  });
  if (!demande) throw new NotFoundError("Demande introuvable.");
  return demande;
};

// Pré-remplissage d'une demande après réussite d'une formation (R18).
// Le service ne crée rien : il propose au marin un formulaire déjà rempli,
// que le marin confirme lui-même.
export const preparerDemandeApresFormation = async (marinId: string, certificateTypeId: string) => {
  const [type, documentActuel] = await Promise.all([
    prisma.certificateType.findUnique({ where: { id: certificateTypeId } }),
    prisma.document.findFirst({
      where: { marinId, certificateTypeId },
      orderBy: { expiryDate: "desc" },
    }),
  ]);

  if (!type) throw new NotFoundError("Type de certificat inconnu.");
  const { montant, devise } = await lireMontant(type.id, REQUEST_TYPE.RENEWAL);

  return {
    certificateTypeId: type.id,
    certificat: type.label,
    type: REQUEST_TYPE.RENEWAL,
    sourceDocumentId: documentActuel?.id ?? null,
    reason: `Renouvellement après formation ${type.code} suivie à l'ARSTM.`,
    feeAmount: montant,
    currency: devise,
  };
};