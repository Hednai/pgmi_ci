// ============================================
// features/marins/marin.serializer.ts
// Mise en forme des marins renvoyés par l'API.
//
// Un sérialiseur unique garantit qu'aucun champ interne ne fuit par
// inadvertance quand un include Prisma est élargi dans un service.
// ============================================
import { MARIN_STATUS } from "../../domain/status.js";

// Forme minimale attendue en entrée. Volontairement structurelle plutôt
// que liée aux types Prisma : le sérialiseur accepte aussi un objet partiel.
export interface MarinSerialisable {
  id: string;
  matricule: string | null;
  phone: string;
  email: string | null;
  firstName: string;
  lastName: string;
  birthDate: Date;
  birthPlace: string;
  nationality: string;
  idNumber: string;
  photoUrl: string | null;
  region: string | null;
  shipCategory: string | null;
  status: string;
  registrationSource: string;
  isCadet: boolean;
  notifySms: boolean;
  notifyWhatsapp: boolean;
  notifyEmail: boolean;
  createdAt: Date;
  pieceRequestMessage?: string | null;
  pieceRequestedAt?: Date | null;
  fonction?: { id: string; code: string; label: string } | null;
}

export const serialiserMarin = (
  marin: MarinSerialisable,
  suspension: { suspendedAt: Date; suspensionReason: string } | null = null,
) => ({
  id: marin.id,
  matricule: marin.matricule,
  phone: marin.phone,
  email: marin.email,
  firstName: marin.firstName,
  lastName: marin.lastName,
  fullName: `${marin.firstName} ${marin.lastName}`,
  birthDate: marin.birthDate,
  birthPlace: marin.birthPlace,
  nationality: marin.nationality,
  idNumber: marin.idNumber,
  photoUrl: marin.photoUrl,
  region: marin.region,
  shipCategory: marin.shipCategory,
  status: marin.status,
  isActive: marin.status === MARIN_STATUS.ACTIVE,
  registrationSource: marin.registrationSource,
  isCadet: marin.isCadet,
  fonction: marin.fonction
    ? { id: marin.fonction.id, code: marin.fonction.code, label: marin.fonction.label }
    : null,
  preferences: {
    sms: marin.notifySms,
    whatsapp: marin.notifyWhatsapp,
    email: marin.notifyEmail,
  },
  // Dernière demande de pièces adressée au marin, pour l'écran marin et
  // l'historique agent. Nuls tant qu'aucune demande n'a été faite.
  pieceRequestMessage: marin.pieceRequestMessage ?? null,
  pieceRequestedAt: marin.pieceRequestedAt ?? null,
  createdAt: marin.createdAt,
  // Suspension en cours, relue du journal (ticket 103). Nulle si le dossier
  // n'a jamais été suspendu ou a été réactivé depuis.
  suspension: suspension
    ? { suspendedAt: suspension.suspendedAt, suspensionReason: suspension.suspensionReason }
    : null,
});

// Pièce complémentaire déposée par le marin. On n'expose pas l'URL interne
// du fichier : sa consultation passera par la route des pièces jointes, qui
// contrôle l'habilitation avant de servir le contenu.
export const serialiserPieceMarin = (piece: {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: Date;
}) => ({
  id: piece.id,
  fileName: piece.fileName,
  mimeType: piece.mimeType,
  size: piece.size,
  uploadedAt: piece.uploadedAt,
});

// Pièce complémentaire vue par l'agent : le fileUrl est exposé, car l'agent
// doit consulter le fichier (route des pièces jointes). Le marin, lui, ne le
// reçoit pas : il vient de déposer le fichier, il n'a pas à le rouvrir.
export const serialiserPieceMarinAgent = (piece: {
  id: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  size: number;
  uploadedAt: Date;
}) => ({
  id: piece.id,
  fileName: piece.fileName,
  fileUrl: piece.fileUrl,
  mimeType: piece.mimeType,
  size: piece.size,
  uploadedAt: piece.uploadedAt,
});

// Version réduite pour les listes agent : pas de données de contact complètes
export const serialiserMarinResume = (marin: MarinSerialisable) => ({
  id: marin.id,
  matricule: marin.matricule,
  fullName: `${marin.firstName} ${marin.lastName}`,
  status: marin.status,
  registrationSource: marin.registrationSource,
  isCadet: marin.isCadet,
  fonction: marin.fonction?.label ?? null,
  region: marin.region,
  createdAt: marin.createdAt,
});