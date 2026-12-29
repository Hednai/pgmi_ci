// ============================================
// features/conversations/conversations.controller.ts
// Contrôleurs de la messagerie marin / DGAM (ticket 23).
// ============================================
import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { UnauthorizedError } from "../../utils/errors.js";
import {
  ouvrirConversation,
  listerConversationsMarin,
  obtenirConversationMarin,
  repondreMarin,
  listerConversationsAgent,
  obtenirConversationAgent,
  repondreAgent,
  cloturerConversation,
} from "./conversations.service.js";

const acteurCourant = (req: Request) => {
  if (!req.acteur) throw new UnauthorizedError();
  return req.acteur;
};

// ---- Espace marin ----

// GET /api/conversations/me
export const mesConversations = asyncHandler(async (req: Request, res: Response) => {
  const conversations = await listerConversationsMarin(acteurCourant(req).id);
  res.status(200).json({ success: true, data: conversations });
});

// POST /api/conversations/me
export const ouvrir = asyncHandler(async (req: Request, res: Response) => {
  const conversation = await ouvrirConversation({
    marinId: acteurCourant(req).id,
    subject: req.body.subject,
    body: req.body.body,
  });
  res.status(201).json({ success: true, data: conversation });
});

// GET /api/conversations/me/:id
export const detailMarin = asyncHandler(async (req: Request, res: Response) => {
  const conversation = await obtenirConversationMarin(
    acteurCourant(req).id,
    String(req.params.id),
  );
  res.status(200).json({ success: true, data: conversation });
});

// POST /api/conversations/me/:id/messages
export const repondreCoteMarin = asyncHandler(async (req: Request, res: Response) => {
  const message = await repondreMarin(
    acteurCourant(req).id,
    String(req.params.id),
    req.body.body,
  );
  res.status(201).json({ success: true, data: message });
});

// ---- Espace agent DGAM ----

// GET /api/conversations
export const listerCoteAgent = asyncHandler(async (req: Request, res: Response) => {
  const conversations = await listerConversationsAgent(
    acteurCourant(req),
    req.filtres?.statut as string | undefined,
  );
  res.status(200).json({ success: true, data: conversations });
});

// GET /api/conversations/:id
export const detailAgent = asyncHandler(async (req: Request, res: Response) => {
  const conversation = await obtenirConversationAgent(acteurCourant(req), String(req.params.id));
  res.status(200).json({ success: true, data: conversation });
});

// POST /api/conversations/:id/messages
export const repondreCoteAgent = asyncHandler(async (req: Request, res: Response) => {
  const message = await repondreAgent(acteurCourant(req), String(req.params.id), req.body.body);
  res.status(201).json({ success: true, data: message });
});

// POST /api/conversations/:id/cloture
export const cloturer = asyncHandler(async (req: Request, res: Response) => {
  const conversation = await cloturerConversation(acteurCourant(req), String(req.params.id));
  res.status(200).json({ success: true, data: conversation });
});