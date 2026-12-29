// ============================================
// types/conversations.ts
// Contrats de la messagerie marin / DGAM (ticket 23).
// ============================================

// Un message dans un fil. senderType départage l'auteur ; les horodatages de
// lecture servent aux compteurs de non-lus.
export interface MessageConversation {
  id: string;
  senderType: "MARIN" | "AGENT";
  body: string;
  createdAt: string;
  readByMarinAt: string | null;
  readByAgentAt: string | null;
}

// Identité réduite affichée sur un fil.
export interface PersonneResume {
  id: string;
  firstName: string;
  lastName: string;
  matricule?: string | null;
}

// Résumé d'un fil pour les listes : objet, statut, dernier message, non-lus.
export interface ConversationResume {
  id: string;
  subject: string;
  status: string; // OPEN | CLOSED
  lastMessageAt: string;
  createdAt: string;
  assignedAgentId: string | null;
  marin?: PersonneResume;
  assignedAgent?: PersonneResume | null;
  dernierMessage: string;
  nonLus: number;
}

// Fil complet avec tous ses messages, du plus ancien au plus récent.
export interface ConversationDetail {
  id: string;
  subject: string;
  status: string;
  assignedAgentId: string | null;
  marin?: PersonneResume;
  assignedAgent?: PersonneResume | null;
  messages: MessageConversation[];
}