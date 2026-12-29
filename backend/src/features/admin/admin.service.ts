// ============================================
// features/admin/admin.service.ts
// Back-office de gestion des agents (ticket 25).
//
// Réservé à l'administrateur plateforme (permission agent:gerer). Un agent
// est créé avec un mot de passe temporaire ; la première connexion impose le
// changement (champ mustChangePassword). Un administrateur ne peut ni se
// désactiver ni changer son propre rôle, pour ne pas se verrouiller dehors.
// ============================================
import { prisma } from "../../lib/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { logAction, AUDIT_ACTION } from "../../utils/auditLog.js";
import { NotFoundError, BusinessRuleError, ValidationError } from "../../utils/errors.js";
import { AGENT_ROLE_LABELS } from "../../domain/roles.js";
import type { AgentRole } from "../../domain/roles.js";
import type { Acteur } from "../../middleware/auth.js";

// Champs exposés d'un agent. Le hachage du mot de passe n'en fait jamais
// partie : il ne sort pas de la base.
const SELECT_AGENT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  authority: { select: { id: true, code: true, name: true } },
} as const;

// Ajoute le libellé lisible du rôle, comme le fait la connexion agent.
const avecLibelleRole = (agent: { role: string }) => ({
  ...agent,
  roleLabel: AGENT_ROLE_LABELS[agent.role as AgentRole] ?? agent.role,
});

// Liste des agents, le plus récent d'abord.
export const listerAgents = async () => {
  const agents = await prisma.agent.findMany({
    select: SELECT_AGENT,
    orderBy: { createdAt: "desc" },
  });
  return agents.map(avecLibelleRole);
};

// Crée un agent avec un mot de passe temporaire.
export const creerAgent = async (
  donnees: {
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    motDePasseTemporaire: string;
    authorityId?: string;
  },
  acteur: Acteur,
) => {
  const existant = await prisma.agent.findUnique({
    where: { email: donnees.email },
    select: { id: true },
  });
  if (existant) throw new ValidationError("Un agent utilise déjà cette adresse e-mail.");

  // À défaut d'autorité précisée, l'agent rejoint celle de l'administrateur.
  const authorityId = donnees.authorityId ?? acteur.authorityId;
  if (!authorityId) throw new ValidationError("Autorité de rattachement requise.");

  const agent = await prisma.agent.create({
    data: {
      email: donnees.email,
      firstName: donnees.firstName,
      lastName: donnees.lastName,
      role: donnees.role,
      authorityId,
      passwordHash: await hashPassword(donnees.motDePasseTemporaire),
      // La première connexion imposera le changement du mot de passe.
      mustChangePassword: true,
    },
    select: SELECT_AGENT,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.AGENT_CREATE,
    targetType: "Agent",
    targetId: agent.id,
    metadata: { email: agent.email, role: agent.role },
  });

  return avecLibelleRole(agent);
};

// Modifie le rôle ou l'activation d'un agent. Un administrateur ne peut pas
// se modifier lui-même sur ces deux points, pour ne pas se verrouiller.
export const modifierAgent = async (
  agentId: string,
  donnees: { role?: string; isActive?: boolean },
  acteur: Acteur,
) => {
  if (agentId === acteur.id) {
    throw new BusinessRuleError(
      "Vous ne pouvez pas modifier votre propre rôle ou votre activation.",
    );
  }

  const existant = await prisma.agent.findUnique({
    where: { id: agentId },
    select: { id: true },
  });
  if (!existant) throw new NotFoundError("Agent introuvable.");

  const agent = await prisma.agent.update({
    where: { id: agentId },
    data: {
      ...(donnees.role !== undefined ? { role: donnees.role } : {}),
      ...(donnees.isActive !== undefined ? { isActive: donnees.isActive } : {}),
      // Désactiver un agent invalide aussi ses jetons en cours : il ne doit
      // pas continuer à travailler avec une session déjà ouverte.
      ...(donnees.isActive === false ? { tokensRevokedAt: new Date() } : {}),
    },
    select: SELECT_AGENT,
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.AGENT_UPDATE,
    targetType: "Agent",
    targetId: agent.id,
    metadata: { role: donnees.role, isActive: donnees.isActive },
  });

  return avecLibelleRole(agent);
};

// Réinitialise le mot de passe d'un agent : un nouveau mot de passe
// temporaire, de nouveau à changer à la connexion.
export const reinitialiserMotDePasseAgent = async (
  agentId: string,
  motDePasseTemporaire: string,
  acteur: Acteur,
) => {
  const existant = await prisma.agent.findUnique({
    where: { id: agentId },
    select: { id: true },
  });
  if (!existant) throw new NotFoundError("Agent introuvable.");

  await prisma.agent.update({
    where: { id: agentId },
    data: {
      passwordHash: await hashPassword(motDePasseTemporaire),
      mustChangePassword: true,
      // La réinitialisation ferme les sessions ouvertes de l'agent.
      tokensRevokedAt: new Date(),
    },
  });

  await logAction({
    actorType: "AGENT",
    actorId: acteur.id,
    actorLabel: acteur.label,
    action: AUDIT_ACTION.AGENT_PASSWORD_CHANGE,
    targetType: "Agent",
    targetId: agentId,
    metadata: { reinitialisationPar: "administrateur" },
  });
};