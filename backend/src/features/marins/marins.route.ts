// ============================================
// features/marins/marins.route.ts
// Routes du dossier marin.
//
// Deux sous-ensembles montés sur le même préfixe :
//   - /me* : accessible au marin authentifié ;
//   - le reste : réservé aux agents, avec un RBAC par intention métier.
// ============================================
import { Router } from "express";
import { requireMarin, requireAgent } from "../../middleware/auth.js";
import {
  requireRole,
  requirePermission,
  requireTrainingInstitution,
} from "../../middleware/rbac.js";
import { PERMISSION } from "../../domain/permissions.js";
import { validateBody, validateQuery } from "../../middleware/validate.js";
import { DGAM_DECISION_ROLES, ARSTM_REGISTRAR_ROLES, AGENT_ROLE } from "../../domain/roles.js";
import {
  majProfilSchema,
  majPreferencesSchema,
  rechercheMarinsSchema,
  activationSchema,
  inscriptionEleveSchema,
  suspensionSchema,
  demandePiecesSchema,
  depotPieceSchema,
  photoProfilSchema,
  paginationNotificationsSchema,
} from "./marins.validation.js";
import {
  monProfil,
  maSynthese,
  monQrCode,
  majMonProfil,
  majMesPreferences,
  deposerMaPhoto,
  supprimerMaPhoto,
  mesPieces,
  deposerMaPiece,
  retirerMaPiece,
  rechercher,
  detailMarin,
  activer,
  suspendre,
  demanderPieces,
  piecesMarin,
  inscrireEleve,
  validationsEnAttente,
  mesNotifications,
  compterNotificationsNonLues,
  marquerNotificationLue,
  marquerToutesNotificationsLues,
  supprimerNotification,
} from "./marins.controller.js";

const marinsRouter = Router();

// ---- Espace marin ----
marinsRouter.get("/me", requireMarin, monProfil);
marinsRouter.get("/me/synthese", requireMarin, maSynthese);
// Déclarée avant /:id pour ne pas être captée par la route paramétrée des agents
marinsRouter.get("/me/qr", requireMarin, monQrCode);
marinsRouter.patch("/me", requireMarin, validateBody(majProfilSchema), majMonProfil);
marinsRouter.patch(
  "/me/preferences",
  requireMarin,
  validateBody(majPreferencesSchema),
  majMesPreferences,
);

// Photo de profil (remarque PGMI-02). Déclarées avant /:id pour ne pas être
// captées par la route paramétrée des agents.
marinsRouter.post(
  "/me/photo",
  requireMarin,
  validateBody(photoProfilSchema),
  deposerMaPhoto,
);
marinsRouter.delete("/me/photo", requireMarin, supprimerMaPhoto);

// Pièces complémentaires déposées par le marin en réponse à une demande de
// l'agent. Déclarées avant /:id pour ne pas être captées par la route
// paramétrée des agents.
marinsRouter.get("/me/pieces", requireMarin, mesPieces);
marinsRouter.post("/me/pieces", requireMarin, validateBody(depotPieceSchema), deposerMaPiece);
marinsRouter.delete("/me/pieces/:id", requireMarin, retirerMaPiece);

// Centre de notifications (remarque PGMI-07). Les messages existent en base
// depuis la mise en service : seule leur lecture manquait. Déclarées avant
// /:id pour ne pas être captées par la route paramétrée des agents.
marinsRouter.get(
  "/me/notifications",
  requireMarin,
  validateQuery(paginationNotificationsSchema),
  mesNotifications,
);
// Compteur de non-lus pour la pastille de la navigation. Déclarée dans le bloc
// notifications, avant la route paramétrée /:id des agents.
marinsRouter.get("/me/notifications/non-lus", requireMarin, compterNotificationsNonLues);
// La route « tout marquer lu » précède la route paramétrée, sinon
// « lecture » serait lu comme un identifiant de notification.
marinsRouter.post("/me/notifications/lecture", requireMarin, marquerToutesNotificationsLues);
marinsRouter.post("/me/notifications/:id/lecture", requireMarin, marquerNotificationLue);
marinsRouter.delete("/me/notifications/:id", requireMarin, supprimerNotification);

// ---- Module C : inscription d'un élève navigant par l'ARSTM ----
// Déclaré avant /:id pour ne pas être capté par la route paramétrée.
marinsRouter.post(
  "/eleves",
  requireAgent,
  requireRole(...ARSTM_REGISTRAR_ROLES),
  requireTrainingInstitution,
  validateBody(inscriptionEleveSchema),
  inscrireEleve,
);

// File d'attente de validation DGAM des inscriptions ARSTM (R20)
marinsRouter.get(
  "/validations-attente",
  requireAgent,
  requireRole(...DGAM_DECISION_ROLES, AGENT_ROLE.PLATFORM_ADMIN),
  validateQuery(rechercheMarinsSchema),
  validationsEnAttente,
);

// ---- Guichet DGAM ----
marinsRouter.get(
  "/",
  requireAgent,
  requirePermission(PERMISSION.MARIN_RECHERCHER),
  validateQuery(rechercheMarinsSchema),
  rechercher,
);
marinsRouter.get(
  "/:id",
  requireAgent,
  requirePermission(PERMISSION.MARIN_CONSULTER),
  detailMarin,
);

// Pièces complémentaires déposées par le marin, consultées par l'agent.
marinsRouter.get(
  "/:id/pieces",
  requireAgent,
  requirePermission(PERMISSION.MARIN_CONSULTER),
  piecesMarin,
);

// L'activation et l'attribution du matricule restent DGAM (R1, R20) :
// aucun rôle ARSTM n'est admis ici.
marinsRouter.post(
  "/:id/activation",
  requireAgent,
  requirePermission(PERMISSION.MARIN_ACTIVER),
  validateBody(activationSchema),
  activer,
);

marinsRouter.post(
  "/:id/suspension",
  requireAgent,
  requirePermission(PERMISSION.MARIN_SUSPENDRE),
  validateBody(suspensionSchema),
  suspendre,
);

// Demande de pièces complémentaires au marin. Vaut pour un dossier en attente
// comme pour un dossier actif : l'agent décide, aucune règle d'enchaînement.
marinsRouter.post(
  "/:id/demande-pieces",
  requireAgent,
  requirePermission(PERMISSION.MARIN_DEMANDER_PIECES),
  validateBody(demandePiecesSchema),
  demanderPieces,
);

export { marinsRouter };