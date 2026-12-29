// ============================================
// features/conversations/conversations.service.ts
// Messagerie bidirectionnelle marin / DGAM (ticket 23).
//
// Un fil (Conversation) appartient à un marin. À l'ouverture, il est routé
// vers l'agent qui instruit un dossier du marin s'il en existe un ; sinon il
// reste en file partagée (assignedAgentId null), qu'un agent DGAM s'attribue
// en répondant. Chaque message rafraîchit les deux écrans par le flux temps
// réel, sans notification SMS (la messagerie est un canal interne à l'app).
// ============================================
import { prisma } from "../../lib/prisma.js";
import { NotFoundError, ForbiddenError, BusinessRuleError } from "../../utils/errors.js";
import { diffuser } from "../../services/realtime/realtime.service.js";
import { EVENEMENT } from "../../domain/evenements.js";
import { REQUEST_IN_FLIGHT_STATUSES } from "../../domain/status.js";
import type { Acteur } from "../../middleware/auth.js";

// Statuts d'un fil. Un fil clos n'accepte plus de message tant qu'il n'est
// pas rouvert ; pour le MVP la réouverture passe par un nouveau fil.
export const CONVERSATION_STATUS = {
  OPEN: "OPEN",
  CLOSED: "CLOSED",
} as const;

// Auteur d'un message. Les deux colonnes d'auteur du modèle sont exclusives,
// départagées par cette valeur.
export const SENDER_TYPE = {
  MARIN: "MARIN",
  AGENT: "AGENT",
} as const;

// Résumé d'un fil servi aux listes : objet, statut, dernier message, non-lus.
const SELECT_MARIN = {
  select: { id: true, firstName: true, lastName: true, matricule: true },
} as const;

const SELECT_AGENT = {
  select: { id: true, firstName: true, lastName: true },
} as const;

// Identité de l'agent qui instruit un dossier en cours du marin, s'il y en a
// un. Le fil lui est alors adressé directement, plutôt qu'à la file partagée.
const agentInstructeurDuMarin = async (marinId: string): Promise<string | null> => {
  const requete = await prisma.renewalRequest.findFirst({
    where: {
      marinId,
      assignedToId: { not: null },
      status: { in: REQUEST_IN_FLIGHT_STATUSES },
    },
    orderBy: { updatedAt: "desc" },
    select: { assignedToId: true },
  });
  return requete?.assignedToId ?? null;
};

// ---- Espace marin ----

// Ouvrir un fil : crée la conversation et son premier message, routés vers
// l'agent instructeur si le marin en a un.
export const ouvrirConversation = async (parametres: {
  marinId: string;
  subject: string;
  body: string;
}) => {
  const assignedAgentId = await agentInstructeurDuMarin(parametres.marinId);
  const maintenant = new Date();

  const conversation = await prisma.conversation.create({
    data: {
      marinId: parametres.marinId,
      subject: parametres.subject,
      status: CONVERSATION_STATUS.OPEN,
      assignedAgentId,
      lastMessageAt: maintenant,
      messages: {
        create: {
          senderType: SENDER_TYPE.MARIN,
          senderMarinId: parametres.marinId,
          body: parametres.body,
          // L'auteur a forcément lu son propre message
          readByMarinAt: maintenant,
        },
      },
    },
    include: { messages: true },
  });

  diffuser({
    evenement: EVENEMENT.MESSAGE_NOUVEAU,
    donnees: { conversationId: conversation.id },
    marinId: parametres.marinId,
  });

  return conversation;
};

// Liste des fils du marin, le plus récent d'abord, avec un aperçu du dernier
// message et le nombre de messages d'agent non encore lus.
export const listerConversationsMarin = async (marinId: string) =>
  listerConversations({ marinId }, SENDER_TYPE.AGENT, "readByMarinAt");

// Détail d'un fil du marin. Marque au passage comme lus les messages d'agent.
export const obtenirConversationMarin = async (marinId: string, conversationId: string) => {
  const conversation = await chargerFil(conversationId);
  if (conversation.marinId !== marinId) {
    throw new ForbiddenError("Cette conversation ne vous appartient pas.");
  }

  await prisma.message.updateMany({
    where: { conversationId, senderType: SENDER_TYPE.AGENT, readByMarinAt: null },
    data: { readByMarinAt: new Date() },
  });

  return chargerFilAvecMessages(conversationId);
};

// Réponse du marin dans un fil ouvert.
export const repondreMarin = async (marinId: string, conversationId: string, body: string) => {
  const conversation = await chargerFil(conversationId);
  if (conversation.marinId !== marinId) {
    throw new ForbiddenError("Cette conversation ne vous appartient pas.");
  }
  return ajouterMessage({
    conversation,
    senderType: SENDER_TYPE.MARIN,
    senderMarinId: marinId,
    body,
  });
};

// ---- Espace agent DGAM ----

// File des conversations d'un agent : les fils qui lui sont assignés et les
// fils partagés (non encore pris en charge). Filtre de statut optionnel.
export const listerConversationsAgent = async (
  acteur: Acteur,
  statut?: string,
) => {
  const where = {
    OR: [{ assignedAgentId: acteur.id }, { assignedAgentId: null }],
    ...(statut ? { status: statut } : {}),
  };
  return listerConversations(where, SENDER_TYPE.MARIN, "readByAgentAt");
};

