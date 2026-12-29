// ============================================
// features/admin/admin.validation.ts
// Schémas Zod du back-office de gestion des agents (ticket 25).
// ============================================
import { z } from "zod";
import { ALL_AGENT_ROLES } from "../../domain/roles.js";
import type { AgentRole } from "../../domain/roles.js";
import { motDePasseSchema } from "../auth/auth.validation.js";

// La liste des rôles est dérivée du domaine : un rôle inconnu est refusé.
const roleSchema = z.enum(ALL_AGENT_ROLES as [AgentRole, ...AgentRole[]]);

// Création d'un agent. Le mot de passe est temporaire : l'agent le changera
// à sa première connexion. L'autorité est facultative, elle défaut sur celle
// de l'administrateur qui crée le compte.
export const creerAgentSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide"),
  firstName: z.string().trim().min(2, "Prénom requis").max(80),
  lastName: z.string().trim().min(2, "Nom requis").max(80),
  role: roleSchema,
  motDePasseTemporaire: motDePasseSchema,
  authorityId: z.string().trim().min(1).optional(),
});

// Modification d'un agent : son rôle, son activation, ou les deux. Au moins
// un champ doit être présent.
export const modifierAgentSchema = z
  .object({
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (valeur) => valeur.role !== undefined || valeur.isActive !== undefined,
    { message: "Indiquez le rôle ou l'activation à modifier." },
  );

// Réinitialisation du mot de passe d'un agent par l'administrateur : un
// nouveau mot de passe temporaire, de nouveau à changer à la connexion.
export const reinitialiserMotDePasseAgentSchema = z.object({
  motDePasseTemporaire: motDePasseSchema,
});