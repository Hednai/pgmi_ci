// ============================================
// features/conversations/conversations.route.ts
// Routes de la messagerie marin / DGAM (ticket 23).
//
// Les routes de l'espace marin sont préfixées /me et déclarées avant les
// routes agent à segment unique (/:id), pour que « me » ne soit jamais pris
// pour un identifiant de conversation.
// ============================================
import { Router } from "express";
import { requireMarin, requireActiveMarin, requireAgent } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validateBody, validateQuery } from "../../middleware/validate.js";
import { DGAM_DECISION_ROLES } from "../../domain/roles.js";
import {
  ouvertureConversationSchema,
  messageSchema,
  filtreConversationsSchema,
} from "./conversations.validation.js";
import {
  mesConversations,
  ouvrir,
  detailMarin,
  repondreCoteMarin,
  listerCoteAgent,
  detailAgent,
  repondreCoteAgent,
  cloturer,
} from "./conversations.controller.js";

const conversationsRouter = Router();

// ---- Espace marin ----
conversationsRouter.get("/me", requireMarin, mesConversations);
conversationsRouter.post(
  "/me",
  requireMarin,
  requireActiveMarin,
  validateBody(ouvertureConversationSchema),
  ouvrir,
);
conversationsRouter.get("/me/:id", requireMarin, detailMarin);
conversationsRouter.post(
  "/me/:id/messages",
  requireMarin,
  requireActiveMarin,
  validateBody(messageSchema),
  repondreCoteMarin,
);

// ---- Espace agent DGAM ----
conversationsRouter.get(
  "/",
  requireAgent,
  requireRole(...DGAM_DECISION_ROLES),
  validateQuery(filtreConversationsSchema),
  listerCoteAgent,
);
conversationsRouter.get("/:id", requireAgent, requireRole(...DGAM_DECISION_ROLES), detailAgent);
conversationsRouter.post(
  "/:id/messages",
  requireAgent,
  requireRole(...DGAM_DECISION_ROLES),
  validateBody(messageSchema),
  repondreCoteAgent,
);
conversationsRouter.post(
  "/:id/cloture",
  requireAgent,
  requireRole(...DGAM_DECISION_ROLES),
  cloturer,
);

export { conversationsRouter };