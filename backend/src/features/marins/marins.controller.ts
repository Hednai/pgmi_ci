// ============================================
// features/marins/marins.controller.ts
// Contrôleurs du dossier marin.
// ============================================
import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { UnauthorizedError } from "../../utils/errors.js";
import {
  serialiserMarin,
  serialiserMarinResume,
  serialiserPieceMarin,
  serialiserPieceMarinAgent,
} from "./marin.serializer.js";
import {
  obtenirMarin,
  obtenirSyntheseMarin,
  obtenirQrMarin,
  majProfil,
  majPreferences,
  majPhotoProfil,
  supprimerPhotoProfil,
  listerMarins,
  activerMarin,
  suspendreMarin,
  demanderPiecesMarin,
  listerPiecesMarin,
  deposerPieceMarin,
  retirerPieceMarin,
  inscrireEleveNavigant,
  listerValidationsEnAttente,
} from "./marins.service.js";
import {
  listerMessagesMarin,
  compterNonLusMarin,
  marquerMessageLu,
  marquerToutLuMarin,
  supprimerMessageMarin,
} from "./notifications.service.js";

// Identité de l'appelant, refusée si le middleware n'a rien posé
const acteurCourant = (req: Request) => {
  if (!req.acteur) throw new UnauthorizedError();
  return req.acteur;
};

// GET /api/marins/me
export const monProfil = asyncHandler(async (req: Request, res: Response) => {
  const marin = await obtenirMarin(acteurCourant(req).id);
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// GET /api/marins/me/synthese
export const maSynthese = asyncHandler(async (req: Request, res: Response) => {
  const synthese = await obtenirSyntheseMarin(acteurCourant(req).id);
  res.status(200).json({
    success: true,
    data: { ...synthese, marin: serialiserMarin(synthese.marin) },
  });
});

// GET /api/marins/me/qr
export const monQrCode = asyncHandler(async (req: Request, res: Response) => {
  const qr = await obtenirQrMarin(acteurCourant(req).id);
  res.status(200).json({ success: true, data: qr });
});

// PATCH /api/marins/me
export const majMonProfil = asyncHandler(async (req: Request, res: Response) => {
  const marin = await majProfil(acteurCourant(req).id, req.body);
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// PATCH /api/marins/me/preferences
export const majMesPreferences = asyncHandler(async (req: Request, res: Response) => {
  const marin = await majPreferences(acteurCourant(req).id, req.body);
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// POST /api/marins/me/photo
export const deposerMaPhoto = asyncHandler(async (req: Request, res: Response) => {
  const marin = await majPhotoProfil(acteurCourant(req).id, req.body.fichier);
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// DELETE /api/marins/me/photo
export const supprimerMaPhoto = asyncHandler(async (req: Request, res: Response) => {
  const marin = await supprimerPhotoProfil(acteurCourant(req).id);
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// GET /api/marins
export const rechercher = asyncHandler(async (req: Request, res: Response) => {
  const resultat = await listerMarins(req.filtres ?? {}, acteurCourant(req));
  res.status(200).json({
    success: true,
    data: { ...resultat, items: resultat.items.map(serialiserMarinResume) },
  });
});

// GET /api/marins/:id
export const detailMarin = asyncHandler(async (req: Request, res: Response) => {
  const marin = await obtenirMarin(String(req.params.id));
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// POST /api/marins/:id/activation
export const activer = asyncHandler(async (req: Request, res: Response) => {
  const marin = await activerMarin(String(req.params.id), req.body, acteurCourant(req));
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// POST /api/marins/:id/suspension
export const suspendre = asyncHandler(async (req: Request, res: Response) => {
  const marin = await suspendreMarin(
    String(req.params.id),
    req.body.reason,
    acteurCourant(req),
  );
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

export const demanderPieces = asyncHandler(async (req: Request, res: Response) => {
  const marin = await demanderPiecesMarin(
    String(req.params.id),
    req.body.message,
    acteurCourant(req),
  );
  res.status(200).json({ success: true, data: serialiserMarin(marin) });
});

// ---- Pièces complémentaires déposées par le marin lui-même ----

export const mesPieces = asyncHandler(async (req: Request, res: Response) => {
  const pieces = await listerPiecesMarin(acteurCourant(req).id);
  res.status(200).json({ success: true, data: pieces.map(serialiserPieceMarin) });
});

export const deposerMaPiece = asyncHandler(async (req: Request, res: Response) => {
  const pieces = await deposerPieceMarin(acteurCourant(req).id, req.body.fichier);
  res.status(201).json({ success: true, data: pieces.map(serialiserPieceMarin) });
});

export const retirerMaPiece = asyncHandler(async (req: Request, res: Response) => {
  const pieces = await retirerPieceMarin(acteurCourant(req).id, String(req.params.id));
  res.status(200).json({ success: true, data: pieces.map(serialiserPieceMarin) });
});

// Consultation par l'agent des pièces complémentaires déposées par un marin.
// Le fileUrl est exposé ici : l'agent ouvre chaque pièce via la route des
// pièces jointes, qui contrôle son habilitation.
export const piecesMarin = asyncHandler(async (req: Request, res: Response) => {
  const pieces = await listerPiecesMarin(String(req.params.id));
  res.status(200).json({ success: true, data: pieces.map(serialiserPieceMarinAgent) });
});

// POST /api/marins/eleves (ARSTM, module C)
export const inscrireEleve = asyncHandler(async (req: Request, res: Response) => {
  const eleve = await inscrireEleveNavigant(req.body, acteurCourant(req));
  res.status(201).json({ success: true, data: serialiserMarin(eleve) });
});

// GET /api/marins/validations-attente
export const validationsEnAttente = asyncHandler(async (req: Request, res: Response) => {
  const resultat = await listerValidationsEnAttente(req.filtres ?? {});
  res.status(200).json({
    success: true,
    data: { ...resultat, items: resultat.items.map(serialiserMarinResume) },
  });
});

// GET /api/marins/me/notifications
export const mesNotifications = asyncHandler(async (req: Request, res: Response) => {
  const donnees = await listerMessagesMarin(acteurCourant(req).id, req.filtres ?? {});
  res.status(200).json({ success: true, data: donnees });
});

// POST /api/marins/me/notifications/:id/lecture
export const marquerNotificationLue = asyncHandler(async (req: Request, res: Response) => {
  const donnees = await marquerMessageLu(acteurCourant(req).id, String(req.params.id));
  res.status(200).json({ success: true, data: donnees });
});

// POST /api/marins/me/notifications/lecture
export const marquerToutesNotificationsLues = asyncHandler(
  async (req: Request, res: Response) => {
    const donnees = await marquerToutLuMarin(acteurCourant(req).id);
    res.status(200).json({ success: true, data: donnees });
  },
);

// GET /api/marins/me/notifications/non-lus
// Compteur léger pour la pastille de la navigation : il évite de charger toute
// la liste juste pour afficher un nombre.
export const compterNotificationsNonLues = asyncHandler(
  async (req: Request, res: Response) => {
    const nonLus = await compterNonLusMarin(acteurCourant(req).id);
    res.status(200).json({ success: true, data: { nonLus } });
  },
);

// DELETE /api/marins/me/notifications/:id
export const supprimerNotification = asyncHandler(async (req: Request, res: Response) => {
  const donnees = await supprimerMessageMarin(acteurCourant(req).id, String(req.params.id));
  res.status(200).json({ success: true, data: donnees });
});