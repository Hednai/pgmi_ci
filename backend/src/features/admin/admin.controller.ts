// ============================================
// features/admin/admin.controller.ts
// Contrôleurs du back-office de gestion des agents (ticket 25).
// ============================================
import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { UnauthorizedError } from "../../utils/errors.js";
import {
  listerAgents,
  creerAgent,
  modifierAgent,
  reinitialiserMotDePasseAgent,
} from "./admin.service.js";

const acteurCourant = (req: Request) => {
  if (!req.acteur) throw new UnauthorizedError();
  return req.acteur;
};

// GET /api/admin/agents
export const lister = asyncHandler(async (_req: Request, res: Response) => {
  const agents = await listerAgents();
  res.status(200).json({ success: true, data: agents });
});

// POST /api/admin/agents
export const creer = asyncHandler(async (req: Request, res: Response) => {
  const agent = await creerAgent(req.body, acteurCourant(req));
  res.status(201).json({ success: true, data: agent });
});

// PATCH /api/admin/agents/:id
export const modifier = asyncHandler(async (req: Request, res: Response) => {
  const agent = await modifierAgent(
    String(req.params.id),
    { role: req.body.role, isActive: req.body.isActive },
    acteurCourant(req),
  );
  res.status(200).json({ success: true, data: agent });
});

// POST /api/admin/agents/:id/mot-de-passe
export const reinitialiserMotDePasse = asyncHandler(async (req: Request, res: Response) => {
  await reinitialiserMotDePasseAgent(
    String(req.params.id),
    req.body.motDePasseTemporaire,
    acteurCourant(req),
  );
  res.status(200).json({ success: true, message: "Mot de passe réinitialisé." });
});