// Détail d'un fil côté agent. Marque comme lus les messages du marin.
export const obtenirConversationAgent = async (acteur: Acteur, conversationId: string) => {
  const conversation = await chargerFil(conversationId);
  if (!agentPeutVoir(acteur, conversation)) {
    throw new ForbiddenError("Cette conversation est prise en charge par un autre agent.");
  }

  await prisma.message.updateMany({
    where: { conversationId, senderType: SENDER_TYPE.MARIN, readByAgentAt: null },
    data: { readByAgentAt: new Date() },
  });

  return chargerFilAvecMessages(conversationId);
};

// Réponse d'un agent. S'il répond à un fil partagé, il se l'attribue : la
// prise en charge se fait par le premier agent qui répond.
export const repondreAgent = async (acteur: Acteur, conversationId: string, body: string) => {
  const conversation = await chargerFil(conversationId);
  if (!agentPeutVoir(acteur, conversation)) {
    throw new ForbiddenError("Cette conversation est prise en charge par un autre agent.");
  }

  if (!conversation.assignedAgentId) {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { assignedAgentId: acteur.id },
    });
  }

  return ajouterMessage({
    conversation,
    senderType: SENDER_TYPE.AGENT,
    senderAgentId: acteur.id,
    body,
  });
};

// Clore un fil : il n'accepte plus de message. Réservé à l'agent qui le suit
// ou à un fil encore partagé.
export const cloturerConversation = async (acteur: Acteur, conversationId: string) => {
  const conversation = await chargerFil(conversationId);
  if (!agentPeutVoir(acteur, conversation)) {
    throw new ForbiddenError("Cette conversation est prise en charge par un autre agent.");
  }

  const close = await prisma.conversation.update({
    where: { id: conversationId },
    data: { status: CONVERSATION_STATUS.CLOSED },
  });

  diffuser({
    evenement: EVENEMENT.MESSAGE_NOUVEAU,
    donnees: { conversationId },
    marinId: conversation.marinId,
  });

  return close;
};

// ---- Fonctions internes ----

// Un agent voit un fil s'il le suit, ou s'il est encore partagé.
const agentPeutVoir = (
  acteur: Acteur,
  conversation: { assignedAgentId: string | null },
): boolean =>
  conversation.assignedAgentId === null || conversation.assignedAgentId === acteur.id;

// Charge un fil ou lève une erreur. Sélection minimale, pour les contrôles.
const chargerFil = async (conversationId: string) => {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, marinId: true, status: true, assignedAgentId: true },
  });
  if (!conversation) throw new NotFoundError("Conversation introuvable.");
  return conversation;
};

// Charge un fil avec tous ses messages, du plus ancien au plus récent.
const chargerFilAvecMessages = async (conversationId: string) =>
  prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      marin: SELECT_MARIN,
      assignedAgent: SELECT_AGENT,
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

// Ajoute un message à un fil ouvert, met à jour l'horodatage du fil et
// diffuse l'événement aux deux écrans.
const ajouterMessage = async (parametres: {
  conversation: { id: string; marinId: string; status: string };
  senderType: string;
  senderMarinId?: string;
  senderAgentId?: string;
  body: string;
}) => {
  if (parametres.conversation.status === CONVERSATION_STATUS.CLOSED) {
    throw new BusinessRuleError("Cette conversation est close.");
  }

  const maintenant = new Date();
  const estMarin = parametres.senderType === SENDER_TYPE.MARIN;

  const message = await prisma.message.create({
    data: {
      conversationId: parametres.conversation.id,
      senderType: parametres.senderType,
      senderMarinId: parametres.senderMarinId ?? null,
      senderAgentId: parametres.senderAgentId ?? null,
      body: parametres.body,
      // L'auteur a lu son propre message ; l'autre partie reste non-lue.
      readByMarinAt: estMarin ? maintenant : null,
      readByAgentAt: estMarin ? null : maintenant,
    },
  });

  await prisma.conversation.update({
    where: { id: parametres.conversation.id },
    data: { lastMessageAt: maintenant },
  });

  diffuser({
    evenement: EVENEMENT.MESSAGE_NOUVEAU,
    donnees: { conversationId: parametres.conversation.id },
    marinId: parametres.conversation.marinId,
  });

  return message;
};

// Liste de fils avec aperçu du dernier message et compteur de non-lus,
// partagée par les deux espaces. nonLusDe : le type d'auteur dont on compte
// les messages non lus (AGENT pour le marin, MARIN pour l'agent) ; champLu :
// la colonne de lecture correspondante.
const listerConversations = async (
  where: Record<string, unknown>,
  nonLusDe: string,
  champLu: "readByMarinAt" | "readByAgentAt",
) => {
  const conversations = await prisma.conversation.findMany({
    where,
    orderBy: { lastMessageAt: "desc" },
    include: {
      marin: SELECT_MARIN,
      assignedAgent: SELECT_AGENT,
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (conversations.length === 0) return [];

  // Compteur de non-lus en une seule requête groupée plutôt qu'un comptage
  // par fil, pour ne pas multiplier les allers-retours.
  const ids = conversations.map((conversation: { id: string }) => conversation.id);
  const nonLus = await prisma.message.groupBy({
    by: ["conversationId"],
    where: { conversationId: { in: ids }, senderType: nonLusDe, [champLu]: null },
    _count: { _all: true },
  });

  const compteNonLus = new Map<string, number>(
    nonLus.map((ligne: { conversationId: string; _count: { _all: number } }) => [
      ligne.conversationId,
      ligne._count._all,
    ]),
  );

  return conversations.map(
    (conversation: { id: string; messages: { body: string }[] }) => ({
      ...conversation,
      dernierMessage: conversation.messages[0]?.body ?? "",
      nonLus: compteNonLus.get(conversation.id) ?? 0,
    }),
  );
};