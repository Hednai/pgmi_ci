// ============================================
// features/admin/admin.route.ts
// Routes du back-office de gestion des agents (ticket 25).
// Réservées à l'administrateur plateforme (permission agent:gerer).
// ============================================
import { Router } from "express";
import { requireAgent } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/rbac.js";
import { validateBody } from "../../middleware/validate.js";
import { PERMISSION } from "../../domain/permissions.js";
import {
  creerAgentSchema,
  modifierAgentSchema,
  reinitialiserMotDePasseAgentSchema,
} from "./admin.validation.js";
import { lister, creer, modifier, reinitialiserMotDePasse } from "./admin.controller.js";

const adminRouter = Router();

// Toutes les routes exigent la permission de gestion des comptes agents.
adminRouter.use(requireAgent, requirePermission(PERMISSION.AGENT_GERER));

adminRouter.get("/agents", lister);
adminRouter.post("/agents", validateBody(creerAgentSchema), creer);
adminRouter.patch("/agents/:id", validateBody(modifierAgentSchema), modifier);
adminRouter.post(
  "/agents/:id/mot-de-passe",
  validateBody(reinitialiserMotDePasseAgentSchema),
  reinitialiserMotDePasse,
);

export { adminRouter };