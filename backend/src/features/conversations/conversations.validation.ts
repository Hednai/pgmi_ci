// ============================================
// features/conversations/conversations.validation.ts
// Schémas Zod de la messagerie marin / DGAM (ticket 23).
// ============================================
import { z } from "zod";
import { CONVERSATION_STATUS } from "./conversations.service.js";

// Ouverture d'un fil par le marin : un objet court et un premier message.
export const ouvertureConversationSchema = z.object({
  subject: z.string().trim().min(3, "Objet requis").max(120),
  body: z.string().trim().min(1, "Message requis").max(2000),
});

// Réponse dans un fil, par le marin ou par un agent.
export const messageSchema = z.object({
  body: z.string().trim().min(1, "Message requis").max(2000),
});

// Filtre de la file des conversations côté agent.
export const filtreConversationsSchema = z.object({
  statut: z
    .enum([CONVERSATION_STATUS.OPEN, CONVERSATION_STATUS.CLOSED])
    .optional(),
});