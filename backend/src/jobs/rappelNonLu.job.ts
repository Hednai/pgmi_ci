// ============================================
// jobs/rappelNonLu.job.ts
// Relance des notifications restées non lues (ticket 42).
//
// Un message important laissé non lu finit par être manqué. Ce travail
// quotidien repère les messages non lus au-delà d'un délai et en renvoie une
// copie, par courriel uniquement : le courriel ne coûte rien, à la différence
// du SMS et de WhatsApp. La relance n'a lieu qu'une seule fois par message, la
// trace du rappel servant elle-même de garde-fou contre un second envoi.
//
// La règle de sélection vit dans domain/notificationsMarin.ts, testable sans
// base. Ce travail ne fait que lire, décider via le domaine, puis renvoyer.
// ============================================
import { prisma } from "../lib/prisma.js";
import { logger } from "../lib/logger.js";
import { NOTIFICATION_CHANNEL } from "../domain/status.js";
import {
  regrouperNotifications,
  messagesARelancer,
  contenuRappel,
} from "../domain/notificationsMarin.js";
import {
  notifierMarin,
  NOTIFICATION_EVENT,
} from "../services/notification/notification.service.js";
import { RAPPELS } from "../config/constants.js";

// Profondeur d'historique lue par marin avant regroupement, alignée sur le
// centre de notifications : quelques dizaines de messages par an, ce plafond
// couvre plusieurs années tout en bornant la requête.
const PROFONDEUR_MAX = 300;

const CHAMPS = {
  id: true,
  event: true,
  content: true,
  channel: true,
  readAt: true,
  createdAt: true,
} as const;

export interface ResultatRappel {
  marinsExamines: number;
  rappelsEnvoyes: number;
}

// Relancer les messages non lus d'un marin. Les lignes de rappel sont exclues
// de la reconstitution des messages : un rappel ne se relance jamais, et leur
// contenu sert à ne pas renvoyer deux fois le même message.
const relancerMarin = async (marinId: string, maintenant: Date): Promise<number> => {
  const lignes = await prisma.marinNotification.findMany({
    where: {
      marinId,
      deletedAt: null,
      event: { not: NOTIFICATION_EVENT.REMINDER_UNREAD },
    },
    orderBy: { createdAt: "desc" },
    take: PROFONDEUR_MAX,
    select: CHAMPS,
  });

  // Contenus des rappels déjà partis pour ce marin : clé de déduplication.
  const rappels = await prisma.marinNotification.findMany({
    where: { marinId, event: NOTIFICATION_EVENT.REMINDER_UNREAD },
    select: { content: true },
  });
  const rappelsDejaEnvoyes = new Set(rappels.map((rappel) => rappel.content));

  const aRelancer = messagesARelancer(regrouperNotifications(lignes), {
    maintenant,
    delaiMs: RAPPELS.DELAI_NON_LU_MS,
    rappelsDejaEnvoyes,
  });

  for (const message of aRelancer) {
    // Courriel seul : le renvoi ne doit engager aucun coût. notifierMarin
    // n'envoie effectivement que si le marin a un courriel et l'a activé.
    await notifierMarin({
      marinId,
      evenement: NOTIFICATION_EVENT.REMINDER_UNREAD,
      contenu: contenuRappel(message.contenu),
      canaux: [NOTIFICATION_CHANNEL.EMAIL],
    });
  }

  return aRelancer.length;
};

// Exécuter la relance. Exportée pour être appelable aussi bien par le
// planificateur que par un test ou une commande manuelle.
export const executerRappelNonLu = async (): Promise<ResultatRappel> => {
  const maintenant = new Date();
  const seuil = new Date(maintenant.getTime() - RAPPELS.DELAI_NON_LU_MS);

  // Marins ayant au moins un message non lu, non supprimé, assez ancien, qui
  // n'est pas lui-même un rappel. Le détail par message est tranché ensuite,
  // marin par marin, par le domaine.
  const marins = await prisma.marinNotification.findMany({
    where: {
      deletedAt: null,
      readAt: null,
      createdAt: { lte: seuil },
      event: { not: NOTIFICATION_EVENT.REMINDER_UNREAD },
    },
    select: { marinId: true },
    distinct: ["marinId"],
  });

  const resultat: ResultatRappel = { marinsExamines: marins.length, rappelsEnvoyes: 0 };
  for (const { marinId } of marins) {
    resultat.rappelsEnvoyes += await relancerMarin(marinId, maintenant);
  }

  logger.info(resultat, "Relance des notifications non lues terminée");
  return resultat;
};